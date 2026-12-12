"""Tests for pure pandas/numpy technical indicators and causality."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import numpy as np

from app.schemas import OhlcvBar
from app.services.indicators import (
    analyze_ohlcv_indicators,
    bars_to_dataframe,
    compute_indicators_dataframe,
)


def _make_trending_bars(n: int = 80, step: float = 1.0) -> list[OhlcvBar]:
    start = datetime(2026, 1, 1, 16, 0, tzinfo=UTC)
    bars: list[OhlcvBar] = []
    price = 100.0
    for i in range(n):
        dt = start + timedelta(days=i)
        price = max(5.0, price + step)
        bars.append(
            OhlcvBar(
                time=dt.strftime("%Y-%m-%d"),
                timestamp=int(dt.timestamp()),
                open=round(price - 0.3, 2),
                high=round(price + 1.0, 2),
                low=round(price - 1.0, 2),
                close=round(price, 2),
                volume=1_000_000.0 + i * 1000.0,
            )
        )
    return bars


def test_indicators_bounds_and_identities(sample_bars: list[OhlcvBar]) -> None:
    ind_df, points, latest, trend = analyze_ohlcv_indicators(sample_bars)
    assert len(points) == len(sample_bars)
    assert latest.rsi14 is not None and 0.0 <= latest.rsi14 <= 100.0
    assert latest.atr14 is not None and latest.atr14 > 0.0
    assert latest.volatility20d is not None and latest.volatility20d >= 0.0
    assert latest.volumeRatio is not None and latest.volumeRatio > 0.0
    assert latest.bbLower is not None and latest.bbMiddle is not None and latest.bbUpper is not None
    assert latest.bbLower <= latest.bbMiddle <= latest.bbUpper
    assert latest.bbMiddle == latest.sma20

    if (
        latest.macd is not None
        and latest.macdSignal is not None
        and latest.macdHistogram is not None
    ):
        assert np.isclose(latest.macd - latest.macdSignal, latest.macdHistogram, atol=1e-3)

    assert -100.0 <= trend.score <= 100.0
    assert trend.regime in {
        "STRONG_BULLISH",
        "BULLISH",
        "NEUTRAL",
        "BEARISH",
        "STRONG_BEARISH",
    }
    assert len(trend.signals) >= 1
    assert "log_return" in ind_df.columns


def test_rsi_and_trend_on_monotonic_uptrend_and_downtrend() -> None:
    up_bars = _make_trending_bars(n=70, step=1.5)
    _, _, up_latest, up_trend = analyze_ohlcv_indicators(up_bars)
    assert up_latest.rsi14 is not None and up_latest.rsi14 > 80.0
    assert up_trend.score > 40.0
    assert up_trend.regime in {"BULLISH", "STRONG_BULLISH"}

    down_bars = _make_trending_bars(n=70, step=-0.8)
    _, _, down_latest, down_trend = analyze_ohlcv_indicators(down_bars)
    assert down_latest.rsi14 is not None and down_latest.rsi14 < 25.0
    assert down_trend.score < -40.0
    assert down_trend.regime in {"BEARISH", "STRONG_BEARISH"}


def test_indicators_are_strictly_causal(sample_bars: list[OhlcvBar]) -> None:
    """Changing future bars after index k must not alter indicators at index <= k."""
    cutoff = 150
    df_orig = compute_indicators_dataframe(bars_to_dataframe(sample_bars))

    mutated = [b.model_copy() for b in sample_bars]
    for i in range(cutoff + 1, len(mutated)):
        mutated[i].close *= 1.8
        mutated[i].high *= 1.9
        mutated[i].low *= 1.7
        mutated[i].volume *= 5.0

    df_mut = compute_indicators_dataframe(bars_to_dataframe(mutated))
    cols = ["rsi14", "macd", "macdHistogram", "sma20", "sma50", "ema12", "atr14", "volatility20d"]
    for col in cols:
        s1 = df_orig[col].iloc[: cutoff + 1].to_numpy(dtype=float)
        s2 = df_mut[col].iloc[: cutoff + 1].to_numpy(dtype=float)
        assert np.allclose(s1, s2, equal_nan=True), f"Non-causal leak detected in {col}"
