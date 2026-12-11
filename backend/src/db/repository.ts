import { randomUUID } from 'node:crypto';
import { and, desc, eq, lte, asc } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema';
import type { FeatureDriver } from './schema';

export type ModelName = 'ensemble' | 'xgboost' | 'sklearn' | 'pytorch';
export type Direction = 'BULLISH' | 'BEARISH' | 'NEUTRAL';
export type TradeSide = 'BUY' | 'SELL';
export type PredictionMode = 'ml_service' | 'technical_baseline_stub';
export type PredictionStatus = 'PENDING' | 'EVALUATED';

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  role: string;
  createdAt: Date;
}

export interface PortfolioRecord {
  id: string;
  userId: string;
  name: string;
  currency: string;
  createdAt: Date;
}

export interface TransactionRecord {
  id: string;
  portfolioId: string;
  ticker: string;
  side: TradeSide;
  quantity: number;
  price: number;
  fees: number;
  executedAt: Date;
  notes: string | null;
  createdAt: Date;
}

export interface WatchlistRecord {
  id: string;
  userId: string;
  ticker: string;
  addedAt: Date;
}

export interface PredictionRecord {
  id: string;
  userId: string | null;
  ticker: string;
  model: ModelName;
  horizonDays: number;
  mode: PredictionMode;
  direction: Direction;
  confidence: number;
  basePrice: number;
  predictedLow: number;
  predictedMedian: number;
  predictedHigh: number;
  featureDrivers: FeatureDriver[];
  outOfSampleAccuracy: number | null;
  status: PredictionStatus;
  targetDate: Date;
  createdAt: Date;
}

export interface PredictionEvaluationRecord {
  id: string;
  predictionId: string;
  actualClose: number;
  actualDirection: Direction;
  directionCorrect: boolean;
  absoluteError: number;
  percentageError: number;
  withinRange: boolean;
  evaluatedAt: Date;
}

export interface PredictionWithEvaluation extends PredictionRecord {
  evaluation: PredictionEvaluationRecord | null;
}

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  name: string;
  role?: string;
}

export interface CreateTransactionInput {
  portfolioId: string;
  ticker: string;
  side: TradeSide;
  quantity: number;
  price: number;
  fees?: number;
  executedAt: Date;
  notes?: string | null;
}

export interface CreatePredictionInput {
  userId: string | null;
  ticker: string;
  model: ModelName;
  horizonDays: number;
  mode: PredictionMode;
  direction: Direction;
  confidence: number;
  basePrice: number;
  predictedLow: number;
  predictedMedian: number;
  predictedHigh: number;
  featureDrivers: FeatureDriver[];
  outOfSampleAccuracy: number | null;
  status?: PredictionStatus;
  targetDate: Date;
  createdAt?: Date;
}

export interface CreateEvaluationInput {
  predictionId: string;
  actualClose: number;
  actualDirection: Direction;
  directionCorrect: boolean;
  absoluteError: number;
  percentageError: number;
  withinRange: boolean;
  evaluatedAt?: Date;
}

export interface IDatabaseRepository {
  readonly kind: 'postgres' | 'memory';
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  createUser(input: CreateUserInput): Promise<UserRecord>;

  findDefaultPortfolioByUserId(userId: string): Promise<PortfolioRecord | null>;
  createPortfolio(userId: string, name?: string, currency?: string): Promise<PortfolioRecord>;

  listTransactions(portfolioId: string): Promise<TransactionRecord[]>;
  findTransactionById(id: string): Promise<TransactionRecord | null>;
  createTransaction(input: CreateTransactionInput): Promise<TransactionRecord>;
  deleteTransaction(id: string, portfolioId: string): Promise<boolean>;

  listWatchlist(userId: string): Promise<WatchlistRecord[]>;
  addWatchlistItem(userId: string, ticker: string): Promise<WatchlistRecord>;
  removeWatchlistItem(userId: string, ticker: string): Promise<boolean>;

