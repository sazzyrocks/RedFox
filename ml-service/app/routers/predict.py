"""ML prediction and walk-forward training endpoints."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, HTTPException

from app.core.config import Settings
from app.deps import get_app_settings, get_provider
from app.ml.trainer import predict_from_artifacts, train_and_evaluate
from app.providers.base import MarketDataProvider
from app.schemas import (
    ModelTrainMetrics,
    OhlcvBar,
    PredictRequest,
    PredictResponse,
    TrainRequest,
    TrainResponse,
)

router = APIRouter(prefix="/api/v1", tags=["ml"])


def _merge_bars(base_bars: list[OhlcvBar], extra_bars: list[OhlcvBar]) -> list[OhlcvBar]:
    by_time = {b.time: b for b in base_bars}
    for bar in extra_bars:
        by_time[bar.time] = bar
    return sorted(by_time.values(), key=lambda b: b.timestamp)


async def _resolve_training_bars(
    ticker: str,
    candles: list[OhlcvBar] | None,
    provider: MarketDataProvider,
    min_bars: int = 80,
) -> list[OhlcvBar]:
    if candles and len(candles) >= min_bars:
        return sorted(candles, key=lambda b: b.timestamp)
    hist_bars, _ = await provider.get_ohlcv(ticker, period="2y")
    if candles:
        return _merge_bars(hist_bars, candles)
    return hist_bars


@router.post("/predict", response_model=PredictResponse)
async def predict(
    req: PredictRequest,
    settings: Settings = Depends(get_app_settings),
    provider: MarketDataProvider = Depends(get_provider),
) -> PredictResponse:
    """Generate a directional & quantile price forecast for a ticker."""
    symbol = req.ticker.strip().upper()
    if not symbol:
        raise HTTPException(status_code=422, detail="Ticker cannot be empty")

    training_bars = await _resolve_training_bars(
        symbol, req.candles, provider, min_bars=80
    )

    try:
        artifacts = await asyncio.to_thread(
            train_and_evaluate,
            symbol,
            req.horizonDays,
            training_bars,
            settings.artifact_path,
            req.forceRetrain,
        )
        inference_bars = training_bars
        if req.candles and len(req.candles) >= 40:
            inference_bars = sorted(req.candles, key=lambda b: b.timestamp)

        return await asyncio.to_thread(
            predict_from_artifacts,
            artifacts,
            inference_bars,
            req.model,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/train", response_model=TrainResponse)
async def train_models(
    req: TrainRequest,
    settings: Settings = Depends(get_app_settings),
    provider: MarketDataProvider = Depends(get_provider),
) -> TrainResponse:
    """Trigger walk-forward chronological training and return out-of-sample metrics."""
    symbol = req.ticker.strip().upper()
    if not symbol:
        raise HTTPException(status_code=422, detail="Ticker cannot be empty")

    training_bars = await _resolve_training_bars(
        symbol, req.candles, provider, min_bars=80
    )
    try:
        artifacts = await asyncio.to_thread(
            train_and_evaluate,
            symbol,
            req.horizonDays,
            training_bars,
            settings.artifact_path,
            req.forceRetrain,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    metrics_models = {
        name: ModelTrainMetrics(
            model=name,
            mae=float(vals["mae"]),
            rmse=float(vals["rmse"]),
            directionalAccuracy=float(vals["directionalAccuracy"]),
        )
        for name, vals in artifacts.metrics_by_model.items()
    }

    return TrainResponse(
        ticker=symbol,
        horizonDays=req.horizonDays,
        samplesTotal=artifacts.split_counts["total"],
        trainSamples=artifacts.split_counts["train"],
        valSamples=artifacts.split_counts["val"],
        testSamples=artifacts.split_counts["test"],
        artifactPaths=artifacts.artifact_paths,
        metrics=metrics_models,
    )
