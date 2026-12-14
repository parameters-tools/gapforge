"""Configuration loading, constants, and environment validation."""

import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

# GitHub GraphQL API v4 configuration
GITHUB_TOKEN: str | None = os.getenv("GITHUB_TOKEN")
GITHUB_GRAPHQL_URL: str = "https://api.github.com/graphql"

# OpenAI-compatible LLM backend configuration
LLM_BASE_URL: str = os.getenv("LLM_BASE_URL", "https://api.sarvam.ai/v2")
LLM_API_KEY: str | None = os.getenv("LLM_API_KEY")
LLM_MODEL: str = os.getenv("LLM_MODEL", "sarvam-105b")

# Agent loop & model parameters
DEFAULT_MAX_STEPS: int = 10
DEFAULT_MAX_TOKENS: int = 16384
DEFAULT_TEMPERATURE: float = 0.2

# GraphQL inspection limits
README_MAX_CHARS: int = 3500
MAX_ISSUES: int = 10
MAX_CLOSED_PRS: int = 10

# SQLite cache configuration
CACHE_DB_PATH: Path = Path("cache/github_cache.db")
CACHE_TTL_HOURS: float = float(os.getenv("CACHE_TTL_HOURS", "24"))
CACHE_TTL_SECONDS: int = int(CACHE_TTL_HOURS * 3600)


def validate_config() -> None:
    """Validate that required API credentials are present in the environment."""
    if not GITHUB_TOKEN:
        raise EnvironmentError("Missing GITHUB_TOKEN in .env or environment.")
    if not LLM_API_KEY:
        raise EnvironmentError("Missing LLM_API_KEY in .env or environment.")