  listPredictions(filters?: {
    userId?: string;
    ticker?: string;
    model?: ModelName;
    status?: PredictionStatus;
  }): Promise<PredictionWithEvaluation[]>;
  listDuePendingPredictions(asOf: Date, userId?: string): Promise<PredictionRecord[]>;
  createPrediction(input: CreatePredictionInput): Promise<PredictionRecord>;
  recordEvaluation(input: CreateEvaluationInput): Promise<PredictionEvaluationRecord>;
}

function toNum(value: string | number | null | undefined, fallback = 0): number {
  if (value === null || value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export class PgRepository implements IDatabaseRepository {
  readonly kind = 'postgres' as const;

  constructor(private readonly db: NodePgDatabase<typeof schema>) {}

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    const rows = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, normalized))
      .limit(1);
    return rows[0] ?? null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const rows = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, id))
      .limit(1);
    return rows[0] ?? null;
  }

  async createUser(input: CreateUserInput): Promise<UserRecord> {
    const rows = await this.db
      .insert(schema.users)
      .values({
        email: input.email.trim().toLowerCase(),
        passwordHash: input.passwordHash,
        name: input.name.trim(),
        role: input.role ?? 'user',
      })
      .returning();
    return rows[0];
  }

  async findDefaultPortfolioByUserId(userId: string): Promise<PortfolioRecord | null> {
    const rows = await this.db
      .select()
      .from(schema.portfolios)
      .where(eq(schema.portfolios.userId, userId))
      .orderBy(asc(schema.portfolios.createdAt))
      .limit(1);
    return rows[0] ?? null;
  }

  async createPortfolio(
    userId: string,
    name = 'RedFox Core Portfolio',
    currency = 'USD'
  ): Promise<PortfolioRecord> {
    const rows = await this.db
      .insert(schema.portfolios)
      .values({ userId, name, currency })
      .returning();
    return rows[0];
  }

  private mapTransaction(row: typeof schema.transactions.$inferSelect): TransactionRecord {
    return {
      id: row.id,
      portfolioId: row.portfolioId,
      ticker: row.ticker,
      side: row.side as TradeSide,
      quantity: toNum(row.quantity),
      price: toNum(row.price),
      fees: toNum(row.fees),
      executedAt: row.executedAt,
      notes: row.notes,
      createdAt: row.createdAt,
    };
  }

  async listTransactions(portfolioId: string): Promise<TransactionRecord[]> {
    const rows = await this.db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.portfolioId, portfolioId))
      .orderBy(desc(schema.transactions.executedAt), desc(schema.transactions.createdAt));
    return rows.map((r) => this.mapTransaction(r));
  }

  async findTransactionById(id: string): Promise<TransactionRecord | null> {
    const rows = await this.db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.id, id))
      .limit(1);
    return rows[0] ? this.mapTransaction(rows[0]) : null;
  }

  async createTransaction(input: CreateTransactionInput): Promise<TransactionRecord> {
    const rows = await this.db
      .insert(schema.transactions)
      .values({
        portfolioId: input.portfolioId,
        ticker: input.ticker.toUpperCase(),
        side: input.side,
        quantity: input.quantity.toFixed(6),
        price: input.price.toFixed(6),
        fees: (input.fees ?? 0).toFixed(6),
        executedAt: input.executedAt,
        notes: input.notes ?? null,
      })
      .returning();
    return this.mapTransaction(rows[0]);
  }

  async deleteTransaction(id: string, portfolioId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(schema.transactions)
      .where(
        and(eq(schema.transactions.id, id), eq(schema.transactions.portfolioId, portfolioId))
      )
      .returning({ id: schema.transactions.id });
    return deleted.length > 0;
  }

  async listWatchlist(userId: string): Promise<WatchlistRecord[]> {
    return this.db
      .select()
      .from(schema.watchlists)
      .where(eq(schema.watchlists.userId, userId))
      .orderBy(asc(schema.watchlists.addedAt));
  }

  async addWatchlistItem(userId: string, ticker: string): Promise<WatchlistRecord> {
    const symbol = ticker.toUpperCase();
    const existing = await this.db
      .select()
      .from(schema.watchlists)
      .where(and(eq(schema.watchlists.userId, userId), eq(schema.watchlists.ticker, symbol)))
      .limit(1);
    if (existing[0]) return existing[0];

    const rows = await this.db
      .insert(schema.watchlists)
      .values({ userId, ticker: symbol })
      .returning();
    return rows[0];
  }

  async removeWatchlistItem(userId: string, ticker: string): Promise<boolean> {
    const symbol = ticker.toUpperCase();
    const deleted = await this.db
      .delete(schema.watchlists)
      .where(and(eq(schema.watchlists.userId, userId), eq(schema.watchlists.ticker, symbol)))
      .returning({ id: schema.watchlists.id });
    return deleted.length > 0;
  }

  private mapPrediction(row: typeof schema.predictions.$inferSelect): PredictionRecord {
    return {
      id: row.id,
      userId: row.userId,
      ticker: row.ticker,
      model: row.model as ModelName,
      horizonDays: row.horizonDays,
      mode: row.mode as PredictionMode,
      direction: row.direction as Direction,
      confidence: toNum(row.confidence),
      basePrice: toNum(row.basePrice),
      predictedLow: toNum(row.predictedLow),
      predictedMedian: toNum(row.predictedMedian),
      predictedHigh: toNum(row.predictedHigh),
      featureDrivers: row.featureDrivers ?? [],
      outOfSampleAccuracy:
        row.outOfSampleAccuracy !== null ? toNum(row.outOfSampleAccuracy) : null,
      status: row.status as PredictionStatus,
      targetDate: row.targetDate,
      createdAt: row.createdAt,
    };
  }

  private mapEvaluation(
    row: typeof schema.predictionEvaluations.$inferSelect
  ): PredictionEvaluationRecord {
    return {
      id: row.id,
      predictionId: row.predictionId,
      actualClose: toNum(row.actualClose),
      actualDirection: row.actualDirection as Direction,
      directionCorrect: row.directionCorrect,
      absoluteError: toNum(row.absoluteError),
      percentageError: toNum(row.percentageError),
      withinRange: row.withinRange,
      evaluatedAt: row.evaluatedAt,
    };
  }

  async listPredictions(filters?: {
    userId?: string;
    ticker?: string;
    model?: ModelName;
    status?: PredictionStatus;
  }): Promise<PredictionWithEvaluation[]> {
    const conditions = [];
    if (filters?.userId) conditions.push(eq(schema.predictions.userId, filters.userId));
    if (filters?.ticker)
      conditions.push(eq(schema.predictions.ticker, filters.ticker.toUpperCase()));
    if (filters?.model) conditions.push(eq(schema.predictions.model, filters.model));
    if (filters?.status) conditions.push(eq(schema.predictions.status, filters.status));

    const predRows = await this.db
      .select()
      .from(schema.predictions)
      .leftJoin(
        schema.predictionEvaluations,
        eq(schema.predictions.id, schema.predictionEvaluations.predictionId)
      )
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(schema.predictions.createdAt));

    return predRows.map((row) => ({
      ...this.mapPrediction(row.predictions),
      evaluation: row.prediction_evaluations
        ? this.mapEvaluation(row.prediction_evaluations)
        : null,
    }));
  }

  async listDuePendingPredictions(asOf: Date, userId?: string): Promise<PredictionRecord[]> {
    const conditions = [
      eq(schema.predictions.status, 'PENDING'),
      lte(schema.predictions.targetDate, asOf),
    ];
    if (userId) conditions.push(eq(schema.predictions.userId, userId));

    const rows = await this.db
      .select()
      .from(schema.predictions)
      .where(and(...conditions))
      .orderBy(asc(schema.predictions.targetDate));
    return rows.map((r) => this.mapPrediction(r));
  }

  async createPrediction(input: CreatePredictionInput): Promise<PredictionRecord> {
    const rows = await this.db
      .insert(schema.predictions)
      .values({
        userId: input.userId,
        ticker: input.ticker.toUpperCase(),
        model: input.model,
        horizonDays: input.horizonDays,
        mode: input.mode,
        direction: input.direction,
        confidence: input.confidence.toFixed(4),
        basePrice: input.basePrice.toFixed(6),
        predictedLow: input.predictedLow.toFixed(6),
        predictedMedian: input.predictedMedian.toFixed(6),
        predictedHigh: input.predictedHigh.toFixed(6),
        featureDrivers: input.featureDrivers,
        outOfSampleAccuracy:
          input.outOfSampleAccuracy !== null ? input.outOfSampleAccuracy.toFixed(4) : null,
        status: input.status ?? 'PENDING',
        targetDate: input.targetDate,
        createdAt: input.createdAt ?? new Date(),
      })
      .returning();
    return this.mapPrediction(rows[0]);
  }

  async recordEvaluation(input: CreateEvaluationInput): Promise<PredictionEvaluationRecord> {
    return this.db.transaction(async (tx) => {
      const evalRows = await tx
        .insert(schema.predictionEvaluations)
        .values({
          predictionId: input.predictionId,
          actualClose: input.actualClose.toFixed(6),
          actualDirection: input.actualDirection,
          directionCorrect: input.directionCorrect,
          absoluteError: input.absoluteError.toFixed(6),
          percentageError: input.percentageError.toFixed(6),
          withinRange: input.withinRange,
          evaluatedAt: input.evaluatedAt ?? new Date(),
        })
        .returning();

      await tx
        .update(schema.predictions)
        .set({ status: 'EVALUATED' })
        .where(eq(schema.predictions.id, input.predictionId));

      return this.mapEvaluation(evalRows[0]);
    });
  }
}

