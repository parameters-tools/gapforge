"""CLI entry point for github-research-agent."""

import argparse
from pathlib import Path

from rich.console import Console
from rich.panel import Panel
from rich.table import Table

from src.agent.loop import run_research_agent
from src.config import validate_config
from src.export import render_markdown_report, save_report_files
from src.schemas.proposals import ResearchReport

DEFAULT_QUERY = (
    "Find opportunities to build developer tools around trending Rust AI and CLI repositories."
)

console = Console()


def print_summary_table(report: ResearchReport) -> None:
    """Print a Rich summary table of the generated tool proposals to the terminal."""
    console.print()
    console.print(
        Panel.fit(
            f"[bold]Search Focus:[/bold] {report.search_focus}\n"
            f"[bold]Evaluated Repos:[/bold] {', '.join(report.evaluated_repos)}",
            title="[bold green]Research Complete[/bold green]",
            border_style="green",
        )
    )

    table = Table(title="Validated Companion Tool Proposals", show_lines=True)
    table.add_column("#", style="dim", width=3, justify="right")
    table.add_column("Tool Name", style="bold cyan", no_wrap=True)
    table.add_column("Target Repo", style="magenta")
    table.add_column("Score", justify="center", style="bold yellow", width=7)
    table.add_column("Pain Point", overflow="fold")
    table.add_column("MVP Architecture", overflow="fold")

    for idx, proposal in enumerate(report.proposals, start=1):
        table.add_row(
            str(idx),
            proposal.tool_name,
            proposal.target_repo,
            f"{proposal.validation_score}/10",
            proposal.pain_point_summary,
            proposal.mvp_architecture,
        )

    console.print(table)


def parse_args() -> argparse.Namespace:
    """Parse CLI arguments."""
    parser = argparse.ArgumentParser(
        prog="github-research-agent",
        description="Mine high-traction GitHub repositories for validated pain points and companion tool proposals.",
    )
    parser.add_argument(
        "--query",
        "-q",
        type=str,
        default=DEFAULT_QUERY,
        help="Research focus (domain, language, or ecosystem).",
    )
    parser.add_argument(
        "--no-cache",
        action="store_true",
        help="Bypass the SQLite TTL cache and fetch fresh GitHub GraphQL data.",
    )
    parser.add_argument(
        "--format",
        "-f",
        choices=["both", "json", "md"],
        default="both",
        help="Output export format (default: both).",
    )
    return parser.parse_args()


def main() -> None:
    """CLI entry point."""
    args = parse_args()
    validate_config()

    console.print(
        Panel.fit(
            f"[bold]Target:[/bold] {args.query}\n"
            f"[bold]Cache:[/bold] {'Disabled (--no-cache)' if args.no_cache else 'SQLite TTL Enabled'}\n"
            f"[bold]Export Format:[/bold] {args.format}",
            title="[bold blue]GitHub Research Agent[/bold blue]",
            border_style="blue",
        )
    )

    report = run_research_agent(args.query, use_cache=not args.no_cache)
    _, saved_paths = save_report_files(
        report, out_dir=Path("outputs"), export_format=args.format
    )

    print_summary_table(report)

    for path in saved_paths:
        console.print(f"[green]Saved report:[/green] {path}")


if __name__ == "__main__":
    main()
