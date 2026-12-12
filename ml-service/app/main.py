"""RedFox Machine Learning & Market Data FastAPI entrypoint."""

from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.routers import market, predict, risk

settings = get_settings()

logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)

app = FastAPI(
    title="RedFox ML & Market Data Service",
    version="1.0.0",
    description=(
        "Python 3.11 + FastAPI quantitative ML forecasting (Scikit-learn, XGBoost, "
        "PyTorch LSTM) and market analytics service."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(market.router)
app.include_router(predict.router)
app.include_router(risk.router)


@app.get("/health")
async def health() -> dict[str, object]:
    """Liveness and capability check endpoint."""
    cfg = get_settings()
    return {
        "status": "ok",
        "service": "redfox-ml",
        "provider": cfg.MARKET_DATA_PROVIDER,
        "models": ["ensemble", "xgboost", "sklearn", "pytorch"],
    }
