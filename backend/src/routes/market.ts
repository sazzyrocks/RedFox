import { Router } from 'express';
import { z } from 'zod';
import {
  analyzeTicker,
  getMarketOverview,
  getQuote,
  searchTickers,
} from '../services/marketData';

const router = Router();

const periodSchema = z.enum(['1mo', '3mo', '6mo', '1y', '2y']).default('6mo');

router.get('/search', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const results = await searchTickers(q);
    res.json({ results });
  } catch (err) {
    next(err);
  }
});

router.get('/overview', async (_req, res, next) => {
  try {
    const quotes = await getMarketOverview();
    res.json({ quotes });
  } catch (err) {
    next(err);
  }
});

router.get('/quote/:ticker', async (req, res, next) => {
  try {
    const ticker = req.params.ticker.trim().toUpperCase();
    const quote = await getQuote(ticker);
    res.json(quote);
  } catch (err) {
    next(err);
  }
});

router.get('/analysis/:ticker', async (req, res, next) => {
  try {
    const ticker = req.params.ticker.trim().toUpperCase();
    const parsedPeriod = periodSchema.safeParse(req.query.period ?? '6mo');
    const period = parsedPeriod.success ? parsedPeriod.data : '6mo';
    const analysis = await analyzeTicker(ticker, period);
    res.json(analysis);
  } catch (err) {
    next(err);
  }
});

export default router;
