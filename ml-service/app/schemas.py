"""Shared Pydantic schemas for market data, ML predictions, and portfolio risk."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Direction = Literal["BULLISH", "BEARISH", "NEUTRAL"]
ModelName = Literal["ensemble", "xgboost", "sklearn", "pytorch"]
HorizonDays = Literal[1, 5, 20]
TrendRegime = Literal[
    "STRONG_BULLISH",
    "BULLISH",
    "NEUTRAL",
    "BEARISH",
    "STRONG_BEARISH",
]


class OhlcvBar(BaseModel):
    time: str
    timestamp: int
    open: float
    high: float
    low: float
    close: float
    volume: float = Field(ge=0)


class QuoteSnapshot(BaseModel):
    ticker: str
    name: str
    sector: str
    price: float
    previousClose: float
    change: float
    changePercent: float
    open: float
    high: float
    low: float
    volume: float
    source: str
    updatedAt: str


class TickerSearchResult(BaseModel):
    ticker: str
    name: str
    sector: str
    exchange: str


class IndicatorPoint(BaseModel):
    time: str
    sma20: float | None = None
    sma50: float | None = None
    sma200: float | None = None
    ema12: float | None = None
    ema26: float | None = None
    rsi14: float | None = None
    macd: float | None = None
    macdSignal: float | None = None
    macdHistogram: float | None = None
    bbUpper: float | None = None
    bbMiddle: float | None = None
    bbLower: float | None = None
    atr14: float | None = None
    volumeRatio: float | None = None
    volatility20d: float | None = None


class LatestIndicators(BaseModel):
    rsi14: float | None = None
    macd: float | None = None
    macdSignal: float | None = None
    macdHistogram: float | None = None
    sma20: float | None = None
    sma50: float | None = None
    sma200: float | None = None
    ema12: float | None = None
    ema26: float | None = None
    bbUpper: float | None = None
    bbMiddle: float | None = None
    bbLower: float | None = None
    atr14: float | None = None
    volumeRatio: float | None = None
    volatility20d: float | None = None


class TrendAnalysis(BaseModel):
    regime: TrendRegime
    score: float
    signals: list[str]


class MarketAnalysisResponse(BaseModel):
    ticker: str
    name: str
    sector: str
    period: str
    source: str
    quote: QuoteSnapshot
    candles: list[OhlcvBar]
    indicators: list[IndicatorPoint]
    latestIndicators: LatestIndicators
    trend: TrendAnalysis


class FeatureDriver(BaseModel):
    feature: str
    impact: float
    value: str
    direction: Direction


class PredictionMetrics(BaseModel):
    mae: float
    rmse: float
    directionalAccuracy: float


class PredictRequest(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=16)
    horizonDays: HorizonDays = 5
    model: ModelName = "ensemble"
    candles: list[OhlcvBar] | None = None
    indicators: dict[str, float | None] | None = None
    forceRetrain: bool = False


class PredictResponse(BaseModel):
    direction: Direction
    confidence: float = Field(ge=0.0, le=1.0)
    predictedLow: float
    predictedMedian: float
    predictedHigh: float
    featureDrivers: list[FeatureDriver]
    outOfSampleAccuracy: float = Field(ge=0.0, le=1.0)
    model: str
    horizonDays: int
    metrics: PredictionMetrics
    disclaimer: str


class TrainRequest(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=16)
    horizonDays: HorizonDays = 5
    candles: list[OhlcvBar] | None = None
    forceRetrain: bool = True


class ModelTrainMetrics(BaseModel):
    model: str
    mae: float
    rmse: float
    directionalAccuracy: float


class TrainResponse(BaseModel):
    ticker: str
    horizonDays: int
    samplesTotal: int
    trainSamples: int
    valSamples: int
    testSamples: int
    artifactPaths: dict[str, str]
    metrics: dict[str, ModelTrainMetrics]


class PortfolioPositionInput(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=16)
    weight: float | None = Field(default=None, ge=0.0)
    shares: float | None = Field(default=None, gt=0.0)
    marketValue: float | None = Field(default=None, gt=0.0)
    candles: list[OhlcvBar] | None = None


class RiskAnalyzeRequest(BaseModel):
    positions: list[PortfolioPositionInput] = Field(..., min_length=1)
    benchmarkTicker: str = "SPY"
    benchmarkCandles: list[OhlcvBar] | None = None
    riskFreeRate: float = Field(default=0.04, ge=0.0, le=0.25)
    period: str = "1y"


class PositionRiskSummary(BaseModel):
    ticker: str
    weight: float
    annualizedReturn: float
    annualizedVolatility: float
    sharpeRatio: float
    maxDrawdown: float
    beta: float


class RiskAnalyzeResponse(BaseModel):
    annualizedReturn: float
    annualizedVolatility: float
    sharpeRatio: float
    sortinoRatio: float
    maxDrawdown: float
    var95: float
    betaVsSpy: float
    hhiScore: float
    hhiRaw: float
    tickers: list[str]
    weights: dict[str, float]
    correlationMatrix: dict[str, dict[str, float]]
    positions: list[PositionRiskSummary]
