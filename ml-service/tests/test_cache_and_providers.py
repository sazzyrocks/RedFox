"""Tests for CacheClient fallback and market data providers."""

from __future__ import annotations

import asyncio
import time

import pytest

from app.core.cache import CacheClient
from app.core.config import Settings
from app.providers.api_providers import AlphaVantageProvider, FinnhubProvider
from app.providers.base import generate_synthetic_ohlcv
from app.providers.factory import get_market_data_provider
from app.providers.yahoo_provider import YahooMarketDataProvider


def test_cache_falls_back_to_memory_when_redis_unreachable() -> None:
    cache = CacheClient(redis_url="redis://127.0.0.1:59999/0", default_ttl=5)
    assert cache.backend_mode == "memory"

    cache.set_json("k1", {"price": 123.45}, ttl_seconds=5)
    assert cache.get_json("k1") == {"price": 123.45}

    cache.delete("k1")
    assert cache.get_json("k1") is None


def test_cache_ttl_expiration() -> None:
    cache = CacheClient(redis_url="", default_ttl=1)
    cache.set("ephemeral", "val", ttl_seconds=1)
    assert cache.get("ephemeral") == "val"
    # Simulate expiry via internal timestamp manipulation for instant deterministic check
    with cache._lock:
        cache._memory["ephemeral"] = (time.monotonic() - 0.1, "val")
    assert cache.get("ephemeral") is None


def test_synthetic_ohlcv_is_deterministic() -> None:
    bars_a = generate_synthetic_ohlcv("AAPL", period="6mo")
    bars_b = generate_synthetic_ohlcv("AAPL", period="6mo")
    assert len(bars_a) == len(bars_b) == 126
    assert [b.model_dump() for b in bars_a] == [b.model_dump() for b in bars_b]
    for bar in bars_a:
        assert bar.high >= max(bar.open, bar.close)
        assert bar.low <= min(bar.open, bar.close)
        assert bar.volume > 0


def test_yahoo_provider_falls_back_on_error(
    monkeypatch: pytest.MonkeyPatch,
    memory_cache: CacheClient,
) -> None:
    provider = YahooMarketDataProvider(cache=memory_cache)

    def _boom(ticker: str, period: str) -> list:
        raise RuntimeError("rate limited")

    monkeypatch.setattr(provider, "_download_yfinance", _boom)

    bars, source = asyncio.run(provider.get_ohlcv("MSFT", period="3mo"))
    assert source == "synthetic_fallback"
    assert len(bars) == 66

    # Second call served from cache
    cached_bars, cached_source = asyncio.run(provider.get_ohlcv("MSFT", period="3mo"))
    assert cached_source == "synthetic_fallback"
    assert len(cached_bars) == 66


def test_api_providers_fallback_without_keys(memory_cache: CacheClient) -> None:
    av = AlphaVantageProvider(api_key=None, cache=memory_cache)
    fh = FinnhubProvider(api_key=None, cache=memory_cache)

    av_bars, av_src = asyncio.run(av.get_ohlcv("SPY", period="1mo"))
    fh_bars, fh_src = asyncio.run(fh.get_ohlcv("QQQ", period="1mo"))

    assert av_src == "synthetic_fallback"
    assert fh_src == "synthetic_fallback"
    assert len(av_bars) == 30
    assert len(fh_bars) == 30


def test_provider_factory_selection() -> None:
    p_yf = get_market_data_provider(Settings(MARKET_DATA_PROVIDER="yfinance", REDIS_URL=""))
    p_av = get_market_data_provider(Settings(MARKET_DATA_PROVIDER="alphavantage", REDIS_URL=""))
    p_fh = get_market_data_provider(Settings(MARKET_DATA_PROVIDER="finnhub", REDIS_URL=""))

    assert isinstance(p_yf, YahooMarketDataProvider)
    assert isinstance(p_av, AlphaVantageProvider)
    assert isinstance(p_fh, FinnhubProvider)


def test_finnhub_placeholder_key_falls_back(memory_cache: CacheClient) -> None:
    fh = FinnhubProvider(api_key="your_finnhub_api_key_here", cache=memory_cache)
    bars, source = asyncio.run(fh.get_ohlcv("AAPL", period="1mo"))
    assert source == "synthetic_fallback"
    assert len(bars) == 30
