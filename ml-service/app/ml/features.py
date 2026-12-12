"""Strict chronological leak-free feature engineering and target construction."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

from app.schemas import OhlcvBar
from app.services.indicators import bars_to_dataframe, compute_indicators_dataframe

FEATURE_COLUMNS: list[str] = [
    "ret_1d",
    "ret_5d",
    "ret_10d",
    "ret_1d_lag1",
    "ret_1d_lag2",
    "rsi14",
    "macd_hist_pct",
    "price_to_sma20",
    "ema12_to_ema26",
    "bb_position",
    "atr_pct",
    "volume_ratio",
    "volatility_20d",
]

FEATURE_LABELS: dict[str, str] = {
    "ret_1d": "1D Return",
    "ret_5d": "5D Momentum",
    "ret_10d": "10D Momentum",
    "ret_1d_lag1": "1D Lagged Return (t-1)",
    "ret_1d_lag2": "1D Lagged Return (t-2)",
    "rsi14": "RSI(14)",
    "macd_hist_pct": "MACD Histogram",
    "price_to_sma20": "Price vs SMA(20)",
    "ema12_to_ema26": "EMA(12/26) Spread",
    "bb_position": "Bollinger Position",
    "atr_pct": "ATR(14) Volatility",
    "volume_ratio": "Volume Ratio (20D)",
    "volatility_20d": "20D Annualized Vol",
}


@dataclass
class ChronologicalSplit:
    """Strictly ordered train / validation / out-of-sample test partitions."""

    train: pd.DataFrame
    val: pd.DataFrame
    test: pd.DataFrame


def neutral_return_threshold(horizon_days: int) -> float:
    """Threshold separating NEUTRAL from BULLISH/BEARISH (matches 0.25% at 1d)."""
    return 0.0025 * float(np.sqrt(max(1, horizon_days)))


def classify_return_3class(ret: float, horizon_days: int) -> int:
    """Map forward return to 0=BEARISH, 1=NEUTRAL, 2=BULLISH."""
    thresh = neutral_return_threshold(horizon_days)
    if ret > thresh:
        return 2
    if ret < -thresh:
        return 0
    return 1


def build_feature_matrix(bars: list[OhlcvBar]) -> pd.DataFrame:
    """Compute strictly causal technical features for every bar (no future shift)."""
    raw_df = bars_to_dataframe(bars)
    if raw_df.empty:
        return pd.DataFrame(columns=["time", "timestamp", "close", *FEATURE_COLUMNS])

    ind_df = compute_indicators_dataframe(raw_df)
    close = ind_df["close"].replace(0.0, np.nan)

    feat = pd.DataFrame(index=ind_df.index)
    feat["time"] = ind_df["time"]
    feat["timestamp"] = ind_df["timestamp"]
    feat["close"] = ind_df["close"]

    # Causal returns & lagged returns
    feat["ret_1d"] = close.pct_change(1)
    feat["ret_5d"] = close.pct_change(5)
    feat["ret_10d"] = close.pct_change(10)
    feat["ret_1d_lag1"] = feat["ret_1d"].shift(1)
    feat["ret_1d_lag2"] = feat["ret_1d"].shift(2)

    # Momentum & trend ratios
    feat["rsi14"] = ind_df["rsi14"]
    feat["macd_hist_pct"] = (ind_df["macdHistogram"] / close).clip(-0.1, 0.1)
    feat["price_to_sma20"] = ((close / ind_df["sma20"].replace(0.0, np.nan)) - 1.0).clip(
        -0.5, 0.5
    )
    feat["ema12_to_ema26"] = (
        (ind_df["ema12"] / ind_df["ema26"].replace(0.0, np.nan)) - 1.0
    ).clip(-0.3, 0.3)

    # Bollinger band relative position
    bb_width = (ind_df["bbUpper"] - ind_df["bbLower"]).replace(0.0, np.nan)
    feat["bb_position"] = ((close - ind_df["bbLower"]) / bb_width).fillna(0.5).clip(-0.5, 1.5)

    # Volatility & volume
    feat["atr_pct"] = (ind_df["atr14"] / close).clip(0.0, 0.25)
    feat["volume_ratio"] = ind_df["volumeRatio"].clip(0.1, 10.0)
    feat["volatility_20d"] = ind_df["volatility20d"].clip(0.0, 2.5)

    return feat


def prepare_supervised_dataset(
    bars: list[OhlcvBar],
    horizon_days: int,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Return (labeled_df, full_feature_df) with zero lookahead leakage.

    - Features at row t depend strictly on bars <= t.
    - Target at row t is the forward return from t to t + horizon_days.
    - Rows without a full future horizon are excluded from labeled_df, while
      remaining available in full_feature_df for causal inference at the latest bar.
    """
    feat_df = build_feature_matrix(bars)
    valid_features = feat_df.dropna(subset=FEATURE_COLUMNS).reset_index(drop=True)
    if valid_features.empty:
        return valid_features, valid_features

    supervised = valid_features.copy()
    future_close = supervised["close"].shift(-horizon_days)
    supervised["target_return"] = (future_close / supervised["close"]) - 1.0
    supervised["future_close"] = future_close

    labeled = supervised.dropna(subset=["target_return", "future_close"]).reset_index(drop=True)
    if not labeled.empty:
        labeled["target_dir_3class"] = [
            classify_return_3class(float(r), horizon_days) for r in labeled["target_return"]
        ]
        labeled["target_dir_binary"] = (labeled["target_return"] > 0.0).astype(int)
    return labeled, valid_features


