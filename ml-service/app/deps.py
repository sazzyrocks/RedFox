"""FastAPI dependency providers for settings, cache, and market data provider."""

from __future__ import annotations

from functools import lru_cache

from app.core.cache import CacheClient
from app.core.config import Settings, get_settings
from app.providers.base import MarketDataProvider
from app.providers.factory import get_market_data_provider


@lru_cache
def get_cache_client() -> CacheClient:
    """Return singleton CacheClient configured from application settings."""
    cfg = get_settings()
    return CacheClient(redis_url=cfg.REDIS_URL, default_ttl=cfg.CACHE_TTL_SECONDS)


def get_app_settings() -> Settings:
    """Dependency returning application settings."""
    return get_settings()


def get_provider() -> MarketDataProvider:
    """Dependency returning the configured MarketDataProvider."""
    cfg = get_settings()
    cache = get_cache_client()
    return get_market_data_provider(cfg, cache=cache)
