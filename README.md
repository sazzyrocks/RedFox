# RedFox — *Predict. Analyse. Track. Learn.*

RedFox is a full-stack quantitative market analysis, portfolio tracking, risk analytics, and ML prediction evaluation platform.

## Architecture

```text
+-------------------+       /api/*        +-------------------------+
|  Frontend (Vite)  | ------------------> |  Backend API (Express)  |
|  React 19 + TS    |   localhost:5173    |  Node 24 + TypeScript   |
|  TradingView LWC  |                     |  Drizzle ORM + Zod      |
+-------------------+                     +------------+------------+
                                                       |
                             +-------------------------+-------------------------+
                             |                         |                         |
                             v                         v                         v
                   +-------------------+     +-------------------+     +---------------------+
                   |  PostgreSQL 16    |     |     Redis 7       |     |  ML Service (:8000) |
                   |  redfox_pgdata    |     |  Market Quote     |     |  FastAPI + Py 3.11  |
                   |  Users, Trades,   |     |  & OHLCV Cache    |     |  Sklearn / XGBoost  |
                   |  Predictions      |     |                   |     |  PyTorch LSTM       |
                   +-------------------+     +-------------------+     +---------------------+
```

### Components

- **Infrastructure (`docker-compose.yml`)**: Runs PostgreSQL 16 (`postgres:16-alpine` on port `5432`, volume `redfox_pgdata`) and Redis 7 (`redis:7-alpine` on port `6379`). Includes `ml` profile for `ml-service` (`redfox_ml_artifacts` volume) and `fullstack` profile for containerized `backend`, `frontend`, and `ml-service`.
- **Backend (`backend/`)**: Node.js 24 + Express + TypeScript service using Drizzle ORM (`pg`), Redis (`ioredis`), JWT authentication, Yahoo Finance market data ingestion with Redis/memory caching and deterministic offline fallback, technical indicator computation (RSI, MACD, SMA, EMA, Bollinger Bands, ATR), weighted-average cost-basis portfolio accounting, portfolio risk analytics (Volatility, Sharpe, Sortino, Max Drawdown, 95% Historical VaR, Beta vs SPY, HHI diversification score, correlation matrix), and prediction generation/evaluation (`ML_SERVICE_URL` proxy with a 25s cold-start timeout and automatic `technical_baseline_stub` fallback).
- **ML Service (`ml-service/`)**: Active Python 3.11 + FastAPI microservice powering `POST /api/v1/predict`, `POST /api/v1/train`, `POST /api/v1/risk/analyze`, and `/api/v1/market/*` endpoints. Trains leak-free walk-forward models across **Scikit-learn** (`RandomForestClassifier` + quantile `GradientBoostingRegressor`), **XGBoost** (`XGBClassifier` + quantile `XGBRegressor`), **PyTorch** (`LSTMPriceNet` sequence model), and a blended **Ensemble**, caching trained `.joblib`/`.pt` artifacts in `ARTIFACT_DIR`.
- **Frontend (`frontend/`)**: React 19 + TypeScript + Vite + Tailwind CSS terminal UI featuring TradingView Lightweight Charts candlesticks, volume, indicator overlays, forecast cones, portfolio management, risk heatmaps, and model performance tracking.

---

## Quickstart

### Prerequisites

- **Docker & Docker Compose**
- **Node.js 22+** (Node 24 recommended) and **npm**
- **Python 3.11+** (if running `ml-service` locally without Docker)

### 1. Configure Environment

Copy the example environment file at the repository root (and into `backend/` if your local setup reads from `backend/.env`):

```bash
cp .env.example .env
```

Key variables in `.env.example`:

| Variable | Default | Description |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://redfox:redfox@localhost:5432/redfox` | PostgreSQL connection string |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection string |
| `JWT_SECRET` | `replace-with-a-strong-random-jwt-secret-key` | Secret for signing JWT access tokens |
| `PORT` | `4000` | Backend HTTP port |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| `MARKET_DATA_PROVIDER` | `yfinance` | Market data source (`yfinance`, `alphavantage`, `finnhub`) |
| `ML_SERVICE_URL` | `http://localhost:8000` | Python FastAPI ML service URL (`http://ml-service:8000` in Docker Compose; leave empty for stub mode) |
| `ALPHA_VANTAGE_API_KEY` | *(empty)* | Optional Alpha Vantage API key for `ml-service` |
| `FINNHUB_API_KEY` | *(empty)* | Optional Finnhub API key for `ml-service` |
| `VITE_API_URL` | `http://localhost:4000` | Backend API base URL for frontend |

### 2. Start Infrastructure (or Full Stack)

Start PostgreSQL & Redis (for local backend/ML/frontend development):

```bash
docker compose up -d
```

Or run PostgreSQL, Redis, and the containerized ML Service together:

```bash
docker compose --profile ml up -d --build
```

Or run the entire stack (PostgreSQL, Redis, ML Service, Backend, Frontend) in Docker:

```bash
docker compose --profile fullstack up -d --build
```

Verify containers are healthy:

```bash
docker compose ps
```

### 3. Start the Python ML Service (Local Dev)

If not running `ml-service` via Docker (`--profile ml`), start it locally on port `8000`:

```bash
cd ml-service
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

The ML service will be available at `http://localhost:8000` (health check: `GET /health`). First-time predictions for a ticker trigger walk-forward training and cache `.joblib`/`.pt` artifacts on disk.

### 4. Start the Backend

```bash
cd backend
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

The backend API will be available at `http://localhost:4000` (health check: `GET /api/health`).

### 5. Start the Frontend

In a separate terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. Vite proxies `/api` requests to `http://localhost:4000`.

---

## Demo Account

A seeded demo account is created by `npm run db:seed` with multi-sector trades, realized/unrealized P&L, watchlist tickers, and evaluated/pending predictions:

- **Email:** `demo@redfox.ai`
- **Password:** `RedFoxDemo!2026`

You can also click **"Explore Demo Portfolio"** on the login page to sign in immediately via `POST /api/auth/demo`.

---

## Verification & Testing

- **Validate Docker Compose config:**
  - `docker compose config --quiet`
  - `docker compose --profile fullstack config --quiet`
  - `docker compose --profile ml config --quiet`
- **ML Service checks:** `cd ml-service && ruff check . && pytest`
- **Backend checks:** `cd backend && npm run typecheck && npm test && npm run build`
- **Frontend checks:** `cd frontend && npm run typecheck && npm test && npm run build`

---

## Analytical Disclaimer

> **Analytical predictions only — not financial advice.**
>
> All price projections, confidence intervals, technical indicators, risk metrics, and model accuracy statistics provided by RedFox are strictly for analytical, educational, and informational purposes. Historical or out-of-sample model performance does not guarantee future results. Do not make investment or trading decisions solely on the basis of outputs from this software.
