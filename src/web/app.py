"""FastAPI backend and SSE streaming server for the github-research-agent Web UI."""

import json
import queue
import re
import threading
from pathlib import Path
from typing import Any, Iterator

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, HTMLResponse, PlainTextResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from src.agent.loop import run_research_agent
from src.cache.sqlite_store import SQLiteCache
from src.config import (
    CACHE_TTL_HOURS,
    GITHUB_TOKEN,
    LLM_API_KEY,
    LLM_BASE_URL,
    LLM_MODEL,
    validate_config,
)
from src.export import render_markdown_report, save_report_files
from src.schemas.proposals import ResearchReport

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
OUTPUTS_DIR = Path("outputs")
REPORT_FILENAME_RE = re.compile(r"^report_[0-9_]+\.json$")

app = FastAPI(title="github-research-agent", version="1.0.0")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


def _safe_report_path(filename: str) -> Path:
    if not REPORT_FILENAME_RE.match(filename):
        raise HTTPException(status_code=400, detail="Invalid report filename.")
    path = OUTPUTS_DIR / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Report not found.")
    return path


@app.get("/", response_class=HTMLResponse)
def index() -> HTMLResponse:
    """Serve the single-page box-style Web UI."""
    html_path = STATIC_DIR / "index.html"
    return HTMLResponse(content=html_path.read_text(encoding="utf-8"))


@app.get("/landing", response_class=HTMLResponse)
def landing() -> HTMLResponse:
    """Serve the GapForge editorial landing page."""
    html_path = STATIC_DIR / "landing.html"
    return HTMLResponse(content=html_path.read_text(encoding="utf-8"))


@app.get("/api/health")
def health() -> dict[str, Any]:
    """Return service health, active model name, credential readiness, and cache stats."""
    cache_stats = SQLiteCache().stats()
    return {
        "status": "ok",
        "model": LLM_MODEL,
        "llm_base_url": LLM_BASE_URL,
        "github_configured": bool(GITHUB_TOKEN),
        "llm_configured": bool(LLM_API_KEY),
        "cache_ttl_hours": CACHE_TTL_HOURS,
        "cache_entries": cache_stats["entries"],
        "cache_size_kb": cache_stats["size_kb"],
    }


@app.get("/api/reports")
def list_reports() -> dict[str, Any]:
    """List saved research reports from the outputs/ directory."""
    OUTPUTS_DIR.mkdir(exist_ok=True)
    items: list[dict[str, Any]] = []
    for path in sorted(OUTPUTS_DIR.glob("report_*.json"), reverse=True):
        if not REPORT_FILENAME_RE.match(path.name):
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue
        timestamp = path.stem.removeprefix("report_")
        md_path = OUTPUTS_DIR / f"{path.stem}.md"
        items.append(
            {
                "filename": path.name,
                "timestamp": timestamp,
                "search_focus": data.get("search_focus", "Untitled Research"),
                "evaluated_repos": data.get("evaluated_repos", []),
                "proposal_count": len(data.get("proposals", [])),
                "has_md": md_path.is_file(),
            }
        )
    return {"reports": items}


@app.get("/api/reports/{filename}")
def get_report(filename: str) -> dict[str, Any]:
    """Return the parsed JSON contents of a saved report."""
    path = _safe_report_path(filename)
    return json.loads(path.read_text(encoding="utf-8"))


@app.get("/api/reports/{filename}/markdown", response_class=PlainTextResponse)
def get_report_markdown(filename: str) -> PlainTextResponse:
    """Return the Markdown brief for a saved report (rendering on the fly if needed)."""
    json_path = _safe_report_path(filename)
    md_path = json_path.with_suffix(".md")
    if md_path.is_file():
        return PlainTextResponse(content=md_path.read_text(encoding="utf-8"))

    data = json.loads(json_path.read_text(encoding="utf-8"))
    timestamp = json_path.stem.removeprefix("report_")
    try:
        report = ResearchReport.model_validate(data)
        return PlainTextResponse(content=render_markdown_report(report, timestamp))
    except Exception:
        # Fallback for legacy reports missing newer fields
        lines = [f"# {data.get('search_focus', 'Research Report')}", ""]
        for idx, p in enumerate(data.get("proposals", []), start=1):
            lines.append(f"## {idx}. {p.get('tool_name', 'Tool')} (`{p.get('target_repo', '')}`)")
            lines.append(p.get("pain_point_summary", ""))
            lines.append("")
        return PlainTextResponse(content="\n".join(lines))


@app.get("/api/reports/{filename}/download")
def download_report(
    filename: str,
    fmt: str = Query(default="json", pattern="^(json|md)$"),
) -> FileResponse:
    """Download a saved report as JSON or Markdown."""
    json_path = _safe_report_path(filename)
    if fmt == "json":
        return FileResponse(
            path=str(json_path),
            filename=json_path.name,
            media_type="application/json",
        )
    md_path = json_path.with_suffix(".md")
    if not md_path.is_file():
        raise HTTPException(status_code=404, detail="Markdown brief not found for this report.")
    return FileResponse(
        path=str(md_path),
        filename=md_path.name,
        media_type="text/markdown",
    )


@app.post("/api/cache/clear")
def clear_cache() -> dict[str, int]:
    """Clear all cached GraphQL responses from SQLite."""
    cache = SQLiteCache()
    removed = cache.clear()
    return {"cleared": removed}


@app.get("/api/run/stream")
def stream_research(
    query: str = Query(..., min_length=3),
    use_cache: bool = Query(default=True),
) -> StreamingResponse:
    """Run the 3-stage research agent and stream progress via Server-Sent Events."""

    def event_stream() -> Iterator[str]:
        def format_sse(event_name: str, data: dict[str, Any]) -> str:
            return f"event: {event_name}\ndata: {json.dumps(data)}\n\n"

        try:
            validate_config()
        except EnvironmentError as exc:
            yield format_sse("agent_error", {"message": str(exc)})
            return

        q: queue.Queue[tuple[str, dict[str, Any]]] = queue.Queue()

        def on_event(payload: dict[str, Any]) -> None:
            ev_type = payload.get("type", "log")
            q.put((ev_type, payload))

        def worker() -> None:
            try:
                report = run_research_agent(
                    user_goal=query,
                    use_cache=use_cache,
                    on_event=on_event,
                )
                timestamp, _ = save_report_files(
                    report, out_dir=OUTPUTS_DIR, export_format="both"
                )
                q.put(
                    (
                        "complete",
                        {
                            "filename": f"report_{timestamp}.json",
                            "timestamp": timestamp,
                            "report": report.model_dump(),
                        },
                    )
                )
            except Exception as exc:
                q.put(("agent_error", {"message": str(exc)}))
            finally:
                q.put(("done", {}))

        thread = threading.Thread(target=worker, daemon=True)
        thread.start()

        while True:
            ev_type, data = q.get()
            if ev_type == "done":
                break
            yield format_sse(ev_type, data)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
