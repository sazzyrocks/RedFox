"""End-to-end FastAPI endpoint tests via TestClient (offline-safe)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.providers.base import generate_synthetic_ohlcv
from app.services.indicators import analyze_ohlcv_indicators


def test_health_endpoint(client: TestClient) -> None:
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "redfox-ml"
    assert body["models"] == ["ensemble", "xgboost", "sklearn", "pytorch"]


def test_market_endpoints(client: TestClient) -> None:
    q_resp = client.get("/api/v1/market/quote/NVDA")
    assert q_resp.status_code == 200
    q_body = q_resp.json()
    assert q_body["ticker"] == "NVDA"
    assert q_body["price"] > 0

    a_resp = client.get("/api/v1/market/analysis/NVDA?period=6mo")
    assert a_resp.status_code == 200
    a_body = a_resp.json()
    assert a_body["ticker"] == "NVDA"
    assert len(a_body["candles"]) == 126
    assert len(a_body["indicators"]) == 126
    assert "regime" in a_body["trend"]

    s_resp = client.get("/api/v1/market/search?q=NVIDIA")
    assert s_resp.status_code == 200
    s_body = s_resp.json()
    assert any(item["ticker"] == "NVDA" for item in s_body["results"])


def test_train_and_predict_contract_with_backend_payload(client: TestClient) -> None:
    # 1) Explicit walk-forward training
    train_resp = client.post(
        "/api/v1/train",
        json={"ticker": "AAPL", "horizonDays": 5, "forceRetrain": True},
    )
    assert train_resp.status_code == 200
    train_body = train_resp.json()
    assert train_body["ticker"] == "AAPL"
    assert train_body["horizonDays"] == 5
    assert train_body["trainSamples"] > 0
    assert train_body["valSamples"] > 0
    assert train_body["testSamples"] > 0
    for model_key in ("ensemble", "xgboost", "sklearn", "pytorch"):
        assert model_key in train_body["metrics"]

    # 2) Predict matching backend predictionTracker.ts payload (120 candles + indicators)
    bars = generate_synthetic_ohlcv("AAPL", period="6mo")[-120:]
    _, _, latest_ind, _ = analyze_ohlcv_indicators(bars)

    for model_name in ("ensemble", "xgboost", "sklearn", "pytorch"):
        pred_resp = client.post(
            "/api/v1/predict",
            json={
                "ticker": "AAPL",
                "horizonDays": 5,
                "model": model_name,
                "candles": [b.model_dump() for b in bars],
                "indicators": latest_ind.model_dump(),
            },
        )
        assert pred_resp.status_code == 200
        body = pred_resp.json()

        assert set(body.keys()) == {
            "direction",
            "confidence",
            "predictedLow",
            "predictedMedian",
            "predictedHigh",
            "featureDrivers",
            "outOfSampleAccuracy",
            "model",
            "horizonDays",
            "metrics",
            "disclaimer",
        }
        assert body["direction"] in {"BULLISH", "BEARISH", "NEUTRAL"}
        assert 0.0 <= body["confidence"] <= 1.0
        assert body["predictedLow"] <= body["predictedMedian"] <= body["predictedHigh"]
        assert 0.0 <= body["outOfSampleAccuracy"] <= 1.0
        assert body["model"] == model_name
        assert body["horizonDays"] == 5
        assert set(body["metrics"].keys()) == {"mae", "rmse", "directionalAccuracy"}
        assert len(body["featureDrivers"]) > 0
        for driver in body["featureDrivers"]:
            assert set(driver.keys()) == {"feature", "impact", "value", "direction"}
            assert driver["direction"] in {"BULLISH", "BEARISH", "NEUTRAL"}


def test_predict_cold_start_with_120_candles_only(client: TestClient) -> None:
    """Verify cold-start training works even when caller passes exactly 120 candles."""
    bars = generate_synthetic_ohlcv("MSFT", period="6mo")[-120:]
    resp = client.post(
        "/api/v1/predict",
        json={
            "ticker": "MSFT",
            "horizonDays": 20,
            "model": "ensemble",
            "candles": [b.model_dump() for b in bars],
            "forceRetrain": True,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["horizonDays"] == 20
    assert body["predictedLow"] <= body["predictedMedian"] <= body["predictedHigh"]


def test_risk_analyze_endpoint(client: TestClient) -> None:
    resp = client.post(
        "/api/v1/risk/analyze",
        json={
            "positions": [
                {"ticker": "NVDA", "weight": 0.4},
                {"ticker": "MSFT", "weight": 0.35},
                {"ticker": "TLT", "weight": 0.25},
            ],
            "benchmarkTicker": "SPY",
            "riskFreeRate": 0.04,
            "period": "1y",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["tickers"] == ["NVDA", "MSFT", "TLT"]
    assert body["annualizedVolatility"] > 0
    assert 0 <= body["hhiScore"] <= 100
    assert "NVDA" in body["correlationMatrix"]
    assert body["correlationMatrix"]["NVDA"]["NVDA"] == 1.0
