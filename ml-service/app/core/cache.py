"""Redis cache wrapper with graceful in-memory TTL fallback."""

from __future__ import annotations

import json
import logging
import threading
import time
from typing import Any

import redis
from redis.exceptions import RedisError

logger = logging.getLogger(__name__)


class CacheClient:
    """Thread-safe cache supporting Redis with automatic in-memory TTL fallback."""

    def __init__(self, redis_url: str | None = None, default_ttl: int = 300) -> None:
        self.redis_url = redis_url
        self.default_ttl = default_ttl
        self._memory: dict[str, tuple[float, str]] = {}
        self._lock = threading.RLock()
        self._redis: redis.Redis | None = None
        self._redis_available: bool = False
        self._connect_redis()

    def _connect_redis(self) -> None:
        if not self.redis_url:
            self._redis = None
            self._redis_available = False
            return
        try:
            client = redis.Redis.from_url(
                self.redis_url,
                decode_responses=True,
                socket_connect_timeout=0.5,
                socket_timeout=0.5,
            )
            client.ping()
            self._redis = client
            self._redis_available = True
            logger.info("Connected to Redis cache at %s", self.redis_url)
        except (RedisError, OSError, ValueError) as exc:
            logger.warning(
                "Redis unavailable (%s); falling back to in-memory TTL cache",
                exc,
            )
            self._redis = None
            self._redis_available = False

    @property
    def backend_mode(self) -> str:
        return "redis" if self._redis_available and self._redis is not None else "memory"

    def _memory_get(self, key: str) -> str | None:
        now = time.monotonic()
        with self._lock:
            item = self._memory.get(key)
            if item is None:
                return None
            expires_at, value = item
            if expires_at <= now:
                self._memory.pop(key, None)
                return None
            return value

    def _memory_set(self, key: str, value: str, ttl: int) -> None:
        expires_at = time.monotonic() + max(1, ttl)
        with self._lock:
            self._memory[key] = (expires_at, value)

    def get(self, key: str) -> str | None:
        if self._redis is not None and self._redis_available:
            try:
                val = self._redis.get(key)
                if val is not None:
                    return str(val)
            except (RedisError, OSError) as exc:
                logger.warning("Redis GET failed (%s); switching to memory fallback", exc)
                self._redis_available = False
        return self._memory_get(key)

    def set(self, key: str, value: str, ttl_seconds: int | None = None) -> None:
        ttl = ttl_seconds if ttl_seconds is not None else self.default_ttl
        self._memory_set(key, value, ttl)
        if self._redis is not None and self._redis_available:
            try:
                self._redis.setex(key, max(1, ttl), value)
            except (RedisError, OSError) as exc:
                logger.warning("Redis SET failed (%s); using memory fallback", exc)
                self._redis_available = False

    def get_json(self, key: str) -> Any | None:
        raw = self.get(key)
        if raw is None:
            return None
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return None

    def set_json(self, key: str, value: Any, ttl_seconds: int | None = None) -> None:
        self.set(key, json.dumps(value), ttl_seconds=ttl_seconds)

    def delete(self, key: str) -> None:
        with self._lock:
            self._memory.pop(key, None)
        if self._redis is not None and self._redis_available:
            try:
                self._redis.delete(key)
            except (RedisError, OSError):
                self._redis_available = False

    def clear(self) -> None:
        with self._lock:
            self._memory.clear()
        if self._redis is not None and self._redis_available:
            try:
                self._redis.flushdb()
            except (RedisError, OSError):
                self._redis_available = False