export class MemoryRepository implements IDatabaseRepository {
  readonly kind = 'memory' as const;
  private users: UserRecord[] = [];
  private portfolios: PortfolioRecord[] = [];
  private transactions: TransactionRecord[] = [];
  private watchlists: WatchlistRecord[] = [];
  private predictions: PredictionRecord[] = [];
  private evaluations: PredictionEvaluationRecord[] = [];

  reset(): void {
    this.users = [];
    this.portfolios = [];
    this.transactions = [];
    this.watchlists = [];
    this.predictions = [];
    this.evaluations = [];
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    return this.users.find((u) => u.email === normalized) ?? null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }

  async createUser(input: CreateUserInput): Promise<UserRecord> {
    const existing = await this.findUserByEmail(input.email);
    if (existing) {
      throw new Error(`User with email ${input.email} already exists`);
    }
    const record: UserRecord = {
      id: randomUUID(),
      email: input.email.trim().toLowerCase(),
      passwordHash: input.passwordHash,
      name: input.name.trim(),
      role: input.role ?? 'user',
      createdAt: new Date(),
    };
    this.users.push(record);
    return record;
  }

  async findDefaultPortfolioByUserId(userId: string): Promise<PortfolioRecord | null> {
    return (
      this.portfolios
        .filter((p) => p.userId === userId)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0] ?? null
    );
  }

  async createPortfolio(
    userId: string,
    name = 'RedFox Core Portfolio',
    currency = 'USD'
  ): Promise<PortfolioRecord> {
    const record: PortfolioRecord = {
      id: randomUUID(),
      userId,
      name,
      currency,
      createdAt: new Date(),
    };
    this.portfolios.push(record);
    return record;
  }

  async listTransactions(portfolioId: string): Promise<TransactionRecord[]> {
    return this.transactions
      .filter((t) => t.portfolioId === portfolioId)
      .sort(
        (a, b) =>
          b.executedAt.getTime() - a.executedAt.getTime() ||
          b.createdAt.getTime() - a.createdAt.getTime()
      );
  }

  async findTransactionById(id: string): Promise<TransactionRecord | null> {
    return this.transactions.find((t) => t.id === id) ?? null;
  }

  async createTransaction(input: CreateTransactionInput): Promise<TransactionRecord> {
    const record: TransactionRecord = {
      id: randomUUID(),
      portfolioId: input.portfolioId,
      ticker: input.ticker.toUpperCase(),
      side: input.side,
      quantity: Number(input.quantity),
      price: Number(input.price),
      fees: Number(input.fees ?? 0),
      executedAt: new Date(input.executedAt),
      notes: input.notes ?? null,
      createdAt: new Date(),
    };
    this.transactions.push(record);
    return record;
  }

  async deleteTransaction(id: string, portfolioId: string): Promise<boolean> {
    const idx = this.transactions.findIndex(
      (t) => t.id === id && t.portfolioId === portfolioId
    );
    if (idx === -1) return false;
    this.transactions.splice(idx, 1);
    return true;
  }

  async listWatchlist(userId: string): Promise<WatchlistRecord[]> {
    return this.watchlists
      .filter((w) => w.userId === userId)
      .sort((a, b) => a.addedAt.getTime() - b.addedAt.getTime());
  }

  async addWatchlistItem(userId: string, ticker: string): Promise<WatchlistRecord> {
    const symbol = ticker.toUpperCase();
    const existing = this.watchlists.find(
      (w) => w.userId === userId && w.ticker === symbol
    );
    if (existing) return existing;

    const record: WatchlistRecord = {
      id: randomUUID(),
      userId,
      ticker: symbol,
      addedAt: new Date(),
    };
    this.watchlists.push(record);
    return record;
  }

  async removeWatchlistItem(userId: string, ticker: string): Promise<boolean> {
    const symbol = ticker.toUpperCase();
    const idx = this.watchlists.findIndex(
      (w) => w.userId === userId && w.ticker === symbol
    );
    if (idx === -1) return false;
    this.watchlists.splice(idx, 1);
    return true;
  }

  async listPredictions(filters?: {
    userId?: string;
    ticker?: string;
    model?: ModelName;
    status?: PredictionStatus;
  }): Promise<PredictionWithEvaluation[]> {
    return this.predictions
      .filter((p) => {
        if (filters?.userId && p.userId !== filters.userId) return false;
        if (filters?.ticker && p.ticker !== filters.ticker.toUpperCase()) return false;
        if (filters?.model && p.model !== filters.model) return false;
        if (filters?.status && p.status !== filters.status) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((p) => ({
        ...p,
        evaluation: this.evaluations.find((e) => e.predictionId === p.id) ?? null,
      }));
  }

  async listDuePendingPredictions(asOf: Date, userId?: string): Promise<PredictionRecord[]> {
    return this.predictions
      .filter(
        (p) =>
          p.status === 'PENDING' &&
          p.targetDate.getTime() <= asOf.getTime() &&
          (!userId || p.userId === userId)
      )
      .sort((a, b) => a.targetDate.getTime() - b.targetDate.getTime());
  }

  async createPrediction(input: CreatePredictionInput): Promise<PredictionRecord> {
    const record: PredictionRecord = {
      id: randomUUID(),
      userId: input.userId,
      ticker: input.ticker.toUpperCase(),
      model: input.model,
      horizonDays: input.horizonDays,
      mode: input.mode,
      direction: input.direction,
      confidence: Number(input.confidence),
      basePrice: Number(input.basePrice),
      predictedLow: Number(input.predictedLow),
      predictedMedian: Number(input.predictedMedian),
      predictedHigh: Number(input.predictedHigh),
      featureDrivers: input.featureDrivers,
      outOfSampleAccuracy: input.outOfSampleAccuracy,
      status: input.status ?? 'PENDING',
      targetDate: new Date(input.targetDate),
      createdAt: input.createdAt ? new Date(input.createdAt) : new Date(),
    };
    this.predictions.push(record);
    return record;
  }

  async recordEvaluation(input: CreateEvaluationInput): Promise<PredictionEvaluationRecord> {
    const pred = this.predictions.find((p) => p.id === input.predictionId);
    if (!pred) {
      throw new Error(`Prediction ${input.predictionId} not found`);
    }
    const existing = this.evaluations.find((e) => e.predictionId === input.predictionId);
    if (existing) {
      throw new Error(`Evaluation already exists for prediction ${input.predictionId}`);
    }
    const record: PredictionEvaluationRecord = {
      id: randomUUID(),
      predictionId: input.predictionId,
      actualClose: Number(input.actualClose),
      actualDirection: input.actualDirection,
      directionCorrect: input.directionCorrect,
      absoluteError: Number(input.absoluteError),
      percentageError: Number(input.percentageError),
      withinRange: input.withinRange,
      evaluatedAt: input.evaluatedAt ? new Date(input.evaluatedAt) : new Date(),
    };
    this.evaluations.push(record);
    pred.status = 'EVALUATED';
    return record;
  }
}
