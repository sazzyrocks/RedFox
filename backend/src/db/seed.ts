import bcrypt from 'bcryptjs';
import { closeDatabase, initDatabase } from './index';
import type { IDatabaseRepository, ModelName } from './repository';
import { runMigrations } from './migrate';

export const DEMO_EMAIL = 'demo@redfox.ai';
export const DEMO_PASSWORD = 'RedFoxDemo!2026';

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function daysAhead(days: number): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

export async function seedDatabase(repo: IDatabaseRepository): Promise<void> {
  let demoUser = await repo.findUserByEmail(DEMO_EMAIL);
  if (!demoUser) {
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    demoUser = await repo.createUser({
      email: DEMO_EMAIL,
      passwordHash,
      name: 'RedFox Demo Analyst',
      role: 'demo',
    });
  }

  let portfolio = await repo.findDefaultPortfolioByUserId(demoUser.id);
  if (!portfolio) {
    portfolio = await repo.createPortfolio(demoUser.id, 'RedFox Core Portfolio', 'USD');
  }

  const existingTx = await repo.listTransactions(portfolio.id);
  if (existingTx.length === 0) {
    const trades: Array<{
      ticker: string;
      side: 'BUY' | 'SELL';
      quantity: number;
      price: number;
      fees: number;
      executedAt: Date;
      notes: string;
    }> = [
      {
        ticker: 'SPY',
        side: 'BUY',
        quantity: 20,
        price: 528.4,
        fees: 1.5,
        executedAt: daysAgo(140),
        notes: 'Core S&P 500 market benchmark allocation',
      },
      {
        ticker: 'AAPL',
        side: 'BUY',
        quantity: 35,
        price: 196.2,
        fees: 1.25,
        executedAt: daysAgo(125),
        notes: 'Initial Apple hardware & services position',
      },
      {
        ticker: 'NVDA',
        side: 'BUY',
        quantity: 45,
        price: 108.5,
        fees: 1.5,
        executedAt: daysAgo(110),
        notes: 'AI compute & datacenter secular allocation',
      },
      {
        ticker: 'MSFT',
        side: 'BUY',
        quantity: 18,
        price: 412.0,
        fees: 1.25,
        executedAt: daysAgo(95),
        notes: 'Enterprise cloud & copilot thesis',
      },
      {
        ticker: 'JPM',
        side: 'BUY',
        quantity: 28,
        price: 204.6,
        fees: 1.25,
        executedAt: daysAgo(82),
        notes: 'Financials diversification & net interest income',
      },
      {
        ticker: 'XOM',
        side: 'BUY',
        quantity: 42,
        price: 112.4,
        fees: 1.25,
        executedAt: daysAgo(70),
        notes: 'Energy hedge & dividend cashflow',
      },
      {
        ticker: 'NVDA',
        side: 'BUY',
        quantity: 15,
        price: 119.8,
        fees: 1.0,
        executedAt: daysAgo(55),
        notes: 'Scaled into earnings momentum',
      },
      {
        ticker: 'NVDA',
        side: 'SELL',
        quantity: 18,
        price: 136.4,
        fees: 1.25,
        executedAt: daysAgo(32),
        notes: 'Partial profit-taking after breakout',
      },
      {
        ticker: 'AAPL',
        side: 'SELL',
        quantity: 10,
        price: 221.75,
        fees: 1.0,
        executedAt: daysAgo(21),
        notes: 'Trimmed overweight tech exposure',
      },
      {
        ticker: 'XOM',
        side: 'SELL',
        quantity: 12,
        price: 119.1,
        fees: 1.0,
        executedAt: daysAgo(14),
        notes: 'Rebalanced energy slice',
      },
      {
        ticker: 'MSFT',
        side: 'BUY',
        quantity: 6,
        price: 424.5,
        fees: 1.0,
        executedAt: daysAgo(9),
        notes: 'Added on pullback to 50-day SMA',
      },
    ];

    for (const trade of trades) {
      await repo.createTransaction({
        portfolioId: portfolio.id,
        ...trade,
      });
    }
  }

  const existingWatchlist = await repo.listWatchlist(demoUser.id);
  if (existingWatchlist.length === 0) {
    for (const ticker of ['AAPL', 'NVDA', 'MSFT', 'SPY', 'JPM', 'XOM', 'TSLA']) {
      await repo.addWatchlistItem(demoUser.id, ticker);
    }
  }

  const existingPredictions = await repo.listPredictions({ userId: demoUser.id });
  if (existingPredictions.length === 0) {
    const historicalCases: Array<{
      ticker: string;
      model: ModelName;
      horizonDays: number;
      direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
      confidence: number;
      basePrice: number;
      low: number;
      median: number;
      high: number;
      actualClose: number;
      outOfSampleAccuracy: number;
      daysCreatedAgo: number;
      feature: string;
    }> = [
      {
        ticker: 'NVDA',
        model: 'ensemble',
        horizonDays: 5,
        direction: 'BULLISH',
        confidence: 0.78,
        basePrice: 124.2,
        low: 123.5,
        median: 129.4,
        high: 134.8,
        actualClose: 130.1,
        outOfSampleAccuracy: 0.74,
        daysCreatedAgo: 35,
        feature: 'MACD Histogram Crossover',
      },
      {
        ticker: 'AAPL',
        model: 'ensemble',
        horizonDays: 5,
        direction: 'BULLISH',
        confidence: 0.72,
        basePrice: 215.4,
        low: 214.0,
        median: 219.6,
        high: 224.2,
        actualClose: 221.3,
        outOfSampleAccuracy: 0.74,
        daysCreatedAgo: 28,
        feature: '20/50 SMA Golden Alignment',
      },
      {
        ticker: 'MSFT',
        model: 'xgboost',
        horizonDays: 5,
        direction: 'BULLISH',
        confidence: 0.71,
        basePrice: 418.0,
        low: 416.2,
        median: 425.5,
        high: 433.0,
        actualClose: 427.1,
        outOfSampleAccuracy: 0.71,
        daysCreatedAgo: 24,
        feature: 'RSI(14) Bullish Momentum',
      },
      {
        ticker: 'XOM',
        model: 'xgboost',
        horizonDays: 5,
        direction: 'BEARISH',
        confidence: 0.64,
        basePrice: 121.5,
        low: 116.4,
        median: 119.2,
        high: 122.1,
        actualClose: 122.8,
        outOfSampleAccuracy: 0.71,
        daysCreatedAgo: 20,
        feature: 'Bollinger Upper Band Rejection',
      },
      {
        ticker: 'JPM',
        model: 'pytorch',
        horizonDays: 1,
        direction: 'BULLISH',
        confidence: 0.69,
        basePrice: 214.2,
        low: 213.0,
        median: 216.1,
        high: 218.9,
        actualClose: 216.8,
        outOfSampleAccuracy: 0.68,
        daysCreatedAgo: 18,
        feature: 'EMA(12/26) Trend Slope',
      },
      {
        ticker: 'SPY',
        model: 'pytorch',
        horizonDays: 5,
        direction: 'BULLISH',
        confidence: 0.66,
        basePrice: 554.0,
        low: 551.5,
        median: 559.2,
        high: 565.0,
        actualClose: 552.1,
        outOfSampleAccuracy: 0.68,
        daysCreatedAgo: 15,
        feature: 'ATR(14) Volatility Compression',
      },
      {
        ticker: 'AAPL',
        model: 'sklearn',
        horizonDays: 1,
        direction: 'NEUTRAL',
        confidence: 0.58,
        basePrice: 222.1,
        low: 219.5,
        median: 222.4,
        high: 225.1,
        actualClose: 223.0,
        outOfSampleAccuracy: 0.63,
        daysCreatedAgo: 12,
        feature: 'Mean-Reversion Z-Score',
      },
      {
        ticker: 'NVDA',
        model: 'sklearn',
        horizonDays: 5,
        direction: 'BEARISH',
        confidence: 0.61,
        basePrice: 136.5,
        low: 129.0,
        median: 133.1,
        high: 137.4,
        actualClose: 134.0,
        outOfSampleAccuracy: 0.63,
        daysCreatedAgo: 10,
        feature: 'RSI(14) Overbought Pullback',
      },
    ];

    for (const item of historicalCases) {
      const createdAt = daysAgo(item.daysCreatedAgo);
      const targetDate = daysAgo(Math.max(1, item.daysCreatedAgo - item.horizonDays));
      const pred = await repo.createPrediction({
        userId: demoUser.id,
        ticker: item.ticker,
        model: item.model,
        horizonDays: item.horizonDays,
        mode: 'technical_baseline_stub',
        direction: item.direction,
        confidence: item.confidence,
        basePrice: item.basePrice,
        predictedLow: item.low,
        predictedMedian: item.median,
        predictedHigh: item.high,
        featureDrivers: [
          {
            feature: item.feature,
            impact: 0.38,
            value: 'Active signal',
            direction: item.direction,
          },
          {
            feature: 'ATR(14) Volatility Envelope',
            impact: 0.24,
            value: 'Moderate',
            direction: 'NEUTRAL',
          },
        ],
        outOfSampleAccuracy: item.outOfSampleAccuracy,
        status: 'PENDING',
        targetDate,
        createdAt,
      });

      const pctMove = (item.actualClose - item.basePrice) / item.basePrice;
      const actualDirection =
        pctMove > 0.0025 ? 'BULLISH' : pctMove < -0.0025 ? 'BEARISH' : 'NEUTRAL';
      const directionCorrect = actualDirection === item.direction;
      const absoluteError = Math.abs(item.actualClose - item.median);
      const percentageError =
        item.actualClose > 0 ? (absoluteError / item.actualClose) * 100 : 0;
      const withinRange = item.actualClose >= item.low && item.actualClose <= item.high;

      await repo.recordEvaluation({
        predictionId: pred.id,
        actualClose: item.actualClose,
        actualDirection,
        directionCorrect,
        absoluteError,
        percentageError,
        withinRange,
        evaluatedAt: targetDate,
      });
    }

    // Due pending predictions ready for immediate evaluation via POST /api/predictions/evaluate
    await repo.createPrediction({
      userId: demoUser.id,
      ticker: 'NVDA',
      model: 'ensemble',
      horizonDays: 5,
      mode: 'technical_baseline_stub',
      direction: 'BULLISH',
      confidence: 0.76,
      basePrice: 132.4,
      predictedLow: 129.8,
      predictedMedian: 136.9,
      predictedHigh: 142.5,
      featureDrivers: [
        { feature: 'EMA(12/26) Spread', impact: 0.41, value: '+1.84%', direction: 'BULLISH' },
        { feature: 'RSI(14)', impact: 0.29, value: '61.2', direction: 'BULLISH' },
      ],
      outOfSampleAccuracy: 0.74,
      status: 'PENDING',
      targetDate: daysAgo(1),
      createdAt: daysAgo(6),
    });

    await repo.createPrediction({
      userId: demoUser.id,
      ticker: 'SPY',
      model: 'xgboost',
      horizonDays: 1,
      mode: 'technical_baseline_stub',
      direction: 'BULLISH',
      confidence: 0.67,
      basePrice: 561.2,
      predictedLow: 557.5,
      predictedMedian: 564.8,
      predictedHigh: 571.0,
      featureDrivers: [
        { feature: 'Trend Regime Score', impact: 0.35, value: '+64', direction: 'BULLISH' },
        { feature: 'Bollinger Position', impact: 0.22, value: '0.68', direction: 'BULLISH' },
      ],
      outOfSampleAccuracy: 0.71,
      status: 'PENDING',
      targetDate: daysAgo(1),
      createdAt: daysAgo(2),
    });

    // Future pending predictions
    await repo.createPrediction({
      userId: demoUser.id,
      ticker: 'AAPL',
      model: 'ensemble',
      horizonDays: 5,
      mode: 'technical_baseline_stub',
      direction: 'BULLISH',
      confidence: 0.74,
      basePrice: 224.5,
      predictedLow: 220.4,
      predictedMedian: 229.8,
      predictedHigh: 237.6,
      featureDrivers: [
        { feature: 'SMA(20) Momentum', impact: 0.39, value: 'Above +2.1%', direction: 'BULLISH' },
        { feature: 'MACD Histogram', impact: 0.28, value: '+0.42', direction: 'BULLISH' },
      ],
      outOfSampleAccuracy: 0.74,
      status: 'PENDING',
      targetDate: daysAhead(5),
      createdAt: new Date(),
    });

    await repo.createPrediction({
      userId: demoUser.id,
      ticker: 'MSFT',
      model: 'pytorch',
      horizonDays: 20,
      mode: 'technical_baseline_stub',
      direction: 'BULLISH',
      confidence: 0.7,
      basePrice: 426.8,
      predictedLow: 415.0,
      predictedMedian: 441.5,
      predictedHigh: 462.0,
      featureDrivers: [
        { feature: '200-Day SMA Trend', impact: 0.44, value: 'Uptrend', direction: 'BULLISH' },
        { feature: 'ATR(14)', impact: 0.21, value: '7.42', direction: 'NEUTRAL' },
      ],
      outOfSampleAccuracy: 0.68,
      status: 'PENDING',
      targetDate: daysAhead(20),
      createdAt: new Date(),
    });
  }
}

if (require.main === module) {
  (async () => {
    const repo = await initDatabase();
    if (repo.kind === 'postgres') {
      await runMigrations();
    }
    await seedDatabase(repo);
    console.log(`[db] Seed completed using ${repo.kind} repository.`);
    await closeDatabase();
  })().catch((err) => {
    console.error('[db] Seed failed:', err);
    process.exit(1);
  });
}
