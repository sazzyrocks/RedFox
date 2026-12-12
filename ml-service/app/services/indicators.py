"""Pure pandas/numpy technical indicator calculations and trend regime analysis."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from app.schemas import (
    IndicatorPoint,
    LatestIndicators,
    OhlcvBar,
    TrendAnalysis,
    TrendRegime,
)


def _to_opt_float(val: Any, decimals: int = 4) -> float | None:
    if val is None or (isinstance(val, float) and (math.isnan(val) or math.isinf(val))):
        return None
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return round(f, decimals)


def bars_to_dataframe(bars: list[OhlcvBar]) -> pd.DataFrame:
    """Convert ordered OHLCV bars into a clean numeric pandas DataFrame."""
    if not bars:
        return pd.DataFrame(
            columns=["time", "timestamp", "open", "high", "low", "close", "volume"]
        )
    ordered = sorted(bars, key=lambda b: b.timestamp)
    df = pd.DataFrame([b.model_dump() for b in ordered])
    for col in ("open", "high", "low", "close", "volume"):
        df[col] = pd.to_numeric(df[col], errors="coerce").astype(float)
    return df.reset_index(drop=True)


def compute_indicators_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """Compute technical indicators on an OHLCV DataFrame using only causal operations."""
    if df.empty:
        return df.copy()

    out = df.copy()
    close = out["close"]
    high = out["high"]
    low = out["low"]
    volume = out["volume"]

    # Log returns and 20-day annualized rolling volatility
    prev_close = close.shift(1)
    ratio = (close / prev_close.replace(0.0, np.nan)).clip(lower=1e-9)
    out["log_return"] = np.log(ratio)
    out["simple_return"] = close.pct_change()
    out["volatility20d"] = out["log_return"].rolling(20, min_periods=20).std(ddof=1) * np.sqrt(
        252.0
    )

    # Moving averages
    out["sma20"] = close.rolling(20, min_periods=20).mean()
    out["sma50"] = close.rolling(50, min_periods=50).mean()
    out["sma200"] = close.rolling(200, min_periods=200).mean()
    out["ema12"] = close.ewm(span=12, min_periods=12, adjust=False).mean()
    out["ema26"] = close.ewm(span=26, min_periods=26, adjust=False).mean()

    # MACD (12, 26, 9)
    macd_line = out["ema12"] - out["ema26"]
    macd_signal = macd_line.ewm(span=9, min_periods=9, adjust=False).mean()
    out["macd"] = macd_line
    out["macdSignal"] = macd_signal
    out["macdHistogram"] = macd_line - macd_signal

    # RSI (14) via Wilder smoothing
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = gain.ewm(alpha=1.0 / 14.0, min_periods=14, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1.0 / 14.0, min_periods=14, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    rsi = 100.0 - (100.0 / (1.0 + rs))
    # Handle zero avg_loss edge cases cleanly
    rsi = np.where((avg_loss == 0.0) & (avg_gain > 0.0), 100.0, rsi)
    rsi = np.where((avg_loss == 0.0) & (avg_gain == 0.0), 50.0, rsi)
    out["rsi14"] = pd.Series(rsi, index=out.index).where(avg_gain.notna(), np.nan)

    # Bollinger Bands (20, 2)
    bb_mid = out["sma20"]
    bb_std = close.rolling(20, min_periods=20).std(ddof=0)
    out["bbMiddle"] = bb_mid
    out["bbUpper"] = bb_mid + 2.0 * bb_std
    out["bbLower"] = bb_mid - 2.0 * bb_std

    # ATR (14)
    tr1 = high - low
    tr2 = (high - prev_close).abs()
    tr3 = (low - prev_close).abs()
    true_range = pd.concat([tr1, tr2, tr3], axis=1).max(axis=1)
    out["atr14"] = true_range.ewm(alpha=1.0 / 14.0, min_periods=14, adjust=False).mean()

    # Volume ratio vs 20d rolling average
    vol_ma20 = volume.rolling(20, min_periods=5).mean().replace(0.0, np.nan)
    out["volumeRatio"] = (volume / vol_ma20).fillna(1.0)

    return out


def compute_trend_analysis(ind_df: pd.DataFrame) -> TrendAnalysis:
    """Derive market regime and [-100, +100] trend score from the latest bar."""
    if ind_df.empty:
        return TrendAnalysis(regime="NEUTRAL", score=0.0, signals=["Insufficient data"])

    last = ind_df.iloc[-1]
    close = float(last["close"])
    score = 0.0
    signals: list[str] = []

    rsi = _to_opt_float(last.get("rsi14"))
    if rsi is not None:
        if rsi >= 65:
            score += 18.0
            signals.append(f"RSI(14) bullish momentum ({rsi:.1f})")
        elif rsi >= 55:
            score += 10.0
            signals.append(f"RSI(14) positive bias ({rsi:.1f})")
        elif rsi <= 35:
            score -= 18.0
            signals.append(f"RSI(14) bearish pressure ({rsi:.1f})")
        elif rsi <= 45:
            score -= 10.0
            signals.append(f"RSI(14) weak momentum ({rsi:.1f})")

    macd_hist = _to_opt_float(last.get("macdHistogram"))
    if macd_hist is not None:
        if macd_hist > 0:
            score += 20.0
            signals.append("MACD histogram positive")
        elif macd_hist < 0:
            score -= 20.0
            signals.append("MACD histogram negative")

    sma20 = _to_opt_float(last.get("sma20"))
    sma50 = _to_opt_float(last.get("sma50"))
    sma200 = _to_opt_float(last.get("sma200"))

    if sma20 is not None:
        if close > sma20:
            score += 15.0
            signals.append("Price above SMA(20)")
        else:
            score -= 15.0
            signals.append("Price below SMA(20)")

    if sma50 is not None:
        if close > sma50:
            score += 20.0
            signals.append("Price above SMA(50)")
        else:
            score -= 20.0
            signals.append("Price below SMA(50)")

    if sma200 is not None:
        if close > sma200:
            score += 15.0
            signals.append("Price above SMA(200)")
        else:
            score -= 15.0
            signals.append("Price below SMA(200)")

    ema12 = _to_opt_float(last.get("ema12"))
    ema26 = _to_opt_float(last.get("ema26"))
    if ema12 is not None and ema26 is not None:
        if ema12 > ema26:
            score += 12.0
            signals.append("EMA(12) > EMA(26) bullish cross")
        elif ema12 < ema26:
            score -= 12.0
            signals.append("EMA(12) < EMA(26) bearish cross")

    score = max(-100.0, min(100.0, round(score, 2)))
    if score >= 50:
        regime: TrendRegime = "STRONG_BULLISH"
    elif score >= 15:
        regime = "BULLISH"
    elif score <= -50:
        regime = "STRONG_BEARISH"
    elif score <= -15:
        regime = "BEARISH"
    else:
        regime = "NEUTRAL"

    if not signals:
        signals.append("Neutral consolidation range")

    return TrendAnalysis(regime=regime, score=score, signals=signals)


def analyze_ohlcv_indicators(
    bars: list[OhlcvBar],
) -> tuple[pd.DataFrame, list[IndicatorPoint], LatestIndicators, TrendAnalysis]:
    """Compute full indicator series, latest snapshot, and trend regime."""
    raw_df = bars_to_dataframe(bars)
    ind_df = compute_indicators_dataframe(raw_df)

    points: list[IndicatorPoint] = []
    for _, row in ind_df.iterrows():
        points.append(
            IndicatorPoint(
                time=str(row["time"]),
                sma20=_to_opt_float(row.get("sma20"), 2),
                sma50=_to_opt_float(row.get("sma50"), 2),
                sma200=_to_opt_float(row.get("sma200"), 2),
                ema12=_to_opt_float(row.get("ema12"), 2),
                ema26=_to_opt_float(row.get("ema26"), 2),
                rsi14=_to_opt_float(row.get("rsi14"), 2),
                macd=_to_opt_float(row.get("macd"), 4),
                macdSignal=_to_opt_float(row.get("macdSignal"), 4),
                macdHistogram=_to_opt_float(row.get("macdHistogram"), 4),
                bbUpper=_to_opt_float(row.get("bbUpper"), 2),
                bbMiddle=_to_opt_float(row.get("bbMiddle"), 2),
                bbLower=_to_opt_float(row.get("bbLower"), 2),
                atr14=_to_opt_float(row.get("atr14"), 2),
                volumeRatio=_to_opt_float(row.get("volumeRatio"), 3),
                volatility20d=_to_opt_float(row.get("volatility20d"), 4),
            )
        )

    if points:
        last_pt = points[-1]
        latest = LatestIndicators(
            rsi14=last_pt.rsi14,
            macd=last_pt.macd,
            macdSignal=last_pt.macdSignal,
            macdHistogram=last_pt.macdHistogram,
            sma20=last_pt.sma20,
            sma50=last_pt.sma50,
            sma200=last_pt.sma200,
            ema12=last_pt.ema12,
            ema26=last_pt.ema26,
            bbUpper=last_pt.bbUpper,
            bbMiddle=last_pt.bbMiddle,
            bbLower=last_pt.bbLower,
            atr14=last_pt.atr14,
            volumeRatio=last_pt.volumeRatio,
            volatility20d=last_pt.volatility20d,
        )
    else:
        latest = LatestIndicators()

    trend = compute_trend_analysis(ind_df)
    return ind_df, points, latest, trend
