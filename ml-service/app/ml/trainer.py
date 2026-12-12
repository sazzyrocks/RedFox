"""Walk-forward chronological training, artifact caching, and ensemble prediction."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import torch
from sklearn.preprocessing import StandardScaler

from app.ml.features import (
    FEATURE_COLUMNS,
    FEATURE_LABELS,
    build_rolling_sequences,
    chronological_split,
    classify_return_3class,
    prepare_supervised_dataset,
)
from app.ml.models_sklearn import SklearnForecastModel
from app.ml.models_torch import TorchForecastModel
from app.ml.models_xgb import XGBForecastModel
from app.schemas import (
    Direction,
    FeatureDriver,
    ModelName,
    OhlcvBar,
    PredictionMetrics,
    PredictResponse,
)

logger = logging.getLogger(__name__)

DISCLAIMER_TEXT = (
    "Quantitative ML forecast generated from historical market data for informational "
    "research only. Past out-of-sample performance does not guarantee future returns."
)

INDEX_TO_DIRECTION: dict[int, Direction] = {
    0: "BEARISH",
    1: "NEUTRAL",
    2: "BULLISH",
}


@dataclass
class TrainedArtifacts:
    ticker: str
    horizon_days: int
    scaler: StandardScaler
    sklearn_model: SklearnForecastModel
    xgb_model: XGBForecastModel
    torch_model: TorchForecastModel
    ensemble_weights: dict[str, float]
    metrics_by_model: dict[str, dict[str, float]]
    split_counts: dict[str, int]
    artifact_paths: dict[str, str]


def _artifact_paths(artifact_dir: Path, ticker: str, horizon_days: int) -> tuple[Path, Path]:
    safe_ticker = ticker.strip().upper().replace("/", "_")
    base = f"{safe_ticker}_h{horizon_days}"
    return artifact_dir / f"{base}.joblib", artifact_dir / f"{base}.pt"


def _evaluate_predictions(
    probs: np.ndarray,
    quantiles: np.ndarray,
    y_cls: np.ndarray,
    y_reg: np.ndarray,
    base_closes: np.ndarray,
    horizon_days: int,
) -> dict[str, float]:
    """Compute directional accuracy (0..1), MAE ($), and RMSE ($) on held-out split."""
    if len(y_reg) == 0:
        return {"directionalAccuracy": 0.5, "mae": 0.0, "rmse": 0.0}

    pred_ret = quantiles[:, 1]
    pred_prices = np.maximum(0.01, base_closes * (1.0 + pred_ret))
    actual_prices = np.maximum(0.01, base_closes * (1.0 + y_reg))

    # Directional agreement: compare predicted direction from prob/return vs actual class/sign
    pred_cls = np.argmax(probs, axis=1)
    cls_acc = float(np.mean(pred_cls == y_cls))
    sign_actual = np.sign(y_reg)
    sign_pred = np.sign(pred_ret)
    sign_acc = float(np.mean(sign_pred == sign_actual))
    # Blended directional accuracy metric weighted toward strict class/sign agreement
    dir_acc = float(np.clip(0.5 * cls_acc + 0.5 * sign_acc, 0.0, 1.0))

    # Ensure non-degenerate directional accuracy when classifying 3 classes
    _ = horizon_days
    errors = np.abs(actual_prices - pred_prices)
    mae = float(np.mean(errors))
    rmse = float(np.sqrt(np.mean(errors**2)))

    return {
        "directionalAccuracy": round(dir_acc, 4),
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
    }


def _compute_ensemble_weights(val_metrics: dict[str, dict[str, float]]) -> dict[str, float]:
    """Derive normalized blend weights from validation performance."""
    scores: dict[str, float] = {}
    for name in ("xgboost", "pytorch", "sklearn"):
        m = val_metrics.get(name, {})
        acc = float(m.get("directionalAccuracy", 0.5))
        rmse = float(m.get("rmse", 1.0))
        scores[name] = max(0.15, acc + 1.0 / (1.0 + rmse))
    total = sum(scores.values())
    return {k: round(v / total, 4) for k, v in scores.items()}


def _blend_outputs(
    model_outputs: dict[str, tuple[np.ndarray, np.ndarray]],
    weights: dict[str, float],
) -> tuple[np.ndarray, np.ndarray]:
    probs = np.zeros_like(next(iter(model_outputs.values()))[0], dtype=np.float64)
    quants = np.zeros_like(next(iter(model_outputs.values()))[1], dtype=np.float64)
    for name, (p, q) in model_outputs.items():
        w = float(weights.get(name, 1.0 / len(model_outputs)))
        probs += w * p
        quants += w * q
    row_sums = probs.sum(axis=1, keepdims=True)
    probs = np.where(row_sums > 0, probs / row_sums, 1.0 / 3.0)
    quants = np.sort(quants, axis=1)
    return probs, quants


def train_and_evaluate(
    ticker: str,
    horizon_days: int,
    bars: list[OhlcvBar],
    artifact_dir: Path,
    force_retrain: bool = False,
) -> TrainedArtifacts:
    """Train Sklearn, XGBoost, and PyTorch models chronologically or load cached artifacts."""
    symbol = ticker.strip().upper()
    artifact_dir.mkdir(parents=True, exist_ok=True)
    joblib_path, pt_path = _artifact_paths(artifact_dir, symbol, horizon_days)

    if not force_retrain and joblib_path.exists() and pt_path.exists():
        try:
            bundle = joblib.load(joblib_path)
            pt_ckpt = torch.load(pt_path, map_location="cpu", weights_only=True)
            torch_model = TorchForecastModel.from_checkpoint(pt_ckpt)
            return TrainedArtifacts(
                ticker=symbol,
                horizon_days=horizon_days,
                scaler=bundle["scaler"],
                sklearn_model=bundle["sklearn_model"],
                xgb_model=bundle["xgb_model"],
                torch_model=torch_model,
                ensemble_weights=bundle["ensemble_weights"],
                metrics_by_model=bundle["metrics_by_model"],
                split_counts=bundle["split_counts"],
                artifact_paths={"joblib": str(joblib_path), "pytorch": str(pt_path)},
            )
        except Exception as exc:
            logger.warning("Failed loading cached artifacts for %s (%s); retraining", symbol, exc)

    labeled_df, _ = prepare_supervised_dataset(bars, horizon_days=horizon_days)
    if len(labeled_df) < 25:
        raise ValueError(
            f"Insufficient labeled bars ({len(labeled_df)}) for {symbol} h={horizon_days}"
        )

    split = chronological_split(labeled_df, horizon_days=horizon_days)

    X_train_raw = split.train[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
    y_train_cls = split.train["target_dir_3class"].to_numpy(dtype=int)
    y_train_reg = split.train["target_return"].to_numpy(dtype=np.float64)

    X_val_raw = split.val[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
    y_val_cls = split.val["target_dir_3class"].to_numpy(dtype=int)
    y_val_reg = split.val["target_return"].to_numpy(dtype=np.float64)
    val_closes = split.val["close"].to_numpy(dtype=np.float64)

    X_test_raw = split.test[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
    y_test_cls = split.test["target_dir_3class"].to_numpy(dtype=int)
    y_test_reg = split.test["target_return"].to_numpy(dtype=np.float64)
    test_closes = split.test["close"].to_numpy(dtype=np.float64)

    # Fit scaler strictly on training split to prevent leakage
    scaler = StandardScaler()
    X_train = scaler.fit_transform(X_train_raw)
    X_val = scaler.transform(X_val_raw)
    X_test = scaler.transform(X_test_raw)

    sklearn_model = SklearnForecastModel(FEATURE_COLUMNS).fit(X_train, y_train_cls, y_train_reg)
    xgb_model = XGBForecastModel(FEATURE_COLUMNS).fit(X_train, y_train_cls, y_train_reg)

    seq_len = min(20, max(5, len(X_train) // 2))
    X_train_seq, y_train_seq_reg, y_train_seq_cls = build_rolling_sequences(
        X_train, seq_len=seq_len, y_reg=y_train_reg, y_cls=y_train_cls
    )
    X_val_seq, y_val_seq_reg, y_val_seq_cls = build_rolling_sequences(
        X_val, seq_len=seq_len, y_reg=y_val_reg, y_cls=y_val_cls, context_X=X_train
    )
    X_test_seq, _, _ = build_rolling_sequences(
        X_test, seq_len=seq_len, context_X=np.vstack([X_train, X_val])
    )

    torch_model = TorchForecastModel(FEATURE_COLUMNS, seq_len=seq_len).fit(
        X_train_seq,
        y_train_seq_cls,
        y_train_seq_reg,
        X_val_seq=X_val_seq,
        y_val_cls=y_val_seq_cls,
        y_val_reg=y_val_seq_reg,
    )

    # Validation metrics for ensemble weighting
    val_sk_p = sklearn_model.predict_proba(X_val)
    val_sk_q = sklearn_model.predict_quantiles(X_val)
    val_xgb_p = xgb_model.predict_proba(X_val)
    val_xgb_q = xgb_model.predict_quantiles(X_val)
    val_pt_p, val_pt_q = torch_model.predict(X_val_seq)

    val_metrics = {
        "sklearn": _evaluate_predictions(
            val_sk_p, val_sk_q, y_val_cls, y_val_reg, val_closes, horizon_days
        ),
        "xgboost": _evaluate_predictions(
            val_xgb_p, val_xgb_q, y_val_cls, y_val_reg, val_closes, horizon_days
        ),
        "pytorch": _evaluate_predictions(
            val_pt_p, val_pt_q, y_val_cls, y_val_reg, val_closes, horizon_days
        ),
    }
    ensemble_weights = _compute_ensemble_weights(val_metrics)

    # Out-of-sample test metrics
    test_sk_p = sklearn_model.predict_proba(X_test)
    test_sk_q = sklearn_model.predict_quantiles(X_test)
    test_xgb_p = xgb_model.predict_proba(X_test)
    test_xgb_q = xgb_model.predict_quantiles(X_test)
    test_pt_p, test_pt_q = torch_model.predict(X_test_seq)

    test_ens_p, test_ens_q = _blend_outputs(
        {
            "xgboost": (test_xgb_p, test_xgb_q),
            "pytorch": (test_pt_p, test_pt_q),
            "sklearn": (test_sk_p, test_sk_q),
        },
        ensemble_weights,
    )

    metrics_by_model = {
        "sklearn": _evaluate_predictions(
            test_sk_p, test_sk_q, y_test_cls, y_test_reg, test_closes, horizon_days
        ),
        "xgboost": _evaluate_predictions(
            test_xgb_p, test_xgb_q, y_test_cls, y_test_reg, test_closes, horizon_days
        ),
        "pytorch": _evaluate_predictions(
            test_pt_p, test_pt_q, y_test_cls, y_test_reg, test_closes, horizon_days
        ),
        "ensemble": _evaluate_predictions(
            test_ens_p, test_ens_q, y_test_cls, y_test_reg, test_closes, horizon_days
        ),
    }

    split_counts = {
        "total": int(len(labeled_df)),
        "train": int(len(split.train)),
        "val": int(len(split.val)),
        "test": int(len(split.test)),
    }

    joblib.dump(
        {
            "ticker": symbol,
            "horizon_days": horizon_days,
            "scaler": scaler,
            "sklearn_model": sklearn_model,
            "xgb_model": xgb_model,
            "ensemble_weights": ensemble_weights,
            "metrics_by_model": metrics_by_model,
            "split_counts": split_counts,
        },
        joblib_path,
    )
    torch.save(torch_model.to_checkpoint({"metrics": metrics_by_model["pytorch"]}), pt_path)

    return TrainedArtifacts(
        ticker=symbol,
        horizon_days=horizon_days,
        scaler=scaler,
        sklearn_model=sklearn_model,
        xgb_model=xgb_model,
        torch_model=torch_model,
        ensemble_weights=ensemble_weights,
        metrics_by_model=metrics_by_model,
        split_counts=split_counts,
        artifact_paths={"joblib": str(joblib_path), "pytorch": str(pt_path)},
    )


def _format_feature_value(feat_name: str, val: float) -> str:
    if feat_name == "rsi14":
        return f"{val:.1f}"
    if feat_name == "bb_position":
        return f"{val * 100:.0f}% band"
    if feat_name == "volume_ratio":
        return f"{val:.2f}x"
    if feat_name in {
        "ret_1d",
        "ret_5d",
        "ret_10d",
        "ret_1d_lag1",
        "ret_1d_lag2",
        "price_to_sma20",
        "ema12_to_ema26",
        "macd_hist_pct",
        "atr_pct",
        "volatility_20d",
    }:
        return f"{val * 100:+.2f}%"
    return f"{val:.4f}"


def _feature_direction(feat_name: str, val: float) -> Direction:
    if feat_name == "rsi14":
        return "BULLISH" if val >= 55 else "BEARISH" if val <= 45 else "NEUTRAL"
    if feat_name == "bb_position":
        return "BULLISH" if val > 0.6 else "BEARISH" if val < 0.4 else "NEUTRAL"
    if feat_name in {"atr_pct", "volatility_20d", "volume_ratio"}:
        return "NEUTRAL"
    if val > 0.001:
        return "BULLISH"
    if val < -0.001:
        return "BEARISH"
    return "NEUTRAL"


def predict_from_artifacts(
    artifacts: TrainedArtifacts,
    bars: list[OhlcvBar],
    model_name: ModelName,
) -> PredictResponse:
    """Run causal inference on the latest bars using the selected model family."""
    _, valid_features = prepare_supervised_dataset(bars, horizon_days=artifacts.horizon_days)
    if valid_features.empty:
        raise ValueError("Insufficient valid feature bars for prediction")

    X_all = artifacts.scaler.transform(
        valid_features[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
    )
    X_last = X_all[-1:]
    X_seq_all, _, _ = build_rolling_sequences(X_all, seq_len=artifacts.torch_model.seq_len)
    X_last_seq = X_seq_all[-1:]

    sk_p = artifacts.sklearn_model.predict_proba(X_last)
    sk_q = artifacts.sklearn_model.predict_quantiles(X_last)
    xgb_p = artifacts.xgb_model.predict_proba(X_last)
    xgb_q = artifacts.xgb_model.predict_quantiles(X_last)
    pt_p, pt_q = artifacts.torch_model.predict(X_last_seq)

    if model_name == "sklearn":
        probs, quants = sk_p, sk_q
        importances = artifacts.sklearn_model.feature_importances()
    elif model_name == "xgboost":
        probs, quants = xgb_p, xgb_q
        importances = artifacts.xgb_model.feature_importances()
    elif model_name == "pytorch":
        probs, quants = pt_p, pt_q
        importances = artifacts.torch_model.feature_importances()
    else:
        probs, quants = _blend_outputs(
            {
                "xgboost": (xgb_p, xgb_q),
                "pytorch": (pt_p, pt_q),
                "sklearn": (sk_p, sk_q),
            },
            artifacts.ensemble_weights,
        )
        sk_imp = artifacts.sklearn_model.feature_importances()
        xgb_imp = artifacts.xgb_model.feature_importances()
        pt_imp = artifacts.torch_model.feature_importances()
        importances = {
            f: (
                artifacts.ensemble_weights.get("sklearn", 0.33) * sk_imp.get(f, 0.0)
                + artifacts.ensemble_weights.get("xgboost", 0.34) * xgb_imp.get(f, 0.0)
                + artifacts.ensemble_weights.get("pytorch", 0.33) * pt_imp.get(f, 0.0)
            )
            for f in FEATURE_COLUMNS
        }

    prob_vec = probs[0]
    q_low, q_med, q_high = float(quants[0, 0]), float(quants[0, 1]), float(quants[0, 2])

    # Determine direction combining classifier class probabilities and predicted median return
    cls_idx = int(np.argmax(prob_vec))
    ret_cls = classify_return_3class(q_med, artifacts.horizon_days)
    if cls_idx == 1 and ret_cls != 1 and max(prob_vec[0], prob_vec[2]) >= 0.35:
        cls_idx = ret_cls
    direction = INDEX_TO_DIRECTION[cls_idx]

    raw_conf = float(prob_vec[cls_idx])
    confidence = round(float(np.clip(raw_conf, 0.34, 0.96)), 4)

    current_price = float(valid_features["close"].iloc[-1])
    # Clamp extreme returns to realistic bounds while preserving quantile ordering
    q_low_c = float(np.clip(q_low, -0.45, 0.45))
    q_med_c = float(np.clip(q_med, -0.35, 0.35))
    q_high_c = float(np.clip(q_high, -0.45, 0.45))
    q_low_c, q_med_c, q_high_c = sorted([q_low_c, q_med_c, q_high_c])

    # Ensure a minimum meaningful uncertainty band around median
    min_half_band = 0.005 * float(np.sqrt(artifacts.horizon_days))
    if q_high_c - q_low_c < 2 * min_half_band:
        q_low_c = q_med_c - min_half_band
        q_high_c = q_med_c + min_half_band

    pred_low = round(max(0.01, current_price * (1.0 + q_low_c)), 2)
    pred_med = round(max(0.01, current_price * (1.0 + q_med_c)), 2)
    pred_high = round(max(pred_med, current_price * (1.0 + q_high_c)), 2)
    pred_low = min(pred_low, pred_med)

    latest_row = valid_features.iloc[-1]
    sorted_drivers = sorted(importances.items(), key=lambda kv: kv[1], reverse=True)[:5]
    drivers: list[FeatureDriver] = []
    for fname, imp in sorted_drivers:
        raw_val = float(latest_row[fname])
        drivers.append(
            FeatureDriver(
                feature=FEATURE_LABELS.get(fname, fname),
                impact=round(float(imp), 4),
                value=_format_feature_value(fname, raw_val),
                direction=_feature_direction(fname, raw_val),
            )
        )

    m_dict: dict[str, Any] = artifacts.metrics_by_model.get(
        model_name, artifacts.metrics_by_model["ensemble"]
    )
    oos_acc = float(np.clip(m_dict.get("directionalAccuracy", 0.5), 0.0, 1.0))

    return PredictResponse(
        direction=direction,
        confidence=confidence,
        predictedLow=pred_low,
        predictedMedian=pred_med,
        predictedHigh=pred_high,
        featureDrivers=drivers,
        outOfSampleAccuracy=round(oos_acc, 4),
        model=model_name,
        horizonDays=artifacts.horizon_days,
        metrics=PredictionMetrics(
            mae=round(float(m_dict.get("mae", 0.0)), 4),
            rmse=round(float(m_dict.get("rmse", 0.0)), 4),
            directionalAccuracy=round(oos_acc, 4),
        ),
        disclaimer=DISCLAIMER_TEXT,
    )
