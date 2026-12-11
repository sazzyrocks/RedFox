import {
  pgTable,
  uuid,
  text,
  numeric,
  timestamp,
  integer,
  boolean,
  jsonb,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface FeatureDriver {
  feature: string;
  impact: number;
  value: string;
  direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
}

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  role: text('role').notNull().default('user'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const portfolios = pgTable('portfolios', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull().default('Core Portfolio'),
  currency: text('currency').notNull().default('USD'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const transactions = pgTable('transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  portfolioId: uuid('portfolio_id')
    .notNull()
    .references(() => portfolios.id, { onDelete: 'cascade' }),
  ticker: text('ticker').notNull(),
  side: text('side').notNull(), // 'BUY' | 'SELL'
  quantity: numeric('quantity', { precision: 18, scale: 6 }).notNull(),
  price: numeric('price', { precision: 18, scale: 6 }).notNull(),
  fees: numeric('fees', { precision: 18, scale: 6 }).notNull().default('0'),
  executedAt: timestamp('executed_at', { withTimezone: true }).notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const watchlists = pgTable(
  'watchlists',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ticker: text('ticker').notNull(),
    addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('watchlists_user_ticker_idx').on(table.userId, table.ticker)]
);

export const predictions = pgTable('predictions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  ticker: text('ticker').notNull(),
  model: text('model').notNull(), // 'ensemble' | 'xgboost' | 'sklearn' | 'pytorch'
  horizonDays: integer('horizon_days').notNull(), // 1 | 5 | 20
  mode: text('mode').notNull().default('technical_baseline_stub'),
  direction: text('direction').notNull(), // 'BULLISH' | 'BEARISH' | 'NEUTRAL'
  confidence: numeric('confidence', { precision: 6, scale: 4 }).notNull(),
  basePrice: numeric('base_price', { precision: 18, scale: 6 }).notNull(),
  predictedLow: numeric('predicted_low', { precision: 18, scale: 6 }).notNull(),
  predictedMedian: numeric('predicted_median', { precision: 18, scale: 6 }).notNull(),
  predictedHigh: numeric('predicted_high', { precision: 18, scale: 6 }).notNull(),
  featureDrivers: jsonb('feature_drivers').$type<FeatureDriver[]>().notNull(),
  outOfSampleAccuracy: numeric('out_of_sample_accuracy', { precision: 6, scale: 4 }),
  status: text('status').notNull().default('PENDING'), // 'PENDING' | 'EVALUATED'
  targetDate: timestamp('target_date', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const predictionEvaluations = pgTable('prediction_evaluations', {
  id: uuid('id').defaultRandom().primaryKey(),
  predictionId: uuid('prediction_id')
    .notNull()
    .unique()
    .references(() => predictions.id, { onDelete: 'cascade' }),
  actualClose: numeric('actual_close', { precision: 18, scale: 6 }).notNull(),
  actualDirection: text('actual_direction').notNull(), // 'BULLISH' | 'BEARISH' | 'NEUTRAL'
  directionCorrect: boolean('direction_correct').notNull(),
  absoluteError: numeric('absolute_error', { precision: 18, scale: 6 }).notNull(),
  percentageError: numeric('percentage_error', { precision: 10, scale: 6 }).notNull(),
  withinRange: boolean('within_range').notNull(),
  evaluatedAt: timestamp('evaluated_at', { withTimezone: true }).defaultNow().notNull(),
});
