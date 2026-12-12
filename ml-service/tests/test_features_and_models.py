"""Tests for leak-free chronological features, Sklearn, XGBoost, PyTorch LSTM, and trainer."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from app.ml.features import (
    FEATURE_COLUMNS,
    build_rolling_sequences,
    chronological_split,
    prepare_supervised_dataset,
)
from app.ml.models_sklearn import SklearnForecastModel
from app.ml.models_torch import TorchForecastModel
from app.ml.models_xgb import XGBForecastModel
from app.ml.trainer import predict_from_artifacts, train_and_evaluate
from app.schemas import OhlcvBar


@pytest.mark.parametrize("horizon", [1, 5, 20])
def test_chronological_split_and_no_lookahead_leakage(
    sample_bars: list[OhlcvBar],
    horizon: int,
) -> None:
    labeled, full_feat = prepare_supervised_dataset(sample_bars, horizon_days=horizon)
    assert len(labeled) == len(full_feat) - horizon
    assert not labeled[FEATURE_COLUMNS].isna().any().any()

    split = chronological_split(labeled, horizon_days=horizon)
    assert len(split.train) > len(split.val) > 0
    assert len(split.test) > 0
    assert split.train["timestamp"].max() < split.val["timestamp"].min()
    assert split.val["timestamp"].max() < split.test["timestamp"].min()

    # Verify causal feature invariance: mutating the last 10 bars must not alter earlier features
    mutated = [b.model_copy() for b in sample_bars]
    for i in range(len(mutated) - 10, len(mutated)):
        mutated[i].close *= 2.5
        mutated[i].high *= 2.6
        mutated[i].low *= 2.4
    _, full_mut = prepare_supervised_dataset(mutated, horizon_days=horizon)
    earlier = len(full_feat) - 15
    assert np.allclose(
        full_feat[FEATURE_COLUMNS].iloc[:earlier].to_numpy(),
        full_mut[FEATURE_COLUMNS].iloc[:earlier].to_numpy(),
    )


def test_sklearn_and_xgb_models(sample_bars: list[OhlcvBar]) -> None:
    labeled, _ = prepare_supervised_dataset(sample_bars, horizon_days=5)
    split = chronological_split(labeled, horizon_days=5)

    X_train = split.train[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
    y_cls = split.train["target_dir_3class"].to_numpy(dtype=int)
    y_reg = split.train["target_return"].to_numpy(dtype=np.float64)
    X_test = split.test[FEATURE_COLUMNS].to_numpy(dtype=np.float64)

    for cls in (SklearnForecastModel, XGBForecastModel):
        model = cls(FEATURE_COLUMNS).fit(X_train, y_cls, y_reg)
        probs = model.predict_proba(X_test)
        quants = model.predict_quantiles(X_test)
        imp = model.feature_importances()

        assert probs.shape == (len(X_test), 3)
        assert np.allclose(probs.sum(axis=1), 1.0, atol=1e-5)
        assert quants.shape == (len(X_test), 3)
        assert np.all(quants[:, 0] <= quants[:, 1])
        assert np.all(quants[:, 1] <= quants[:, 2])
        assert np.isclose(sum(imp.values()), 1.0, atol=1e-4)

    # Edge case: missing class (binary subset {0, 2}) does not crash XGBoost/Sklearn
    mask_2cls = np.isin(y_cls, [0, 2])
    if mask_2cls.sum() >= 10:
        xgb_2 = XGBForecastModel(FEATURE_COLUMNS).fit(
            X_train[mask_2cls], y_cls[mask_2cls], y_reg[mask_2cls]
        )
        p2 = xgb_2.predict_proba(X_test)
        assert p2.shape == (len(X_test), 3)
        assert np.allclose(p2[:, 1], 0.0)


def test_torch_lstm_sequence_model_and_checkpoint(sample_bars: list[OhlcvBar]) -> None:
    labeled, _ = prepare_supervised_dataset(sample_bars, horizon_days=5)
    split = chronological_split(labeled, horizon_days=5)

    X_tr = split.train[FEATURE_COLUMNS].to_numpy(dtype=np.float32)
    y_tr_c = split.train["target_dir_3class"].to_numpy(dtype=int)
    y_tr_r = split.train["target_return"].to_numpy(dtype=np.float32)
    X_va = split.val[FEATURE_COLUMNS].to_numpy(dtype=np.float32)
    y_va_c = split.val["target_dir_3class"].to_numpy(dtype=int)
    y_va_r = split.val["target_return"].to_numpy(dtype=np.float32)

    X_tr_seq, y_tr_seq_r, y_tr_seq_c = build_rolling_sequences(
        X_tr, seq_len=20, y_reg=y_tr_r, y_cls=y_tr_c
    )
    X_va_seq, y_va_seq_r, y_va_seq_c = build_rolling_sequences(
        X_va, seq_len=20, y_reg=y_va_r, y_cls=y_va_c, context_X=X_tr
    )
    assert X_tr_seq.shape[1:] == (20, len(FEATURE_COLUMNS))

    model = TorchForecastModel(FEATURE_COLUMNS, seq_len=20).fit(
        X_tr_seq,
        y_tr_seq_c,
        y_tr_seq_r,
        X_val_seq=X_va_seq,
        y_val_cls=y_va_seq_c,
        y_val_reg=y_va_seq_r,
        epochs=6,
    )
    probs, quants = model.predict(X_va_seq)
    assert probs.shape == (len(X_va_seq), 3)
    assert np.allclose(probs.sum(axis=1), 1.0, atol=1e-5)
    assert np.all(quants[:, 0] <= quants[:, 1])
    assert np.all(quants[:, 1] <= quants[:, 2])

    ckpt = model.to_checkpoint()
    reloaded = TorchForecastModel.from_checkpoint(ckpt)
    probs2, quants2 = reloaded.predict(X_va_seq)
    assert np.allclose(probs, probs2, atol=1e-6)
    assert np.allclose(quants, quants2, atol=1e-6)


def test_trainer_artifact_caching_and_all_models(
    sample_bars: list[OhlcvBar],
    tmp_path: Path,
) -> None:
    artifact_dir = tmp_path / "artifacts"
    artifacts = train_and_evaluate(
        "NVDA",
        horizon_days=5,
        bars=sample_bars,
        artifact_dir=artifact_dir,
        force_retrain=True,
    )

    joblib_file = artifact_dir / "NVDA_h5.joblib"
    pt_file = artifact_dir / "NVDA_h5.pt"
    assert joblib_file.exists()
    assert pt_file.exists()
    mtime_before = (joblib_file.stat().st_mtime_ns, pt_file.stat().st_mtime_ns)

    # Load from disk cache when force_retrain=False
    cached = train_and_evaluate(
        "NVDA",
        horizon_days=5,
        bars=sample_bars,
        artifact_dir=artifact_dir,
        force_retrain=False,
    )
    mtime_after = (joblib_file.stat().st_mtime_ns, pt_file.stat().st_mtime_ns)
    assert mtime_before == mtime_after
    assert cached.metrics_by_model == artifacts.metrics_by_model

    for model_name in ("ensemble", "xgboost", "sklearn", "pytorch"):
        pred = predict_from_artifacts(cached, sample_bars, model_name=model_name)
        assert pred.direction in {"BULLISH", "BEARISH", "NEUTRAL"}
        assert 0.0 <= pred.confidence <= 1.0
        assert 0.0 <= pred.outOfSampleAccuracy <= 1.0
        assert pred.predictedLow <= pred.predictedMedian <= pred.predictedHigh
        assert pred.model == model_name
        assert pred.horizonDays == 5
        assert len(pred.featureDrivers) == 5
        assert pred.metrics.mae >= 0.0
        assert pred.metrics.rmse >= 0.0
        assert pred.disclaimer
