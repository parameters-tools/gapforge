"""Three-stage GitHub GraphQL v4 tools and OpenAI function-calling specifications."""

import json
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Optional

import requests

from src.cache.sqlite_store import SQLiteCache
from src.config import (
    GITHUB_GRAPHQL_URL,
    GITHUB_TOKEN,
    MAX_CLOSED_PRS,
    MAX_ISSUES,
    README_MAX_CHARS,
)
from src.schemas.proposals import (
    CheckExistingSolutionsInput,
    DiscoverReposInput,
    InspectRepoInput,
)

DISCOVER_REPOS_QUERY = """
query DiscoverRepos($searchQuery: String!, $topN: Int!) {
  rateLimit {
    cost
    remaining
  }
  search(query: $searchQuery, type: REPOSITORY, first: $topN) {
    repositoryCount
    nodes {
      ... on Repository {
        nameWithOwner
        owner { login }
        name
        url
        description
        stargazerCount
        isArchived
        pushedAt
        primaryLanguage { name }
        repositoryTopics(first: 6) {
          nodes { topic { name } }
        }
        openIssues: issues(states: OPEN) { totalCount }
        openPRs: pullRequests(states: OPEN) { totalCount }
      }
    }
  }
}
"""

INSPECT_REPO_QUERY = f"""
query InspectRepoPainPoints($owner: String!, $name: String!) {{
  rateLimit {{
    cost
    remaining
  }}
  repository(owner: $owner, name: $name) {{
    nameWithOwner
    url
    description
    stargazerCount
    readmeMd: object(expression: "HEAD:README.md") {{ ... on Blob {{ text }} }}
    readmeLower: object(expression: "HEAD:readme.md") {{ ... on Blob {{ text }} }}
    readmeRst: object(expression: "HEAD:README.rst") {{ ... on Blob {{ text }} }}
    issues(states: OPEN, first: {MAX_ISSUES}, orderBy: {{ field: COMMENTS, direction: DESC }}) {{
      totalCount
      nodes {{
        number
        title
        url
        body
        labels(first: 5) {{ nodes {{ name }} }}
        reactions(content: THUMBS_UP) {{ totalCount }}
        comments(first: 4) {{
          totalCount
          nodes {{
            author {{ login }}
            authorAssociation
            body
          }}
        }}
      }}
    }}
    pullRequests(states: CLOSED, first: {MAX_CLOSED_PRS}, orderBy: {{ field: UPDATED_AT, direction: DESC }}) {{
      nodes {{
        number
        title
        url
        merged
        body
        comments(first: 3) {{
          totalCount
          nodes {{
            author {{ login }}
            authorAssociation
            body
          }}
        }}
      }}
    }}
  }}
}}
"""

CHECK_SOLUTIONS_QUERY = """
query CheckExistingSolutions($searchQuery: String!) {
  rateLimit {
    cost
    remaining
  }
  search(query: $searchQuery, type: REPOSITORY, first: 5) {
    repositoryCount
    nodes {
      ... on Repository {
        nameWithOwner
        url
        description
        stargazerCount
        isArchived
        pushedAt
      }
    }
  }
}
"""


def _execute_graphql(query: str, variables: dict[str, Any]) -> dict[str, Any]:
    """Execute a GitHub GraphQL v4 query and return the `data` payload."""
    if not GITHUB_TOKEN:
        raise EnvironmentError("Missing GITHUB_TOKEN in .env or environment.")

    headers = {
        "Authorization": f"Bearer {GITHUB_TOKEN}",
        "Content-Type": "application/json",
    }
    resp = requests.post(
        GITHUB_GRAPHQL_URL,
        headers=headers,
        json={"query": query, "variables": variables},
        timeout=25,
    )
    resp.raise_for_status()
    payload = resp.json()
    if "errors" in payload:
        raise RuntimeError(f"GitHub GraphQL error: {payload['errors']}")
    return payload["data"]


