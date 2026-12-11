import type { Pool } from 'pg';
import { closeDatabase, createPool } from './index';

const MIGRATION_SQL = `
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS portfolios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Core Portfolio',
  currency TEXT NOT NULL DEFAULT 'USD',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id UUID NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  ticker TEXT NOT NULL,
  side TEXT NOT NULL,
  quantity NUMERIC(18, 6) NOT NULL,
  price NUMERIC(18, 6) NOT NULL,
  fees NUMERIC(18, 6) NOT NULL DEFAULT 0,
  executed_at TIMESTAMPTZ NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS transactions_portfolio_executed_idx
  ON transactions (portfolio_id, executed_at DESC);

CREATE TABLE IF NOT EXISTS watchlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ticker TEXT NOT NULL,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS watchlists_user_ticker_idx
  ON watchlists (user_id, ticker);

CREATE TABLE IF NOT EXISTS predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ticker TEXT NOT NULL,
  model TEXT NOT NULL,
  horizon_days INTEGER NOT NULL,
  mode TEXT NOT NULL DEFAULT 'technical_baseline_stub',
  direction TEXT NOT NULL,
  confidence NUMERIC(6, 4) NOT NULL,
  base_price NUMERIC(18, 6) NOT NULL,
  predicted_low NUMERIC(18, 6) NOT NULL,
  predicted_median NUMERIC(18, 6) NOT NULL,
  predicted_high NUMERIC(18, 6) NOT NULL,
  feature_drivers JSONB NOT NULL,
  out_of_sample_accuracy NUMERIC(6, 4),
  status TEXT NOT NULL DEFAULT 'PENDING',
  target_date TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS predictions_user_status_idx
  ON predictions (user_id, status, target_date);

CREATE TABLE IF NOT EXISTS prediction_evaluations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prediction_id UUID NOT NULL UNIQUE REFERENCES predictions(id) ON DELETE CASCADE,
  actual_close NUMERIC(18, 6) NOT NULL,
  actual_direction TEXT NOT NULL,
  direction_correct BOOLEAN NOT NULL,
  absolute_error NUMERIC(18, 6) NOT NULL,
  percentage_error NUMERIC(10, 6) NOT NULL,
  within_range BOOLEAN NOT NULL,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export async function runMigrations(existingPool?: Pool): Promise<void> {
  const pool = existingPool ?? createPool();
  const shouldClose = !existingPool;
  try {
    await pool.query(MIGRATION_SQL);
    console.log('[db] Migrations applied successfully.');
  } finally {
    if (shouldClose) {
      await pool.end();
    }
  }
}

if (require.main === module) {
  runMigrations()
    .then(() => closeDatabase())
    .catch((err) => {
      console.error('[db] Migration failed:', err);
      process.exit(1);
    });
}
