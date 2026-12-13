"""Yahoo Finance market data provider with deterministic synthetic fallback."""

from __future__ import annotations

import asyncio
import logging
from datetime import UTC, datetime

import pandas as pd
import yfinance as yf

from app.core.cache import CacheClient
from app.providers.base import (
    TICKER_UNIVERSE,
    MarketDataProvider,
    build_quote_from_bars,
    generate_synthetic_ohlcv,
)
from app.schemas import OhlcvBar, QuoteSnapshot, TickerSearchResult

logger = logging.getLogger(__name__)


class YahooMarketDataProvider(MarketDataProvider):
    """Fetches market OHLCV & quotes via yfinance, falling back to synthetic OHLCV."""

    name = "yfinance"

    def __init__(self, cache: CacheClient | None = None, cache_ttl: int = 300) -> None:
        self.cache = cache
        self.cache_ttl = cache_ttl

    def _download_yfinance(self, ticker: str, period: str) -> list[OhlcvBar]:
        yf_ticker = yf.Ticker(ticker)
        hist: pd.DataFrame = yf_ticker.history(period=period, interval="1d", auto_adjust=True)
        if hist is None or hist.empty:
            raise ValueError(f"Empty yfinance response for {ticker}")

        hist = hist.dropna(subset=["Open", "High", "Low", "Close"])
        if len(hist) < 5:
            raise ValueError(f"Insufficient yfinance rows ({len(hist)}) for {ticker}")

        bars: list[OhlcvBar] = []
        for idx, row in hist.iterrows():
            dt = idx.to_pydatetime() if hasattr(idx, "to_pydatetime") else datetime.now(UTC)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=UTC)
            bars.append(
                OhlcvBar(
                    time=dt.strftime("%Y-%m-%d"),
                    timestamp=int(dt.timestamp()),
                    open=round(float(row["Open"]), 2),
                    high=round(float(row["High"]), 2),
                    low=round(float(row["Low"]), 2),
                    close=round(float(row["Close"]), 2),
                    volume=float(max(0.0, float(row.get("Volume", 0.0)))),
                )
            )
        return bars

    async def get_ohlcv(self, ticker: str, period: str = "1y") -> tuple[list[OhlcvBar], str]:
        symbol = ticker.strip().upper()
        cache_key = f"ohlcv:{self.name}:{symbol}:{period}"
        if self.cache is not None:
            cached = self.cache.get_json(cache_key)
            if cached and isinstance(cached, dict) and cached.get("bars"):
                bars = [OhlcvBar(**item) for item in cached["bars"]]
                return bars, str(cached.get("source", self.name))

        try:
            bars = await asyncio.wait_for(
                asyncio.to_thread(self._download_yfinance, symbol, period),
                timeout=20.0,
            )
            source = "yfinance"
        except Exception as exc:
            logger.warning(
                "yfinance failed for %s (%s); using deterministic synthetic fallback",
                symbol,
                exc,
            )
            bars = generate_synthetic_ohlcv(symbol, period=period)
            source = "synthetic_fallback"

        if self.cache is not None:
            self.cache.set_json(
                cache_key,
                {"source": source, "bars": [b.model_dump() for b in bars]},
                ttl_seconds=self.cache_ttl,
            )
        return bars, source

    async def get_quote(self, ticker: str) -> QuoteSnapshot:
        symbol = ticker.strip().upper()
        bars, source = await self.get_ohlcv(symbol, period="1mo")
        return build_quote_from_bars(symbol, bars, source=source)

    async def search(self, query: str, limit: int = 10) -> list[TickerSearchResult]:
        q = query.strip().upper()
        matches: list[TickerSearchResult] = []
        for meta in TICKER_UNIVERSE.values():
            if (
                not q
                or q in meta["ticker"]
                or q in meta["name"].upper()
                or q in meta["sector"].upper()
            ):
                matches.append(
                    TickerSearchResult(
                        ticker=meta["ticker"],
                        name=meta["name"],
                        sector=meta["sector"],
                        exchange=meta["exchange"],
                    )
                )
        if not matches and q:
            matches.append(
                TickerSearchResult(
                    ticker=q[:10],
                    name=f"{q[:10]} Equity",
                    sector="Equities",
                    exchange="US",
                )
            )
        return matches[:limit]