def _cached_call(
    tool_name: str,
    args_dict: dict[str, Any],
    cache: Optional[SQLiteCache],
    compute_fn: Callable[[], str],
) -> str:
    """Return a cached response when available, otherwise compute and store it."""
    if cache is not None:
        cached = cache.get(tool_name, args_dict)
        if cached is not None:
            return cached

    result = compute_fn()
    if cache is not None:
        cache.set(tool_name, args_dict, result)
    return result


def discover_repos(
    domain: Optional[str] = None,
    language: Optional[str] = None,
    top_n: int = 10,
    min_stars: int = 1000,
    timeframe: str = "all_time",
    cache: Optional[SQLiteCache] = None,
) -> str:
    """Stage 1 Tool: Lightweight repository search for agent triage."""
    params = DiscoverReposInput(
        domain=domain,
        language=language,
        top_n=top_n,
        min_stars=min_stars,
        timeframe=timeframe,  # type: ignore[arg-type]
    )
    args_dict = params.model_dump()

    def _run() -> str:
        qualifiers = [f"stars:>{params.min_stars}", "sort:stars-desc"]
        if params.domain:
            clean_domain = params.domain.strip().lower().replace(" ", "-")
            qualifiers.append(f"topic:{clean_domain}")
        if params.language:
            qualifiers.append(f"language:{params.language.strip().lower()}")
        if params.timeframe == "trending_recent":
            cutoff = (datetime.now(timezone.utc) - timedelta(days=90)).strftime("%Y-%m-%d")
            qualifiers.append(f"pushed:>{cutoff}")

        search_query = " ".join(qualifiers)
        data = _execute_graphql(
            DISCOVER_REPOS_QUERY, {"searchQuery": search_query, "topN": params.top_n}
        )

        candidates = []
        for node in data["search"]["nodes"]:
            if not node or node.get("isArchived"):
                continue
            topics = [
                t["topic"]["name"]
                for t in node.get("repositoryTopics", {}).get("nodes", [])
            ]
            candidates.append(
                {
                    "nameWithOwner": node["nameWithOwner"],
                    "owner": node["owner"]["login"],
                    "name": node["name"],
                    "url": node["url"],
                    "stars": node["stargazerCount"],
                    "open_issues": node.get("openIssues", {}).get("totalCount", 0),
                    "open_prs": node.get("openPRs", {}).get("totalCount", 0),
                    "language": (node.get("primaryLanguage") or {}).get("name"),
                    "pushed_at": node["pushedAt"],
                    "topics": topics,
                    "description": node["description"],
                }
            )

        return json.dumps(
            {
                "query_used": search_query,
                "rate_limit": data.get("rateLimit"),
                "candidates": candidates,
            },
            indent=2,
        )

    return _cached_call("discover_repos", args_dict, cache, _run)


def inspect_repo_pain_points(
    owner: str,
    name: str,
    cache: Optional[SQLiteCache] = None,
) -> str:
    """Stage 2 Tool: Deep pain-point extraction on a specific repository."""
    params = InspectRepoInput(owner=owner, name=name)
    args_dict = params.model_dump()

    def _run() -> str:
        data = _execute_graphql(
            INSPECT_REPO_QUERY, {"owner": params.owner, "name": params.name}
        )
        repo = data.get("repository")
        if not repo:
            return json.dumps({"error": f"Repository {owner}/{name} not found."})

        readme = ""
        for alias in ("readmeMd", "readmeLower", "readmeRst"):
            blob = repo.get(alias)
            if blob and blob.get("text"):
                readme = blob["text"][:README_MAX_CHARS]
                break

        issues = []
        for iss in repo.get("issues", {}).get("nodes", []):
            comments = [
                {
                    "author": (c.get("author") or {}).get("login", "ghost"),
                    "authorAssociation": c.get("authorAssociation"),
                    "snippet": (c.get("body") or "")[:300],
                }
                for c in iss.get("comments", {}).get("nodes", [])
            ]
            issues.append(
                {
                    "number": iss["number"],
                    "title": iss["title"],
                    "url": iss["url"],
                    "labels": [
                        lbl["name"] for lbl in iss.get("labels", {}).get("nodes", [])
                    ],
                    "thumbs_up": iss.get("reactions", {}).get("totalCount", 0),
                    "comment_count": iss.get("comments", {}).get("totalCount", 0),
                    "body_snippet": (iss.get("body") or "")[:500],
                    "comments": comments,
                }
            )

        unmerged_prs = [
            {
                "number": pr["number"],
                "title": pr["title"],
                "url": pr["url"],
                "body_snippet": (pr.get("body") or "")[:300],
                "comments": [
                    {
                        "author": (c.get("author") or {}).get("login", "ghost"),
                        "authorAssociation": c.get("authorAssociation"),
                        "snippet": (c.get("body") or "")[:250],
                    }
                    for c in pr.get("comments", {}).get("nodes", [])
                ],
            }
            for pr in repo.get("pullRequests", {}).get("nodes", [])
            if pr.get("merged") is False
        ]

        return json.dumps(
            {
                "repo": repo["nameWithOwner"],
                "url": repo["url"],
                "stars": repo["stargazerCount"],
                "description": repo["description"],
                "readme_excerpt": readme,
                "top_open_issues": issues,
                "unmerged_closed_prs": unmerged_prs,
            },
            indent=2,
        )

    return _cached_call("inspect_repo_pain_points", args_dict, cache, _run)


