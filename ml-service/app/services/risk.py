"""Portfolio risk analytics calculations."""

from __future__ import annotations

import numpy as np
import pandas as pd

from app.schemas import OhlcvBar, PositionRiskSummary, RiskAnalyzeResponse

TRADING_DAYS_PER_YEAR = 252


def compute_simple_returns(closes: np.ndarray) -> np.ndarray:
    """Compute daily simple returns from a close-price array."""
    if len(closes) < 2:
        return np.array([], dtype=np.float64)
    prev = closes[:-1]
    curr = closes[1:]
    valid = prev > 0
    rets = np.zeros_like(curr, dtype=np.float64)
    rets[valid] = (curr[valid] - prev[valid]) / prev[valid]
    return rets


def compute_annualized_return(daily_returns: np.ndarray) -> float:
    if len(daily_returns) == 0:
        return 0.0
    return float(np.mean(daily_returns) * TRADING_DAYS_PER_YEAR)


def compute_annualized_volatility(daily_returns: np.ndarray) -> float:
    if len(daily_returns) < 2:
        return 0.0
    return float(np.std(daily_returns, ddof=1) * np.sqrt(TRADING_DAYS_PER_YEAR))


def compute_sharpe_ratio(daily_returns: np.ndarray, risk_free_rate: float = 0.04) -> float:
    if len(daily_returns) < 2:
        return 0.0
    ann_ret = compute_annualized_return(daily_returns)
    ann_vol = compute_annualized_volatility(daily_returns)
    if ann_vol <= 1e-9:
        return 0.0
    return float((ann_ret - risk_free_rate) / ann_vol)


def compute_sortino_ratio(daily_returns: np.ndarray, risk_free_rate: float = 0.04) -> float:
    if len(daily_returns) < 2:
        return 0.0
    daily_rf = risk_free_rate / TRADING_DAYS_PER_YEAR
    ann_ret = compute_annualized_return(daily_returns)
    downside = np.minimum(0.0, daily_returns - daily_rf)
    downside_dev = float(np.sqrt(np.mean(downside**2)) * np.sqrt(TRADING_DAYS_PER_YEAR))
    if downside_dev <= 1e-9:
        return 10.0 if ann_ret > risk_free_rate else 0.0
    return float((ann_ret - risk_free_rate) / downside_dev)


def compute_max_drawdown(daily_returns: np.ndarray) -> float:
    """Return positive magnitude of maximum drawdown fraction (e.g. 0.15 for -15%)."""
    if len(daily_returns) == 0:
        return 0.0
    equity = np.cumprod(1.0 + daily_returns)
    equity = np.insert(equity, 0, 1.0)
    peaks = np.maximum.accumulate(equity)
    drawdowns = np.where(peaks > 0, (peaks - equity) / peaks, 0.0)
    return float(np.max(drawdowns))


def compute_historical_var(daily_returns: np.ndarray, confidence: float = 0.95) -> float:
    """Return positive magnitude of daily Historical VaR fraction at given confidence."""
    if len(daily_returns) == 0:
        return 0.0
    alpha = max(0.0, min(1.0, 1.0 - confidence))
    q = float(np.quantile(daily_returns, alpha))
    return float(max(0.0, -q))


def compute_beta(asset_returns: np.ndarray, benchmark_returns: np.ndarray) -> float:
    n = min(len(asset_returns), len(benchmark_returns))
    if n < 2:
        return 1.0
    a = asset_returns[-n:]
    b = benchmark_returns[-n:]
    b_var = float(np.var(b, ddof=1))
    if b_var <= 1e-12:
        return 1.0
    cov = float(np.cov(a, b, ddof=1)[0, 1])
    return cov / b_var


def compute_hhi_diversification(weights: np.ndarray) -> tuple[float, float]:
    """Return (hhi_raw in [0,1], diversification_score in [0,100])."""
    positive = weights[weights > 0]
    if len(positive) == 0:
        return 0.0, 0.0
    norm = positive / np.sum(positive)
    hhi = float(np.sum(norm**2))
    score = float(max(0.0, min(100.0, (1.0 - hhi) * 100.0)))
    return round(hhi, 4), round(score, 2)


