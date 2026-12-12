"""Tests for portfolio risk analytics math."""

from __future__ import annotations

import numpy as np

from app.providers.base import generate_synthetic_ohlcv
from app.schemas import OhlcvBar
from app.services.risk import (
    analyze_portfolio_risk,
    compute_hhi_diversification,
    compute_historical_var,
    compute_max_drawdown,
)


def test_hhi_diversification_boundaries() -> None:
    hhi_single, score_single = compute_hhi_diversification(np.array([1.0]))
    assert hhi_single == 1.0
    assert score_single == 0.0

    hhi_equal4, score_equal4 = compute_hhi_diversification(np.array([0.25, 0.25, 0.25, 0.25]))
    assert hhi_equal4 == 0.25
    assert score_equal4 == 75.0


def test_drawdown_and_var() -> None:
    # +10%, -20%, +5% -> peak 1.10 drops to 0.88 -> DD = 0.22 / 1.10 = 0.20
    rets = np.array([0.10, -0.20, 0.05])
    assert np.isclose(compute_max_drawdown(rets), 0.20, atol=1e-6)

    sample = np.linspace(-0.05, 0.05, 100)
    var95 = compute_historical_var(sample, confidence=0.95)
    assert var95 > 0.03


def test_analyze_portfolio_risk(spy_bars: list[OhlcvBar]) -> None:
    nvda_bars = generate_synthetic_ohlcv("NVDA", period="1y")
    aapl_bars = generate_synthetic_ohlcv("AAPL", period="1y")
    tlt_bars = generate_synthetic_ohlcv("TLT", period="1y")

    res = analyze_portfolio_risk(
        position_bars={"NVDA": nvda_bars, "AAPL": aapl_bars, "TLT": tlt_bars},
        raw_weights={"NVDA": 0.4, "AAPL": 0.35, "TLT": 0.25},
        benchmark_bars=spy_bars,
        risk_free_rate=0.04,
    )

    assert res.tickers == ["NVDA", "AAPL", "TLT"]
    assert np.isclose(sum(res.weights.values()), 1.0, atol=1e-4)
    assert res.annualizedVolatility > 0.0
    assert res.maxDrawdown >= 0.0
    assert res.var95 >= 0.0
    assert 0.0 <= res.hhiScore <= 100.0
    assert 0.0 < res.hhiRaw <= 1.0
    assert len(res.positions) == 3

    for t1 in res.tickers:
        assert res.correlationMatrix[t1][t1] == 1.0
        for t2 in res.tickers:
            assert -1.0 <= res.correlationMatrix[t1][t2] <= 1.0
            assert np.isclose(
                res.correlationMatrix[t1][t2],
                res.correlationMatrix[t2][t1],
                atol=1e-4,
            )