def check_existing_solutions(
    keywords: str,
    min_stars: int = 50,
    cache: Optional[SQLiteCache] = None,
) -> str:
    """Stage 3 Tool: Search GitHub for existing companion tools matching keywords."""
    params = CheckExistingSolutionsInput(keywords=keywords, min_stars=min_stars)
    args_dict = params.model_dump()

    def _run() -> str:
        search_query = f"{params.keywords.strip()} stars:>={params.min_stars} sort:stars-desc"
        data = _execute_graphql(
            CHECK_SOLUTIONS_QUERY, {"searchQuery": search_query}
        )

        matches = []
        for node in data["search"]["nodes"]:
            if not node or node.get("isArchived"):
                continue
            matches.append(
                {
                    "nameWithOwner": node["nameWithOwner"],
                    "url": node["url"],
                    "stars": node["stargazerCount"],
                    "description": node["description"],
                    "pushedAt": node["pushedAt"],
                }
            )

        return json.dumps(
            {
                "query_used": search_query,
                "total_matches": data["search"].get("repositoryCount", len(matches)),
                "top_matches": matches[:5],
            },
            indent=2,
        )

    return _cached_call("check_existing_solutions", args_dict, cache, _run)


def build_tool_registry(
    cache: Optional[SQLiteCache] = None,
) -> dict[str, Callable[..., str]]:
    """Build a tool registry bound to an optional SQLiteCache instance."""
    return {
        "discover_repos": lambda **kwargs: discover_repos(**kwargs, cache=cache),
        "inspect_repo_pain_points": lambda **kwargs: inspect_repo_pain_points(
            **kwargs, cache=cache
        ),
        "check_existing_solutions": lambda **kwargs: check_existing_solutions(
            **kwargs, cache=cache
        ),
    }


TOOLS_SPEC: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "discover_repos",
            "description": (
                "Stage 1 Discovery: Search top GitHub repositories by domain/topic, language, "
                "minimum stars, and timeframe. Returns lightweight metadata for triage."
            ),
            "parameters": DiscoverReposInput.model_json_schema(),
        },
    },
    {
        "type": "function",
        "function": {
            "name": "inspect_repo_pain_points",
            "description": (
                "Stage 2 Inspection: Fetch the README excerpt, top 10 most-discussed open issues, "
                "maintainer comments, and unmerged closed PRs for a specific repository."
            ),
            "parameters": InspectRepoInput.model_json_schema(),
        },
    },
    {
        "type": "function",
        "function": {
            "name": "check_existing_solutions",
            "description": (
                "Stage 3 Ecosystem Deduplication: Search GitHub for existing third-party CLI tools, "
                "wrappers, or dashboards matching your proposed solution keywords before finalizing."
            ),
            "parameters": CheckExistingSolutionsInput.model_json_schema(),
        },
    },
]

TOOL_REGISTRY: dict[str, Callable[..., str]] = build_tool_registry(cache=None)
