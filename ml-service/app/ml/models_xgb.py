"""XGBoost classifier and quantile regressors with feature importance extraction."""

from __future__ import annotations

import numpy as np
from xgboost import XGBClassifier, XGBRegressor


class XGBForecastModel:
    """XGBoost ensemble predicting 3-class direction probs and return quantiles."""

    QUANTILES = (0.1, 0.5, 0.9)

    def __init__(self, feature_names: list[str], random_state: int = 42) -> None:
        self.feature_names = list(feature_names)
        self.random_state = random_state
        self.classifier = XGBClassifier(
            n_estimators=120,
            max_depth=4,
            learning_rate=0.05,
            subsample=0.85,
            colsample_bytree=0.85,
            eval_metric="mlogloss",
            random_state=random_state,
            n_jobs=1,
        )
        self.regressors: dict[float, XGBRegressor] = {
            q: XGBRegressor(
                objective="reg:quantileerror",
                quantile_alpha=q,
                n_estimators=120,
                max_depth=4,
                learning_rate=0.05,
                subsample=0.85,
                colsample_bytree=0.85,
                random_state=random_state,
                n_jobs=1,
            )
            for q in self.QUANTILES
        }
        self._single_class: int | None = None
        self._present_classes: np.ndarray = np.array([0, 1, 2], dtype=int)

    def fit(self, X_train: np.ndarray, y_cls: np.ndarray, y_reg: np.ndarray) -> XGBForecastModel:
        unique = np.unique(y_cls)
        if len(unique) == 1:
            self._single_class = int(unique[0])
        else:
            self._single_class = None
            self._present_classes = np.array(sorted(unique), dtype=int)
            # Remap to contiguous 0..K-1 required by XGBClassifier
            remap = {int(c): idx for idx, c in enumerate(self._present_classes)}
            y_mapped = np.array([remap[int(v)] for v in y_cls], dtype=int)
            if len(self._present_classes) == 2:
                self.classifier.set_params(eval_metric="logloss")
            else:
                self.classifier.set_params(eval_metric="mlogloss")
            self.classifier.fit(X_train, y_mapped)

        for q in self.QUANTILES:
            self.regressors[q].fit(X_train, y_reg)
        return self

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        """Return (N, 3) class probabilities for [BEARISH, NEUTRAL, BULLISH]."""
        n = len(X)
        probs = np.zeros((n, 3), dtype=np.float64)
        if self._single_class is not None:
            probs[:, self._single_class] = 1.0
            return probs

        raw = self.classifier.predict_proba(X)
        for col_idx, orig_cls in enumerate(self._present_classes):
            if 0 <= orig_cls <= 2 and col_idx < raw.shape[1]:
                probs[:, int(orig_cls)] = raw[:, col_idx]
        row_sums = probs.sum(axis=1, keepdims=True)
        probs = np.where(row_sums > 0, probs / row_sums, 1.0 / 3.0)
        return probs

    def predict_quantiles(self, X: np.ndarray) -> np.ndarray:
        """Return (N, 3) return quantiles [q10, q50, q90] sorted monotonically."""
        q10 = self.regressors[0.1].predict(X)
        q50 = self.regressors[0.5].predict(X)
        q90 = self.regressors[0.9].predict(X)
        stacked = np.column_stack([q10, q50, q90])
        return np.sort(stacked, axis=1)

    def feature_importances(self) -> dict[str, float]:
        """Return normalized feature importance weights across classifier & median regressor."""
        reg_imp = np.asarray(self.regressors[0.5].feature_importances_, dtype=np.float64)
        if self._single_class is None and hasattr(self.classifier, "feature_importances_"):
            cls_imp = np.asarray(self.classifier.feature_importances_, dtype=np.float64)
            combined = 0.5 * cls_imp + 0.5 * reg_imp
        else:
            combined = reg_imp

        total = float(np.sum(combined))
        if total <= 0:
            uniform = 1.0 / max(1, len(self.feature_names))
            return {name: uniform for name in self.feature_names}
        return {
            name: float(val / total)
            for name, val in zip(self.feature_names, combined, strict=True)
        }
