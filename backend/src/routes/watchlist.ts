import { Router } from 'express';
import { z } from 'zod';
import { getRepository } from '../db';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth';
import { getQuote } from '../services/marketData';

const router = Router();
router.use(requireAuth);

const addWatchlistSchema = z.object({
  ticker: z
    .string()
    .trim()
    .min(1, 'Ticker is required')
    .max(12)
    .transform((s) => s.toUpperCase()),
});

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const repo = getRepository();
    const items = await repo.listWatchlist(req.user!.id);
    const enriched = await Promise.all(
      items.map(async (item) => ({
        id: item.id,
        ticker: item.ticker,
        addedAt: item.addedAt.toISOString(),
        quote: await getQuote(item.ticker),
      }))
    );
    res.json({ items: enriched });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = addWatchlistSchema.parse(req.body);
    const repo = getRepository();
    const item = await repo.addWatchlistItem(req.user!.id, body.ticker);
    const quote = await getQuote(item.ticker);
    res.status(201).json({
      item: {
        id: item.id,
        ticker: item.ticker,
        addedAt: item.addedAt.toISOString(),
        quote,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:ticker', async (req: AuthenticatedRequest, res, next) => {
  try {
    const ticker = req.params.ticker.trim().toUpperCase();
    const repo = getRepository();
    const removed = await repo.removeWatchlistItem(req.user!.id, ticker);
    res.json({
      removed,
      deleted: removed,
      ticker,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
