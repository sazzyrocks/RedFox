"""Market data endpoints: quote, technical analysis, and ticker search."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.deps import get_provider
from app.providers.base import MarketDataProvider, build_quote_from_bars, get_ticker_metadata
from app.schemas import MarketAnalysisResponse, QuoteSnapshot, TickerSearchResult
from app.services.indicators import analyze_ohlcv_indicators

router = APIRouter(prefix="/api/v1/market", tags=["market"])


@router.get("/quote/{ticker}", response_model=QuoteSnapshot)
async def get_quote(
    ticker: str,
    provider: MarketDataProvider = Depends(get_provider),
) -> QuoteSnapshot:
    """Return latest quote snapshot for a ticker."""
    return await provider.get_quote(ticker)


@router.get("/analysis/{ticker}", response_model=MarketAnalysisResponse)
async def get_market_analysis(
    ticker: str,
    period: str = Query(default="6mo", pattern="^(1mo|3mo|6mo|1y|2y|5y)$"),
    provider: MarketDataProvider = Depends(get_provider),
) -> MarketAnalysisResponse:
    """Return OHLCV bars, technical indicator series, and market regime score."""
    symbol = ticker.strip().upper()
    bars, source = await provider.get_ohlcv(symbol, period=period)
    meta = get_ticker_metadata(symbol)
    quote = build_quote_from_bars(symbol, bars, source=source)
    _, points, latest, trend = analyze_ohlcv_indicators(bars)

    return MarketAnalysisResponse(
        ticker=symbol,
        name=meta["name"],
        sector=meta["sector"],
        period=period,
        source=source,
        quote=quote,
        candles=bars,
        indicators=points,
        latestIndicators=latest,
        trend=trend,
    )


@router.get("/search")
async def search_tickers(
    q: str = Query(default="", max_length=32),
    limit: int = Query(default=10, ge=1, le=50),
    provider: MarketDataProvider = Depends(get_provider),
) -> dict[str, object]:
    """Search known equity/ETF tickers by symbol, name, or sector."""
    results: list[TickerSearchResult] = await provider.search(q, limit=limit)
    return {"query": q, "results": results}
