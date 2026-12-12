"""PyTorch LSTM sequence model predicting direction logits and return quantiles."""

from __future__ import annotations

import copy
from typing import Any

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset


class LSTMPriceNet(nn.Module):
    """Multi-layer LSTM with LayerNorm, Dropout, and dual direction/quantile heads."""

    def __init__(
        self,
        input_size: int,
        hidden_size: int = 48,
        num_layers: int = 2,
        dropout: float = 0.15,
    ) -> None:
        super().__init__()
        self.input_size = input_size
        self.hidden_size = hidden_size
        self.num_layers = num_layers
        self.lstm = nn.LSTM(
            input_size=input_size,
            hidden_size=hidden_size,
            num_layers=num_layers,
            batch_first=True,
            dropout=dropout if num_layers > 1 else 0.0,
        )
        self.norm = nn.LayerNorm(hidden_size)
        self.dropout = nn.Dropout(dropout)
        self.direction_head = nn.Linear(hidden_size, 3)
        self.quantile_head = nn.Linear(hidden_size, 3)

    def forward(self, x: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        # x: (batch, seq_len, input_size)
        out, _ = self.lstm(x)
        last_hidden = self.dropout(self.norm(out[:, -1, :]))
        dir_logits = self.direction_head(last_hidden)
        quantiles = self.quantile_head(last_hidden)
        return dir_logits, quantiles


def pinball_quantile_loss(
    preds: torch.Tensor,
    target: torch.Tensor,
    quantiles: tuple[float, float, float] = (0.1, 0.5, 0.9),
) -> torch.Tensor:
    """Multi-quantile pinball loss for [q10, q50, q90]."""
    losses: list[torch.Tensor] = []
    target_col = target.unsqueeze(-1)
    for idx, q in enumerate(quantiles):
        err = target_col[:, 0] - preds[:, idx]
        loss_q = torch.maximum(q * err, (q - 1.0) * err)
        losses.append(loss_q.mean())
    return torch.stack(losses).mean()


class TorchForecastModel:
    """Wrapper managing LSTMPriceNet training with AdamW, inference, and serialization."""

    def __init__(
        self,
        feature_names: list[str],
        seq_len: int = 20,
        hidden_size: int = 48,
        random_state: int = 42,
    ) -> None:
        self.feature_names = list(feature_names)
        self.seq_len = seq_len
        self.hidden_size = hidden_size
        self.random_state = random_state
        self.device = torch.device("cpu")
        torch.manual_seed(random_state)
        self.net = LSTMPriceNet(
            input_size=len(feature_names),
            hidden_size=hidden_size,
            num_layers=2,
            dropout=0.15,
        ).to(self.device)
        self._last_importances: dict[str, float] = {
            name: 1.0 / max(1, len(feature_names)) for name in feature_names
        }

    def fit(
        self,
        X_train_seq: np.ndarray,
        y_train_cls: np.ndarray,
        y_train_reg: np.ndarray,
        X_val_seq: np.ndarray | None = None,
        y_val_cls: np.ndarray | None = None,
        y_val_reg: np.ndarray | None = None,
        epochs: int = 25,
        batch_size: int = 32,
        lr: float = 2e-3,
    ) -> TorchForecastModel:
        if len(X_train_seq) == 0:
            return self

        torch.manual_seed(self.random_state)
        x_t = torch.tensor(X_train_seq, dtype=torch.float32, device=self.device)
        y_cls_t = torch.tensor(y_train_cls, dtype=torch.long, device=self.device)
        y_reg_t = torch.tensor(y_train_reg, dtype=torch.float32, device=self.device)

        dataset = TensorDataset(x_t, y_cls_t, y_reg_t)
        loader = DataLoader(dataset, batch_size=min(batch_size, len(dataset)), shuffle=True)

        optimizer = torch.optim.AdamW(self.net.parameters(), lr=lr, weight_decay=1e-4)
        ce_loss_fn = nn.CrossEntropyLoss()

        has_val = (
            X_val_seq is not None
            and len(X_val_seq) > 0
            and y_val_cls is not None
            and y_val_reg is not None
        )
        if has_val:
            xv_t = torch.tensor(X_val_seq, dtype=torch.float32, device=self.device)
            yv_cls_t = torch.tensor(y_val_cls, dtype=torch.long, device=self.device)
            yv_reg_t = torch.tensor(y_val_reg, dtype=torch.float32, device=self.device)

        best_val_loss = float("inf")
        best_state = copy.deepcopy(self.net.state_dict())

        for _ in range(epochs):
            self.net.train()
            for bx, by_cls, by_reg in loader:
                optimizer.zero_grad()
                logits, q_preds = self.net(bx)
                loss_cls = ce_loss_fn(logits, by_cls)
                loss_q = pinball_quantile_loss(q_preds, by_reg)
                loss = 0.25 * loss_cls + 10.0 * loss_q
                loss.backward()
                torch.nn.utils.clip_grad_norm_(self.net.parameters(), max_norm=1.0)
                optimizer.step()

            if has_val:
                self.net.eval()
                with torch.no_grad():
                    v_logits, v_q = self.net(xv_t)
                    v_loss = float(
                        0.25 * ce_loss_fn(v_logits, yv_cls_t)
                        + 10.0 * pinball_quantile_loss(v_q, yv_reg_t)
                    )
                if v_loss < best_val_loss:
                    best_val_loss = v_loss
                    best_state = copy.deepcopy(self.net.state_dict())

        if has_val:
            self.net.load_state_dict(best_state)

        self._compute_gradient_importances(x_t[-min(32, len(x_t)) :])
        return self

    def _compute_gradient_importances(self, x_sample: torch.Tensor) -> None:
        self.net.eval()
        inp = x_sample.clone().detach().requires_grad_(True)
        logits, q_preds = self.net(inp)
        score = q_preds[:, 1].abs().sum() + logits.max(dim=-1).values.sum()
        score.backward()
        if inp.grad is None:
            return
        # Average absolute gradient across batch & sequence steps per feature
        attr = inp.grad.abs().mean(dim=(0, 1)).detach().cpu().numpy()
        total = float(np.sum(attr))
        if total > 0:
            self._last_importances = {
                name: float(val / total)
                for name, val in zip(self.feature_names, attr, strict=True)
            }

    def predict(self, X_seq: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Return (probs (N, 3), quantiles (N, 3)) from sequence tensor."""
        self.net.eval()
        with torch.no_grad():
            x_t = torch.tensor(X_seq, dtype=torch.float32, device=self.device)
            logits, quantiles = self.net(x_t)
            probs = torch.softmax(logits, dim=-1).cpu().numpy()
            q_arr = np.sort(quantiles.cpu().numpy(), axis=1)
        return probs, q_arr

    def feature_importances(self) -> dict[str, float]:
        return dict(self._last_importances)

    def to_checkpoint(self, extra: dict[str, Any] | None = None) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "feature_names": self.feature_names,
            "seq_len": self.seq_len,
            "hidden_size": self.hidden_size,
            "random_state": self.random_state,
            "state_dict": self.net.state_dict(),
            "importances": self._last_importances,
        }
        if extra:
            payload["extra"] = extra
        return payload

    @classmethod
    def from_checkpoint(cls, ckpt: dict[str, Any]) -> TorchForecastModel:
        model = cls(
            feature_names=list(ckpt["feature_names"]),
            seq_len=int(ckpt["seq_len"]),
            hidden_size=int(ckpt.get("hidden_size", 48)),
            random_state=int(ckpt.get("random_state", 42)),
        )
        model.net.load_state_dict(ckpt["state_dict"])
        if "importances" in ckpt:
            model._last_importances = {
                str(k): float(v) for k, v in ckpt["importances"].items()
            }
        return model
