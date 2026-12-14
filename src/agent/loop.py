"""Multi-turn raw tool-calling agent loop with self-healing JSON validation."""

import json
import re
from typing import Any, Callable, Optional

from openai import OpenAI
from pydantic import ValidationError
from rich.console import Console

from src.agent.prompts import SYSTEM_PROMPT
from src.cache.sqlite_store import SQLiteCache
from src.config import (
    DEFAULT_MAX_STEPS,
    DEFAULT_MAX_TOKENS,
    DEFAULT_TEMPERATURE,
    LLM_API_KEY,
    LLM_BASE_URL,
    LLM_MODEL,
)
from src.schemas.proposals import ResearchReport
from src.tools.github_graphql import TOOLS_SPEC, build_tool_registry

console = Console()


def _extract_json_block(text: str) -> str:
    """Strip reasoning <think> tags and optional markdown code fences around JSON."""
    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL).strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence_match:
        return fence_match.group(1).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        return cleaned[start : end + 1]
    return cleaned


def run_research_agent(
    user_goal: str,
    max_steps: int = DEFAULT_MAX_STEPS,
    use_cache: bool = True,
    on_event: Optional[Callable[[dict[str, Any]], None]] = None,
) -> ResearchReport:
    """Execute the multi-turn GitHub research state machine and return a validated ResearchReport."""
    def emit(event_type: str, **payload: Any) -> None:
        if on_event is not None:
            on_event({"type": event_type, **payload})

    client = OpenAI(base_url=LLM_BASE_URL, api_key=LLM_API_KEY)
    cache: Optional[SQLiteCache] = SQLiteCache() if use_cache else None
    tool_registry = build_tool_registry(cache=cache)

    messages: list[dict] = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": user_goal},
    ]

    for step in range(1, max_steps + 1):
        console.print(f"\n[bold cyan][Step {step}/{max_steps}][/bold cyan] Calling [bold]{LLM_MODEL}[/bold]...")
        emit("step", step=step, max_steps=max_steps, model=LLM_MODEL)
        response = client.chat.completions.create(
            model=LLM_MODEL,
            messages=messages,
            tools=TOOLS_SPEC,
            tool_choice="auto",
            temperature=DEFAULT_TEMPERATURE,
            max_tokens=DEFAULT_MAX_TOKENS,
        )

        choice = response.choices[0]
        msg = choice.message

        assistant_msg: dict = {"role": "assistant", "content": msg.content or ""}
        if msg.tool_calls:
            assistant_msg["tool_calls"] = [
                {
                    "id": tc.id,
                    "type": "function",
                    "function": {
                        "name": tc.function.name,
                        "arguments": tc.function.arguments,
                    },
                }
                for tc in msg.tool_calls
            ]
        messages.append(assistant_msg)

        if msg.tool_calls:
            for tc in msg.tool_calls:
                fn_name = tc.function.name
                raw_args = tc.function.arguments or "{}"
                console.print(f"  [dim]-> Tool Call:[/dim] [green]{fn_name}[/green]({raw_args})")
                emit("tool_call", step=step, tool=fn_name, args=raw_args)

                fn = tool_registry.get(fn_name)
                if not fn:
                    tool_output = json.dumps({"error": f"Unknown tool: {fn_name}"})
                else:
                    try:
                        parsed_args = json.loads(raw_args)
                        if not isinstance(parsed_args, dict):
                            raise ValueError("Tool arguments must decode to a JSON object.")
                        tool_output = fn(**parsed_args)
                    except Exception as exc:
                        tool_output = json.dumps({"error": str(exc)})

                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc.id,
                        "name": fn_name,
                        "content": tool_output,
                    }
                )
            continue

        if choice.finish_reason == "length":
            console.print("  [yellow][!] Output truncated due to max_tokens; requesting concise JSON...[/yellow]")
            emit("warning", step=step, message="Output truncated due to max_tokens; requesting concise JSON.")
            messages.append(
                {
                    "role": "user",
                    "content": (
                        "Your previous JSON response was cut off due to token length (finish_reason='length'). "
                        "Re-emit the complete, valid JSON object now, keeping each string field concise (1-2 sentences)."
                    ),
                }
            )
            continue

        if msg.content:
            raw_json = _extract_json_block(msg.content)
            try:
                return ResearchReport.model_validate_json(raw_json)
            except ValidationError as err:
                first_err = err.errors()[0]["msg"] if err.errors() else str(err)
                console.print(
                    f"  [yellow][!] JSON validation failed, requesting self-correction:[/yellow] {first_err}"
                )
                emit("warning", step=step, message=f"JSON validation failed: {first_err}")
                messages.append(
                    {
                        "role": "user",
                        "content": (
                            f"Your output failed Pydantic JSON validation:\n{err}\n"
                            "Return ONLY the complete, valid JSON object matching the schema."
                        ),
                    }
                )
                continue

        messages.append(
            {
                "role": "user",
                "content": "Empty response received. Please call a tool or return the final valid ResearchReport JSON.",
            }
        )

    raise RuntimeError(f"Agent exceeded max_steps ({max_steps}) without producing a report.")
