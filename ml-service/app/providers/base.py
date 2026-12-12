"""Base abstract MarketDataProvider, ticker universe metadata, and deterministic OHLCV."""

from __future__ import annotations

import hashlib
from abc import ABC, abstractmethod
from datetime import UTC, datetime, timedelta
from typing import Any

import numpy as np

from app.schemas import OhlcvBar, QuoteSnapshot, TickerSearchResult

TICKER_UNIVERSE: dict[str, dict[str, Any]] = {
    "SPY": {
        "ticker": "SPY",
        "name": "SPDR S&P 500 ETF Trust",
        "sector": "Index ETF",
        "exchange": "NYSE Arca",
        "base_price": 572.4,
        "annual_drift": 0.11,
        "annual_vol": 0.14,
    },
    "QQQ": {
        "ticker": "QQQ",
        "name": "Invesco QQQ Trust",
        "sector": "Index ETF",
        "exchange": "NASDAQ",
        "base_price": 494.8,
        "annual_drift": 0.15,
        "annual_vol": 0.19,
    },
    "DIA": {
        "ticker": "DIA",
        "name": "SPDR Dow Jones Industrial Average ETF",
        "sector": "Index ETF",
        "exchange": "NYSE Arca",
        "base_price": 428.5,
        "annual_drift": 0.09,
        "annual_vol": 0.13,
    },
    "AAPL": {
        "ticker": "AAPL",
        "name": "Apple Inc.",
        "sector": "Technology",
        "exchange": "NASDAQ",
        "base_price": 226.4,
        "annual_drift": 0.14,
        "annual_vol": 0.23,
    },
    "MSFT": {
        "ticker": "MSFT",
        "name": "Microsoft Corporation",
        "sector": "Technology",
        "exchange": "NASDAQ",
        "base_price": 422.1,
        "annual_drift": 0.16,
        "annual_vol": 0.22,
    },
    "NVDA": {
        "ticker": "NVDA",
        "name": "NVIDIA Corporation",
        "sector": "Semiconductors",
        "exchange": "NASDAQ",
        "base_price": 134.8,
        "annual_drift": 0.28,
        "annual_vol": 0.42,
    },
    "GOOGL": {
        "ticker": "GOOGL",
        "name": "Alphabet Inc.",
        "sector": "Communication Services",
        "exchange": "NASDAQ",
        "base_price": 176.2,
        "annual_drift": 0.14,
        "annual_vol": 0.25,
    },
    "AMZN": {
        "ticker": "AMZN",
        "name": "Amazon.com, Inc.",
        "sector": "Consumer Discretionary",
        "exchange": "NASDAQ",
        "base_price": 208.5,
        "annual_drift": 0.16,
        "annual_vol": 0.27,
    },
    "META": {
        "ticker": "META",
        "name": "Meta Platforms, Inc.",
        "sector": "Communication Services",
        "exchange": "NASDAQ",
        "base_price": 584.3,
        "annual_drift": 0.19,
        "annual_vol": 0.31,
    },
    "TSLA": {
        "ticker": "TSLA",
        "name": "Tesla, Inc.",
        "sector": "Automotive & Clean Energy",
        "exchange": "NASDAQ",
        "base_price": 248.6,
        "annual_drift": 0.12,
        "annual_vol": 0.48,
    },
    "JPM": {
        "ticker": "JPM",
        "name": "JPMorgan Chase & Co.",
        "sector": "Financials",
        "exchange": "NYSE",
        "base_price": 236.9,
        "annual_drift": 0.11,
        "annual_vol": 0.20,
    },
    "TLT": {
        "ticker": "TLT",
        "name": "iShares 20+ Year Treasury Bond ETF",
        "sector": "Fixed Income",
        "exchange": "NASDAQ",
        "base_price": 92.4,
        "annual_drift": 0.03,
        "annual_vol": 0.16,
    },
    "GLD": {
        "ticker": "GLD",
        "name": "SPDR Gold Shares",
        "sector": "Commodities",
        "exchange": "NYSE Arca",
        "base_price": 246.8,
        "annual_drift": 0.08,
        "annual_vol": 0.15,
    },
}

PERIOD_TO_DAYS: dict[str, int] = {
    "1mo": 22,
    "3mo": 66,
    "6mo": 126,
    "1y": 252,
    "2y": 504,
    "5y": 1260,
}


def get_ticker_metadata(ticker: str) -> dict[str, Any]:
    """Return known ticker metadata or deterministic defaults for unknown tickers."""
    symbol = ticker.strip().upper()
    if symbol in TICKER_UNIVERSE:
        return TICKER_UNIVERSE[symbol]

    digest = hashlib.sha256(symbol.encode("utf-8")).digest()
    base_price = 45.0 + (int.from_bytes(digest[:2], "big") % 350)
    return {
        "ticker": symbol,
        "name": f"{symbol} Equity",
        "sector": "Equities",
        "exchange": "NASDAQ",
        "base_price": float(base_price),
        "annual_drift": 0.10,
        "annual_vol": 0.24,
    }


