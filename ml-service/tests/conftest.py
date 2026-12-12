"""Pytest fixtures for offline-safe RedFox ML service testing."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.cache import CacheClient
from app.core.config import Settings
from app.deps import get_app_settings, get_provider
from app.main import app
from app.providers.base import (
    TICKER_UNIVERSE,
    MarketDataProvider,
    build_quote_from_bars,
    generate_synthetic_ohlcv,
)
from app.schemas import OhlcvBar, QuoteSnapshot, TickerSearchResult


class OfflineSyntheticProvider(MarketDataProvider):
    """Deterministic offline MarketDataProvider for fast, network-free tests."""

    name = "synthetic_test"

    async def get_ohlcv(self, ticker: str, period: str = "1y") -> tuple[list[OhlcvBar], str]:
        bars = generate_synthetic_ohlcv(ticker, period=period)
        return bars, "synthetic_fallback"

    async def get_quote(self, ticker: str) -> QuoteSnapshot:
        bars, source = await self.get_ohlcv(ticker, period="1mo")
        return build_quote_from_bars(ticker, bars, source=source)

    async def search(self, query: str, limit: int = 10) -> list[TickerSearchResult]:
        q = query.strip().upper()
        results = [
            TickerSearchResult(
                ticker=m["ticker"],
                name=m["name"],
                sector=m["sector"],
                exchange=m["exchange"],
            )
            for m in TICKER_UNIVERSE.values()
            if not q or q in m["ticker"] or q in m["name"].upper()
        ]
        return results[:limit]


@pytest.fixture
def sample_bars() -> list[OhlcvBar]:
    """Return 300 deterministic OHLCV bars for NVDA."""
    return generate_synthetic_ohlcv("NVDA", num_bars=300)


@pytest.fixture
def spy_bars() -> list[OhlcvBar]:
    """Return 252 deterministic OHLCV bars for SPY."""
    return generate_synthetic_ohlcv("SPY", period="1y")


@pytest.fixture
def memory_cache() -> CacheClient:
    """Return a pure in-memory CacheClient without Redis network attempts."""
    return CacheClient(redis_url="", default_ttl=60)


@pytest.fixture
def test_settings(tmp_path: Path) -> Settings:
    """Return isolated Settings pointing ARTIFACT_DIR to pytest tmp_path."""
    return Settings(
        REDIS_URL="",
        MARKET_DATA_PROVIDER="yfinance",
        ARTIFACT_DIR=str(tmp_path / "artifacts"),
        LOG_LEVEL="WARNING",
    )


@pytest.fixture
def client(test_settings: Settings) -> TestClient:
    """FastAPI TestClient wired to offline provider and isolated artifact directory."""
    offline_provider = OfflineSyntheticProvider()
    app.dependency_overrides[get_app_settings] = lambda: test_settings
    app.dependency_overrides[get_provider] = lambda: offline_provider
    with TestClient(app) as tc:
        yield tc
    app.dependency_overrides.clear()
