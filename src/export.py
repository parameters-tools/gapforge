"""Shared report export helpers for CLI and Web UI."""

from datetime import datetime
from pathlib import Path

from src.schemas.proposals import ResearchReport


def render_markdown_report(report: ResearchReport, timestamp: str) -> str:
    """Render a ResearchReport into a clean, human-readable Markdown brief."""
    lines: list[str] = [
        "# GitHub Pain-Point Research Brief",
        "",
        f"- **Generated**: {timestamp}",
        f"- **Search Focus**: {report.search_focus}",
        f"- **Evaluated Repositories**: {', '.join(report.evaluated_repos)}",
        f"- **Proposals Count**: {len(report.proposals)}",
        "",
        "---",
        "",
    ]

    for idx, proposal in enumerate(report.proposals, start=1):
        lines.extend(
            [
                f"## {idx}. {proposal.tool_name} (`{proposal.target_repo}`)",
                "",
                f"**Validation Score**: {proposal.validation_score}/10",
                "",
                "### Pain Point Summary",
                proposal.pain_point_summary,
                "",
                "### Why Upstream Won't Build It",
                proposal.why_upstream_wont_build_it,
                "",
                "### Existing Alternatives Analysis",
                proposal.existing_alternatives_analysis,
                "",
                "### Proposed Solution",
                proposal.proposed_solution,
                "",
                "### MVP Architecture",
                proposal.mvp_architecture,
                "",
                "### Evidence URLs",
            ]
        )
        for url in proposal.evidence_urls:
            lines.append(f"- {url}")
        lines.extend(["", "---", ""])

    return "\n".join(lines)


def save_report_files(
    report: ResearchReport,
    out_dir: Path = Path("outputs"),
    export_format: str = "both",
) -> tuple[str, list[Path]]:
    """Persist a ResearchReport to JSON and/or Markdown files and return (timestamp, paths)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    saved_paths: list[Path] = []

    if export_format in ("both", "json"):
        json_path = out_dir / f"report_{timestamp}.json"
        json_path.write_text(report.model_dump_json(indent=2), encoding="utf-8")
        saved_paths.append(json_path)

    if export_format in ("both", "md"):
        md_path = out_dir / f"report_{timestamp}.md"
        md_path.write_text(render_markdown_report(report, timestamp), encoding="utf-8")
        saved_paths.append(md_path)

    return timestamp, saved_paths
