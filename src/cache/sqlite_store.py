"""SQLite TTL cache for GitHub GraphQL tool responses."""

import hashlib
import json
import sqlite3
import time
from pathlib import Path
from typing import Any, Optional

from src.config import CACHE_DB_PATH, CACHE_TTL_SECONDS


class SQLiteCache:
    """Persistent SQLite cache with per-entry TTL expiration."""

    def __init__(
        self,
        db_path: Path | str = CACHE_DB_PATH,
        ttl_seconds: int = CACHE_TTL_SECONDS,
    ) -> None:
        self.db_path = Path(db_path)
        self.ttl_seconds = ttl_seconds
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.db_path)

    def _init_db(self) -> None:
        """Create the cache table and index if they do not already exist."""
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS tool_cache (
                    cache_key TEXT PRIMARY KEY,
                    tool_name TEXT NOT NULL,
                    args_json TEXT NOT NULL,
                    response_json TEXT NOT NULL,
                    created_at REAL NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_tool_cache_created_at
                ON tool_cache (created_at)
                """
            )

    @staticmethod
    def build_key(tool_name: str, args: dict[str, Any]) -> str:
        """Compute a deterministic SHA-256 cache key from tool name and sorted args."""
        canonical = json.dumps(
            {"tool": tool_name, "args": args},
            sort_keys=True,
            separators=(",", ":"),
            default=str,
        )
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    def get(self, tool_name: str, args: dict[str, Any]) -> Optional[str]:
        """Return cached response JSON if present and within TTL, else None."""
        cache_key = self.build_key(tool_name, args)
        now = time.time()

        with self._connect() as conn:
            row = conn.execute(
                "SELECT response_json, created_at FROM tool_cache WHERE cache_key = ?",
                (cache_key,),
            ).fetchone()

            if row is None:
                return None

            response_json, created_at = row
            if (now - created_at) > self.ttl_seconds:
                conn.execute("DELETE FROM tool_cache WHERE cache_key = ?", (cache_key,))
                return None

            return str(response_json)

    def set(self, tool_name: str, args: dict[str, Any], response: str) -> None:
        """Store or update a tool response in the SQLite cache."""
        cache_key = self.build_key(tool_name, args)
        args_json = json.dumps(args, sort_keys=True, default=str)
        now = time.time()

        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO tool_cache (cache_key, tool_name, args_json, response_json, created_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(cache_key) DO UPDATE SET
                    response_json = excluded.response_json,
                    created_at = excluded.created_at
                """,
                (cache_key, tool_name, args_json, response, now),
            )

    def purge_expired(self) -> int:
        """Delete all expired entries and return the number of rows removed."""
        cutoff = time.time() - self.ttl_seconds
        with self._connect() as conn:
            cursor = conn.execute(
                "DELETE FROM tool_cache WHERE created_at < ?",
                (cutoff,),
            )
            return cursor.rowcount

    def clear(self) -> int:
        """Remove all entries from the cache and return the number of rows removed."""
        with self._connect() as conn:
            cursor = conn.execute("DELETE FROM tool_cache")
            return cursor.rowcount

    def stats(self) -> dict[str, Any]:
        """Return cache entry count and database size in kilobytes."""
        with self._connect() as conn:
            row = conn.execute("SELECT COUNT(*) FROM tool_cache").fetchone()
            entries = int(row[0]) if row else 0
        size_bytes = self.db_path.stat().st_size if self.db_path.exists() else 0
        return {
            "entries": entries,
            "size_kb": round(size_bytes / 1024, 1),
        }