def generate_synthetic_ohlcv(
    ticker: str,
    period: str = "1y",
    num_bars: int | None = None,
    end_date: datetime | None = None,
) -> list[OhlcvBar]:
    """Generate deterministic realistic OHLCV bars for offline fallback and tests."""
    symbol = ticker.strip().upper()
    meta = get_ticker_metadata(symbol)
    n_bars = num_bars if num_bars is not None else PERIOD_TO_DAYS.get(period, 252)
    n_bars = max(30, n_bars)

    seed_bytes = hashlib.sha256(f"{symbol}:{period}".encode()).digest()
    seed = int.from_bytes(seed_bytes[:8], "big")
    rng = np.random.default_rng(seed)

    dt = 1.0 / 252.0
    drift = float(meta["annual_drift"])
    vol = float(meta["annual_vol"])
    base_price = float(meta["base_price"])

    # Generate trading dates ending at fixed or provided date (weekdays only)
    anchor = end_date or datetime(2026, 12, 10, 16, 0, 0, tzinfo=UTC)
    dates: list[datetime] = []
    cur = anchor
    while len(dates) < n_bars:
        if cur.weekday() < 5:
            dates.append(cur)
        cur -= timedelta(days=1)
    dates.reverse()

    # Mean-reverting volatility + cyclical regime component + geometric Brownian motion
    shocks = rng.normal(0.0, 1.0, size=n_bars)
    regime_cycle = np.sin(np.linspace(0, 6.0 * np.pi, n_bars)) * 0.0012
    daily_returns = (drift - 0.5 * vol**2) * dt + vol * np.sqrt(dt) * shocks + regime_cycle

    closes = np.empty(n_bars, dtype=np.float64)
    # Back-calculate starting price so final close lands near base_price
    raw_path = np.exp(np.cumsum(daily_returns))
    scale = base_price / raw_path[-1]
    closes[:] = np.maximum(1.0, raw_path * scale)

    bars: list[OhlcvBar] = []
    base_volume = 12_000_000 if symbol in {"SPY", "QQQ", "NVDA", "AAPL", "TSLA"} else 3_500_000
    for i, dt_val in enumerate(dates):
        close = float(closes[i])
        prev_close = float(closes[i - 1]) if i > 0 else close * (1.0 - daily_returns[0])
        open_gap = float(rng.normal(0.0, vol * np.sqrt(dt) * 0.25))
        open_px = max(0.5, prev_close * (1.0 + open_gap))
        intraday_range = max(0.004, abs(float(rng.normal(0.0, vol * np.sqrt(dt) * 0.85))))
        high_px = max(open_px, close) * (1.0 + intraday_range * 0.5)
        low_px = max(0.25, min(open_px, close) * (1.0 - intraday_range * 0.5))
        vol_mult = 0.75 + abs(daily_returns[i]) * 35.0 + float(rng.uniform(0.0, 0.6))
        volume = int(base_volume * vol_mult)

        bars.append(
            OhlcvBar(
                time=dt_val.strftime("%Y-%m-%d"),
                timestamp=int(dt_val.timestamp()),
                open=round(open_px, 2),
                high=round(high_px, 2),
                low=round(low_px, 2),
                close=round(close, 2),
                volume=float(volume),
            )
        )
    return bars


def build_quote_from_bars(
    ticker: str,
    bars: list[OhlcvBar],
    source: str,
) -> QuoteSnapshot:
    """Build a QuoteSnapshot from an ordered list of OHLCV bars."""
    symbol = ticker.strip().upper()
    meta = get_ticker_metadata(symbol)
    latest = bars[-1]
    prev = bars[-2] if len(bars) >= 2 else latest
    change = round(latest.close - prev.close, 2)
    change_pct = round((change / prev.close) * 100.0, 2) if prev.close > 0 else 0.0

    return QuoteSnapshot(
        ticker=symbol,
        name=meta["name"],
        sector=meta["sector"],
        price=round(latest.close, 2),
        previousClose=round(prev.close, 2),
        change=change,
        changePercent=change_pct,
        open=round(latest.open, 2),
        high=round(latest.high, 2),
        low=round(latest.low, 2),
        volume=float(latest.volume),
        source=source,
        updatedAt=datetime.now(UTC).isoformat(),
    )


class MarketDataProvider(ABC):
    """Abstract base class for RedFox market data providers."""

    name: str = "base"

    @abstractmethod
    async def get_ohlcv(self, ticker: str, period: str = "1y") -> tuple[list[OhlcvBar], str]:
        """Return (ordered OHLCV bars, source_label) for a ticker."""

    @abstractmethod
    async def get_quote(self, ticker: str) -> QuoteSnapshot:
        """Return the latest quote snapshot for a ticker."""

    @abstractmethod
    async def search(self, query: str, limit: int = 10) -> list[TickerSearchResult]:
        """Search matching tickers by symbol or name."""
