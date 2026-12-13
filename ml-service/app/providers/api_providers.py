"""AlphaVantage and Finnhub market data providers with deterministic fallback."""

from __future__ import annotations

import logging
from datetime import UTC, datetime

import httpx

from app.core.cache import CacheClient
from app.providers.base import (
    PERIOD_TO_DAYS,
    TICKER_UNIVERSE,
    MarketDataProvider,
    build_quote_from_bars,
    generate_synthetic_ohlcv,
)
from app.providers.yahoo_provider import YahooMarketDataProvider
from app.schemas import OhlcvBar, QuoteSnapshot, TickerSearchResult

logger = logging.getLogger(__name__)


def _is_valid_api_key(api_key: str | None) -> bool:
    if not api_key:
        return False
    cleaned = api_key.strip()
    return bool(cleaned) and not cleaned.startswith("your_")


class AlphaVantageProvider(MarketDataProvider):
    """Market data provider backed by Alpha Vantage REST API with synthetic fallback."""

    name = "alphavantage"
    BASE_URL = "https://www.alphavantage.co/query"

    def __init__(
        self,
        api_key: str | None = None,
        cache: CacheClient | None = None,
        cache_ttl: int = 300,
    ) -> None:
        self.api_key = api_key
        self.cache = cache
        self.cache_ttl = cache_ttl

    async def get_ohlcv(self, ticker: str, period: str = "1y") -> tuple[list[OhlcvBar], str]:
        symbol = ticker.strip().upper()
        cache_key = f"ohlcv:{self.name}:{symbol}:{period}"
        if self.cache is not None:
            cached = self.cache.get_json(cache_key)
            if cached and cached.get("bars"):
                return [OhlcvBar(**b) for b in cached["bars"]], str(cached["source"])

        if not self.api_key:
            logger.warning("ALPHA_VANTAGE_API_KEY not configured; using synthetic fallback")
            bars = generate_synthetic_ohlcv(symbol, period=period)
            return bars, "synthetic_fallback"

        n_days = PERIOD_TO_DAYS.get(period, 252)
        outputsize = "full" if n_days > 100 else "compact"
        params = {
            "function": "TIME_SERIES_DAILY",
            "symbol": symbol,
            "outputsize": outputsize,
            "apikey": self.api_key,
        }
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(self.BASE_URL, params=params)
                resp.raise_for_status()
                payload = resp.json()

            series = payload.get("Time Series (Daily)")
            if not isinstance(series, dict) or not series:
                raise ValueError("Missing AlphaVantage daily time series")

            bars: list[OhlcvBar] = []
            for date_str in sorted(series.keys())[-n_days:]:
                row = series[date_str]
                dt = datetime.strptime(date_str, "%Y-%m-%d").replace(tzinfo=UTC)
                bars.append(
                    OhlcvBar(
                        time=date_str,
                        timestamp=int(dt.timestamp()),
                        open=round(float(row["1. open"]), 2),
                        high=round(float(row["2. high"]), 2),
                        low=round(float(row["3. low"]), 2),
                        close=round(float(row["4. close"]), 2),
                        volume=float(row["5. volume"]),
                    )
                )
            source = "alphavantage"
        except Exception as exc:
            logger.warning("AlphaVantage failed for %s (%s); using fallback", symbol, exc)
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
        if self.api_key and q:
            try:
                async with httpx.AsyncClient(timeout=5.0) as client:
                    resp = await client.get(
                        self.BASE_URL,
                        params={
                            "function": "SYMBOL_SEARCH",
                            "keywords": q,
                            "apikey": self.api_key,
                        },
                    )
                    resp.raise_for_status()
                    best = resp.json().get("bestMatches", [])
                if best:
                    return [
                        TickerSearchResult(
                            ticker=item.get("1. symbol", q),
                            name=item.get("2. name", q),
                            sector=item.get("3. type", "Equity"),
                            exchange=item.get("4. region", "US"),
                        )
                        for item in best[:limit]
                    ]
            except Exception as exc:
                logger.warning("AlphaVantage search failed (%s)", exc)

        return [
            TickerSearchResult(
                ticker=m["ticker"],
                name=m["name"],
                sector=m["sector"],
                exchange=m["exchange"],
            )
            for m in TICKER_UNIVERSE.values()
            if not q or q in m["ticker"] or q in m["name"].upper()
        ][:limit]


