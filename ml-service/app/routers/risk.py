"""Portfolio risk analytics endpoint."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, HTTPException

from app.deps import get_provider
from app.providers.base import MarketDataProvider
from app.schemas import OhlcvBar, RiskAnalyzeRequest, RiskAnalyzeResponse
from app.services.risk import analyze_portfolio_risk

router = APIRouter(prefix="/api/v1/risk", tags=["risk"])


@router.post("/analyze", response_model=RiskAnalyzeResponse)
async def analyze_risk(
    req: RiskAnalyzeRequest,
    provider: MarketDataProvider = Depends(get_provider),
) -> RiskAnalyzeResponse:
    """Compute portfolio Sharpe, Sortino, Max Drawdown, VaR, Beta, HHI, and correlations."""
    position_bars: dict[str, list[OhlcvBar]] = {}
    raw_weights: dict[str, float] = {}

    async def _fetch_pos(ticker: str, candles: list[OhlcvBar] | None) -> tuple[str, list[OhlcvBar]]:
        sym = ticker.strip().upper()
        if candles and len(candles) >= 5:
            return sym, sorted(candles, key=lambda b: b.timestamp)
        bars, _ = await provider.get_ohlcv(sym, period=req.period)
        return sym, bars

    fetched = await asyncio.gather(
        *[_fetch_pos(p.ticker, p.candles) for p in req.positions]
    )

    for pos, (sym, bars) in zip(req.positions, fetched, strict=True):
        position_bars[sym] = bars
        latest_close = bars[-1].close if bars else 1.0
        if pos.weight is not None:
            raw_weights[sym] = raw_weights.get(sym, 0.0) + float(pos.weight)
        elif pos.marketValue is not None:
            raw_weights[sym] = raw_weights.get(sym, 0.0) + float(pos.marketValue)
        elif pos.shares is not None:
            raw_weights[sym] = raw_weights.get(sym, 0.0) + float(pos.shares) * latest_close
        else:
            raw_weights[sym] = raw_weights.get(sym, 0.0) + 1.0

    if req.benchmarkCandles and len(req.benchmarkCandles) >= 5:
        bench_bars = sorted(req.benchmarkCandles, key=lambda b: b.timestamp)
    else:
        bench_ticker = req.benchmarkTicker.strip().upper()
        bench_bars, _ = await provider.get_ohlcv(bench_ticker, period=req.period)

    try:
        return analyze_portfolio_risk(
            position_bars=position_bars,
            raw_weights=raw_weights,
            benchmark_bars=bench_bars,
            risk_free_rate=req.riskFreeRate,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
