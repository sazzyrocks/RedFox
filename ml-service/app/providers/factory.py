"""Factory for selecting the configured market data provider."""

from __future__ import annotations

from app.core.cache import CacheClient
from app.core.config import Settings
from app.providers.api_providers import AlphaVantageProvider, FinnhubProvider
from app.providers.base import MarketDataProvider
from app.providers.yahoo_provider import YahooMarketDataProvider


def get_market_data_provider(
    settings: Settings,
    cache: CacheClient | None = None,
) -> MarketDataProvider:
    """Instantiate the configured MarketDataProvider."""
    name = settings.MARKET_DATA_PROVIDER.strip().lower()
    if name in {"alphavantage", "alpha_vantage"}:
        return AlphaVantageProvider(
            api_key=settings.ALPHA_VANTAGE_API_KEY,
            cache=cache,
            cache_ttl=settings.CACHE_TTL_SECONDS,
        )
    if name == "finnhub":
        return FinnhubProvider(
            api_key=settings.FINNHUB_API_KEY,
            cache=cache,
            cache_ttl=settings.CACHE_TTL_SECONDS,
        )
    return YahooMarketDataProvider(cache=cache, cache_ttl=settings.CACHE_TTL_SECONDS)
