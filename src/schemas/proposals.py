"""Pydantic models for tool inputs and structured research reports."""

from typing import Literal, Optional

from pydantic import BaseModel, Field


class DiscoverReposInput(BaseModel):
    """Input schema for Stage 1 repository discovery."""

    domain: Optional[str] = Field(
        default=None,
        description="GitHub topic or domain keyword, e.g., 'ai', 'cli', 'vector-database', 'devtools'.",
    )
    language: Optional[str] = Field(
        default=None,
        description="Primary programming language filter, e.g., 'python', 'rust', 'go', 'typescript'.",
    )
    top_n: int = Field(
        default=10,
        ge=1,
        le=20,
        description="Number of candidate repositories to fetch for triage (1 to 20).",
    )
    min_stars: int = Field(
        default=1000,
        ge=0,
        description="Minimum star count to ensure active community usage.",
    )
    timeframe: Literal["all_time", "trending_recent"] = Field(
        default="all_time",
        description="Use 'trending_recent' for repos pushed in the last 90 days, or 'all_time' for established projects.",
    )


class InspectRepoInput(BaseModel):
    """Input schema for Stage 2 deep pain-point inspection."""

    owner: str = Field(description="Repository owner login, e.g., 'huggingface'.")
    name: str = Field(description="Repository name, e.g., 'candle'.")


class CheckExistingSolutionsInput(BaseModel):
    """Input schema for Stage 3 ecosystem deduplication."""

    keywords: str = Field(
        description="Space-separated search keywords for the proposed tool's functionality (e.g., 'ollama tui monitor')."
    )
    min_stars: int = Field(
        default=50,
        ge=0,
        description="Minimum star count for existing third-party alternatives.",
    )


class ToolProposal(BaseModel):
    """Structured, evidence-backed companion tool proposal."""

    tool_name: str = Field(description="Catchy, descriptive name for the proposed companion tool.")
    target_repo: str = Field(description="The upstream GitHub repository, e.g., 'owner/repo'.")
    pain_point_summary: str = Field(description="Core bottleneck or missing workflow experienced by users.")
    evidence_urls: list[str] = Field(
        min_length=1,
        description="Direct GitHub URLs to open issues or unmerged PRs proving demand.",
    )
    why_upstream_wont_build_it: str = Field(
        description="Reason the core maintainers haven't solved it (e.g., scope creep, architectural philosophy, rejected PR)."
    )
    existing_alternatives_analysis: str = Field(
        description="Summary of existing third-party tools found in Stage 3 and how this proposal differentiates from them."
    )
    proposed_solution: str = Field(description="How your standalone tool solves the friction cleanly.")
    mvp_architecture: str = Field(
        description="Form factor (CLI wrapper, sidecar proxy, dashboard, plugin) and recommended tech stack."
    )
    validation_score: int = Field(
        ge=1,
        le=10,
        description="Confidence score (1-10) based on issue engagement (comments/thumbs-up) and explicit maintainer scope rejection.",
    )


class ResearchReport(BaseModel):
    """Final structured output of the GitHub Pain-Point Research Agent."""

    search_focus: str = Field(description="Summary of the domain/language investigated.")
    evaluated_repos: list[str] = Field(description="List of repositories inspected in Stage 2.")
    proposals: list[ToolProposal] = Field(
        min_length=1,
        description="2 to 4 high-conviction companion tool ideas.",
    )