class FinnhubProvider(MarketDataProvider):
    """Market data provider backed by Finnhub REST API with synthetic fallback."""

    name = "finnhub"
    BASE_URL = "https://finnhub.io/api/v1"

    def __init__(
        self,
        api_key: str | None = None,
        cache: CacheClient | None = None,
        cache_ttl: int = 300,
    ) -> None:
        self.api_key = api_key
        self.cache = cache
        self.cache_ttl = cache_ttl

    async def get_ohlcv(self, ticker: str, period: str = "1y") -> tuple[list[OhlcvBar], str]:
        symbol = ticker.strip().upper()
        cache_key = f"ohlcv:{self.name}:{symbol}:{period}"
        if self.cache is not None:
            cached = self.cache.get_json(cache_key)
            if cached and cached.get("bars"):
                return [OhlcvBar(**b) for b in cached["bars"]], str(cached["source"])

        if not _is_valid_api_key(self.api_key):
            logger.warning("FINNHUB_API_KEY not configured; using synthetic fallback")
            bars = generate_synthetic_ohlcv(symbol, period=period)
            return bars, "synthetic_fallback"

        n_days = PERIOD_TO_DAYS.get(period, 252)
        now_ts = int(datetime.now(UTC).timestamp())
        # Buffer calendar days for weekends/holidays
        from_ts = now_ts - int(n_days * 1.55) * 86400
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    f"{self.BASE_URL}/stock/candle",
                    params={
                        "symbol": symbol,
                        "resolution": "D",
                        "from": from_ts,
                        "to": now_ts,
                        "token": self.api_key,
                    },
                )
                resp.raise_for_status()
                payload = resp.json()

            if payload.get("s") != "ok" or not payload.get("c"):
                raise ValueError(f"Finnhub returned status {payload.get('s')}")

            bars: list[OhlcvBar] = []
            for ts, o, h, low_val, c, v in zip(
                payload["t"],
                payload["o"],
                payload["h"],
                payload["l"],
                payload["c"],
                payload["v"],
                strict=False,
            ):
                dt = datetime.fromtimestamp(int(ts), tz=UTC)
                bars.append(
                    OhlcvBar(
                        time=dt.strftime("%Y-%m-%d"),
                        timestamp=int(ts),
                        open=round(float(o), 2),
                        high=round(float(h), 2),
                        low=round(float(low_val), 2),
                        close=round(float(c), 2),
                        volume=float(v),
                    )
                )
            bars = bars[-n_days:]
            source = "finnhub"
        except Exception as exc:
            logger.warning(
                "Finnhub candles failed for %s (%s); trying yfinance + live Finnhub quote",
                symbol,
                exc,
            )
            yf_provider = YahooMarketDataProvider(cache=self.cache, cache_ttl=self.cache_ttl)
            bars, source = await yf_provider.get_ohlcv(symbol, period=period)
            live_quote = await self._fetch_live_quote(symbol)
            if live_quote is not None and bars:
                last = bars[-1]
                bars[-1] = OhlcvBar(
                    time=last.time,
                    timestamp=last.timestamp,
                    open=last.open,
                    high=max(last.high, live_quote.high, live_quote.price),
                    low=min(last.low, live_quote.low, live_quote.price),
                    close=live_quote.price,
                    volume=last.volume,
                )
                source = "finnhub"

        if self.cache is not None:
            self.cache.set_json(
                cache_key,
                {"source": source, "bars": [b.model_dump() for b in bars]},
                ttl_seconds=self.cache_ttl,
            )
        return bars, source

    async def _fetch_live_quote(self, symbol: str) -> QuoteSnapshot | None:
        if not _is_valid_api_key(self.api_key):
            return None
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(
                    f"{self.BASE_URL}/quote",
                    params={"symbol": symbol, "token": self.api_key},
                )
                resp.raise_for_status()
                payload = resp.json()
            price = float(payload.get("c") or 0)
            if price <= 0:
                return None
            prev_close = float(payload.get("pc") or price)
            change = (
                float(payload.get("d"))
                if payload.get("d") is not None
                else round(price - prev_close, 2)
            )
            change_pct = (
                float(payload.get("dp"))
                if payload.get("dp") is not None
                else (round((change / prev_close) * 100, 2) if prev_close > 0 else 0.0)
            )
            meta = TICKER_UNIVERSE.get(symbol, {})
            return QuoteSnapshot(
                ticker=symbol,
                name=meta.get("name", f"{symbol} Equity"),
                sector=meta.get("sector", "Equities"),
                price=round(price, 2),
                previousClose=round(prev_close, 2),
                change=round(change, 2),
                changePercent=round(change_pct, 2),
                open=round(float(payload.get("o") or price), 2),
                high=round(float(payload.get("h") or price), 2),
                low=round(float(payload.get("l") or price), 2),
                volume=0.0,
                source="finnhub",
                updatedAt=datetime.now(UTC).isoformat(),
            )
        except Exception as exc:
            logger.warning("Finnhub /quote failed for %s (%s)", symbol, exc)
            return None

    async def get_quote(self, ticker: str) -> QuoteSnapshot:
        symbol = ticker.strip().upper()
        live_quote = await self._fetch_live_quote(symbol)
        if live_quote is not None:
            return live_quote
        bars, source = await self.get_ohlcv(symbol, period="1mo")
        return build_quote_from_bars(symbol, bars, source=source)

    async def search(self, query: str, limit: int = 10) -> list[TickerSearchResult]:
        q = query.strip().upper()
        if _is_valid_api_key(self.api_key) and q:
            try:
                async with httpx.AsyncClient(timeout=5.0) as client:
                    resp = await client.get(
                        f"{self.BASE_URL}/search",
                        params={"q": q, "token": self.api_key},
                    )
                    resp.raise_for_status()
                    results = resp.json().get("result", [])
                if results:
                    return [
                        TickerSearchResult(
                            ticker=item.get("symbol", q),
                            name=item.get("description", q),
                            sector=item.get("type", "Equity"),
                            exchange="US",
                        )
                        for item in results[:limit]
                    ]
            except Exception as exc:
                logger.warning("Finnhub search failed (%s)", exc)

        return [
            TickerSearchResult(
                ticker=m["ticker"],
                name=m["name"],
                sector=m["sector"],
                exchange=m["exchange"],
            )
            for m in TICKER_UNIVERSE.values()
            if not q or q in m["ticker"] or q in m["name"].upper()
        ][:limit]