def chronological_split(
    labeled_df: pd.DataFrame,
    horizon_days: int,
    train_ratio: float = 0.70,
    val_ratio: float = 0.15,
) -> ChronologicalSplit:
    """Split labeled data strictly chronologically (70/15/15) with boundary purging."""
    n = len(labeled_df)
    if n < 15:
        raise ValueError(f"Insufficient labeled samples ({n}) for chronological split")

    train_end = max(5, int(n * train_ratio))
    val_end = max(train_end + 3, int(n * (train_ratio + val_ratio)))
    val_end = min(val_end, n - 2)

    # Purge overlapping target horizons at split boundaries when sample size permits
    purge = horizon_days if n >= (40 + 2 * horizon_days) else 0

    train_slice_end = max(5, train_end - purge)
    val_slice_start = train_end
    val_slice_end = max(val_slice_start + 3, val_end - purge)
    test_slice_start = val_end

    if val_slice_end >= test_slice_start:
        val_slice_end = test_slice_start

    train_df = labeled_df.iloc[:train_slice_end].reset_index(drop=True)
    val_df = labeled_df.iloc[val_slice_start:val_slice_end].reset_index(drop=True)
    test_df = labeled_df.iloc[test_slice_start:].reset_index(drop=True)

    # Safety fallback if purging made val or test empty on tight datasets
    if val_df.empty or test_df.empty:
        train_df = labeled_df.iloc[:train_end].reset_index(drop=True)
        val_df = labeled_df.iloc[train_end:val_end].reset_index(drop=True)
        test_df = labeled_df.iloc[val_end:].reset_index(drop=True)

    return ChronologicalSplit(train=train_df, val=val_df, test=test_df)


def build_rolling_sequences(
    X: np.ndarray,
    seq_len: int,
    y_reg: np.ndarray | None = None,
    y_cls: np.ndarray | None = None,
    context_X: np.ndarray | None = None,
) -> tuple[np.ndarray, np.ndarray | None, np.ndarray | None]:
    """Build causal rolling sequences [t - seq_len + 1 .. t] for LSTM models.

    When evaluating val/test splits, optional `context_X` (the tail of the prior
    chronological split) provides historical sequence context without leaking targets.
    """
    if len(X) == 0:
        empty_x = np.empty((0, seq_len, X.shape[1] if X.ndim == 2 else 0), dtype=np.float32)
        return empty_x, y_reg, y_cls

    if context_X is not None and len(context_X) > 0:
        tail = context_X[-(seq_len - 1) :] if seq_len > 1 else np.empty((0, X.shape[1]))
        combined = np.vstack([tail, X])
        start_offset = len(tail)
        seqs = [
            combined[start_offset + i - seq_len + 1 : start_offset + i + 1]
            for i in range(len(X))
        ]
        # Filter any leading positions where even tail wasn't long enough
        valid_mask = [len(s) == seq_len for s in seqs]
        X_seq = np.array(
            [s for s, ok in zip(seqs, valid_mask, strict=True) if ok],
            dtype=np.float32,
        )
        reg_out = y_reg[valid_mask] if y_reg is not None else None
        cls_out = y_cls[valid_mask] if y_cls is not None else None
        return X_seq, reg_out, cls_out

    if len(X) < seq_len:
        # Left-pad first sequence causally with earliest available row only if unavoidable
        pad_len = seq_len - len(X)
        padded = np.vstack([np.repeat(X[:1], pad_len, axis=0), X])
        X_seq = padded[np.newaxis, :, :].astype(np.float32)
        reg_out = y_reg[-1:] if y_reg is not None else None
        cls_out = y_cls[-1:] if y_cls is not None else None
        return X_seq, reg_out, cls_out

    seqs = [X[i - seq_len + 1 : i + 1] for i in range(seq_len - 1, len(X))]
    X_seq = np.array(seqs, dtype=np.float32)
    reg_out = y_reg[seq_len - 1 :] if y_reg is not None else None
    cls_out = y_cls[seq_len - 1 :] if y_cls is not None else None
    return X_seq, reg_out, cls_out
