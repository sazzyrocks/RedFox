import { Router } from 'express';
import { z } from 'zod';
import { getRepository } from '../db';
import type { PortfolioRecord, TransactionRecord } from '../db/repository';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';
import { fetchOhlcv, getQuote, type QuoteSnapshot } from '../services/marketData';
import {
  computePortfolioState,
  validateTransactionLedger,
} from '../services/portfolioMath';
import { computePortfolioRisk } from '../services/riskMath';

const router = Router();
router.use(requireAuth);

const createTransactionSchema = z.object({
  ticker: z
    .string()
    .trim()
    .min(1, 'Ticker is required')
    .max(12)
    .transform((s) => s.toUpperCase()),
  side: z.enum(['BUY', 'SELL']),
  quantity: z.coerce.number().positive('Quantity must be greater than 0'),
  price: z.coerce.number().positive('Price must be greater than 0'),
  fees: z.coerce.number().min(0, 'Fees cannot be negative').optional().default(0),
  executedAt: z
    .string()
    .optional()
    .transform((val) => (val ? new Date(val) : new Date()))
    .refine((d) => !Number.isNaN(d.getTime()), 'Invalid executedAt date'),
  notes: z.string().max(500).optional().nullable(),
});

async function ensurePortfolio(userId: string): Promise<PortfolioRecord> {
  const repo = getRepository();
  let portfolio = await repo.findDefaultPortfolioByUserId(userId);
  if (!portfolio) {
    portfolio = await repo.createPortfolio(userId, 'RedFox Core Portfolio', 'USD');
  }
  return portfolio;
}

function serializeTransaction(tx: TransactionRecord) {
  return {
    id: tx.id,
    portfolioId: tx.portfolioId,
    ticker: tx.ticker,
    side: tx.side,
    quantity: tx.quantity,
    price: tx.price,
    fees: tx.fees,
    executedAt: tx.executedAt.toISOString(),
    notes: tx.notes,
    createdAt: tx.createdAt.toISOString(),
  };
}

router.get('/summary', async (req: AuthenticatedRequest, res, next) => {
  try {
    const repo = getRepository();
    const portfolio = await ensurePortfolio(req.user!.id);
    const txs = await repo.listTransactions(portfolio.id);

    const uniqueTickers = Array.from(new Set(txs.map((t) => t.ticker.toUpperCase())));
    const quotesEntries = await Promise.all(
      uniqueTickers.map(async (ticker) => [ticker, await getQuote(ticker)] as const)
    );
    const quoteMap = new Map<string, QuoteSnapshot>(quotesEntries);
    const currentPrices: Record<string, number> = {};
    for (const [ticker, quote] of quoteMap.entries()) {
      currentPrices[ticker] = quote.price;
    }

    const state = computePortfolioState(txs, currentPrices);

    let dayChange = 0;
    const enrichedHoldings = state.holdings.map((h) => {
      const q = quoteMap.get(h.ticker);
      const holdingDayChange = q ? q.change * h.quantity : 0;
      dayChange += holdingDayChange;
      return {
        ...h,
        name: q?.name ?? h.ticker,
        dayChangePercent: q?.changePercent ?? 0,
      };
    });

    const prevTotalValue = state.totalValue - dayChange;
    const dayChangePercent =
      prevTotalValue > 1e-8 ? Math.round((dayChange / prevTotalValue) * 10000) / 100 : 0;

    res.json({
      portfolioId: portfolio.id,
      name: portfolio.name,
      currency: portfolio.currency,
      totalValue: state.totalValue,
      totalCostBasis: state.totalCostBasis,
      unrealizedPnl: state.unrealizedPnl,
      unrealizedPnlPercent: state.unrealizedPnlPercent,
      realizedPnl: state.realizedPnl,
      totalPnl: state.totalPnl,
      dayChange: Math.round(dayChange * 100) / 100,
      dayChangePercent,
      holdingsCount: state.holdingsCount,
      holdings: enrichedHoldings,
      closedTickers: state.closedTickers,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/transactions', async (req: AuthenticatedRequest, res, next) => {
  try {
    const repo = getRepository();
    const portfolio = await ensurePortfolio(req.user!.id);
    const txs = await repo.listTransactions(portfolio.id);
    res.json({
      transactions: txs.map(serializeTransaction),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/transactions', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = createTransactionSchema.parse(req.body);
    const repo = getRepository();
    const portfolio = await ensurePortfolio(req.user!.id);
    const existing = await repo.listTransactions(portfolio.id);

    const candidate: TransactionRecord = {
      id: 'pending-validation',
      portfolioId: portfolio.id,
      ticker: body.ticker,
      side: body.side,
      quantity: body.quantity,
      price: body.price,
      fees: body.fees ?? 0,
      executedAt: body.executedAt,
      notes: body.notes ?? null,
      createdAt: new Date(),
    };

    // Throws OversellError (400) if selling more shares than held chronologically
    validateTransactionLedger([...existing, candidate]);

    const created = await repo.createTransaction({
      portfolioId: portfolio.id,
      ticker: body.ticker,
      side: body.side,
      quantity: body.quantity,
      price: body.price,
      fees: body.fees ?? 0,
      executedAt: body.executedAt,
      notes: body.notes ?? null,
    });

    res.status(201).json({
      transaction: serializeTransaction(created),
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/transactions/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const repo = getRepository();
    const portfolio = await ensurePortfolio(req.user!.id);
    const txId = req.params.id;
    const existing = await repo.listTransactions(portfolio.id);
    const target = existing.find((t) => t.id === txId);
    if (!target) {
      throw new HttpError(404, 'Transaction not found');
    }

    const remaining = existing.filter((t) => t.id !== txId);
    // Ensure deleting a BUY does not cause an oversell on remaining SELL trades
    validateTransactionLedger(remaining);

    const deleted = await repo.deleteTransaction(txId, portfolio.id);
    if (!deleted) {
      throw new HttpError(404, 'Transaction not found');
    }

    res.json({ deleted: true, id: txId });
  } catch (err) {
    next(err);
  }
});

router.get('/risk', async (req: AuthenticatedRequest, res, next) => {
  try {
    const repo = getRepository();
    const portfolio = await ensurePortfolio(req.user!.id);
    const txs = await repo.listTransactions(portfolio.id);

    const uniqueTickers = Array.from(new Set(txs.map((t) => t.ticker.toUpperCase())));
    const quotesEntries = await Promise.all(
      uniqueTickers.map(async (ticker) => [ticker, await getQuote(ticker)] as const)
    );
    const currentPrices: Record<string, number> = {};
    for (const [ticker, quote] of quotesEntries) {
      currentPrices[ticker] = quote.price;
    }

    const state = computePortfolioState(txs, currentPrices);
    const holdingTickers = state.holdings.map((h) => h.ticker);

    const [spyHistory, ...holdingHistories] = await Promise.all([
      fetchOhlcv('SPY', '1y'),
      ...holdingTickers.map((t) => fetchOhlcv(t, '1y')),
    ]);

    const closesByTicker: Record<string, number[]> = {};
    holdingTickers.forEach((ticker, idx) => {
      closesByTicker[ticker] = holdingHistories[idx].bars.map((b) => b.close);
    });

    const risk = computePortfolioRisk(
      state.holdings,
      closesByTicker,
      spyHistory.bars.map((b) => b.close)
    );

    res.json(risk);
  } catch (err) {
    next(err);
  }
});

export default router;