def analyze_portfolio_risk(
    position_bars: dict[str, list[OhlcvBar]],
    raw_weights: dict[str, float],
    benchmark_bars: list[OhlcvBar],
    risk_free_rate: float = 0.04,
) -> RiskAnalyzeResponse:
    """Compute comprehensive portfolio risk metrics and NxN correlation matrix."""
    tickers = list(position_bars.keys())
    if not tickers:
        raise ValueError("At least one portfolio position is required")

    weight_arr = np.array([max(0.0, float(raw_weights.get(t, 0.0))) for t in tickers], dtype=float)
    total_w = float(np.sum(weight_arr))
    if total_w <= 0.0:
        weight_arr = np.ones(len(tickers), dtype=float) / len(tickers)
    else:
        weight_arr = weight_arr / total_w

    norm_weights = {t: round(float(w), 6) for t, w in zip(tickers, weight_arr, strict=True)}

    # Align daily returns by date across all positions and benchmark
    series_map: dict[str, pd.Series] = {}
    for t in tickers:
        bars = sorted(position_bars[t], key=lambda b: b.timestamp)
        closes = pd.Series(
            [b.close for b in bars],
            index=[b.time for b in bars],
            dtype=np.float64,
        )
        closes = closes[~closes.index.duplicated(keep="last")]
        series_map[t] = closes.pct_change().dropna()

    returns_df = pd.DataFrame(series_map).dropna(how="any")
    if returns_df.empty:
        # Fallback if dates don't intersect: align by positional tail
        min_len = min(len(s) for s in series_map.values())
        if min_len < 2:
            raise ValueError("Insufficient overlapping return observations for risk analysis")
        returns_df = pd.DataFrame({t: series_map[t].iloc[-min_len:].to_numpy() for t in tickers})

    bench_sorted = sorted(benchmark_bars, key=lambda b: b.timestamp)
    bench_closes = pd.Series(
        [b.close for b in bench_sorted],
        index=[b.time for b in bench_sorted],
        dtype=np.float64,
    )
    bench_closes = bench_closes[~bench_closes.index.duplicated(keep="last")]
    bench_rets_series = bench_closes.pct_change().dropna()

    if isinstance(returns_df.index, pd.Index) and returns_df.index.dtype == object:
        common_idx = returns_df.index.intersection(bench_rets_series.index)
        if len(common_idx) >= 5:
            bench_aligned = bench_rets_series.loc[common_idx].to_numpy()
            port_for_beta = (returns_df.loc[common_idx].to_numpy() @ weight_arr)
        else:
            bench_aligned = bench_rets_series.to_numpy()
            port_for_beta = returns_df.to_numpy() @ weight_arr
    else:
        bench_aligned = bench_rets_series.to_numpy()
        port_for_beta = returns_df.to_numpy() @ weight_arr

    portfolio_returns = returns_df.to_numpy() @ weight_arr

    ann_return = compute_annualized_return(portfolio_returns) * 100.0
    ann_vol = compute_annualized_volatility(portfolio_returns) * 100.0
    sharpe = compute_sharpe_ratio(portfolio_returns, risk_free_rate=risk_free_rate)
    sortino = compute_sortino_ratio(portfolio_returns, risk_free_rate=risk_free_rate)
    max_dd = compute_max_drawdown(portfolio_returns) * 100.0
    var95 = compute_historical_var(portfolio_returns, confidence=0.95) * 100.0
    beta_vs_spy = compute_beta(port_for_beta, bench_aligned)
    hhi_raw, hhi_score = compute_hhi_diversification(weight_arr)

    corr_df = returns_df.corr().fillna(0.0)
    corr_matrix: dict[str, dict[str, float]] = {}
    for row_t in tickers:
        corr_matrix[row_t] = {}
        for col_t in tickers:
            val = 1.0 if row_t == col_t else float(corr_df.loc[row_t, col_t])
            corr_matrix[row_t][col_t] = round(val, 4)

    pos_summaries: list[PositionRiskSummary] = []
    for i, t in enumerate(tickers):
        asset_rets = returns_df[t].to_numpy()
        pos_summaries.append(
            PositionRiskSummary(
                ticker=t,
                weight=round(float(weight_arr[i]), 6),
                annualizedReturn=round(compute_annualized_return(asset_rets) * 100.0, 2),
                annualizedVolatility=round(compute_annualized_volatility(asset_rets) * 100.0, 2),
                sharpeRatio=round(compute_sharpe_ratio(asset_rets, risk_free_rate), 3),
                maxDrawdown=round(compute_max_drawdown(asset_rets) * 100.0, 2),
                beta=round(compute_beta(asset_rets, bench_aligned), 3),
            )
        )

    return RiskAnalyzeResponse(
        annualizedReturn=round(ann_return, 2),
        annualizedVolatility=round(ann_vol, 2),
        sharpeRatio=round(sharpe, 3),
        sortinoRatio=round(sortino, 3),
        maxDrawdown=round(max_dd, 2),
        var95=round(var95, 2),
        betaVsSpy=round(beta_vs_spy, 3),
        hhiScore=hhi_score,
        hhiRaw=hhi_raw,
        tickers=tickers,
        weights=norm_weights,
        correlationMatrix=corr_matrix,
        positions=pos_summaries,
    )
