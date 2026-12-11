import { describe, expect, it } from 'vitest';
import type { TransactionRecord } from '../src/db/repository';
import {
  computePortfolioState,
  OversellError,
  validateTransactionLedger,
} from '../src/services/portfolioMath';

function makeTx(
  overrides: Partial<TransactionRecord> & Pick<TransactionRecord, 'ticker' | 'side' | 'quantity' | 'price'>
): TransactionRecord {
  return {
    id: overrides.id ?? Math.random().toString(36).slice(2),
    portfolioId: 'p1',
    ticker: overrides.ticker,
    side: overrides.side,
    quantity: overrides.quantity,
    price: overrides.price,
    fees: overrides.fees ?? 0,
    executedAt: overrides.executedAt ?? new Date('2026-01-01T12:00:00Z'),
    notes: null,
    createdAt: overrides.createdAt ?? new Date('2026-01-01T12:00:00Z'),
  };
}

describe('portfolioMath', () => {
  it('computes weighted-average cost basis, realized P&L, unrealized P&L, and weights', () => {
    const txs: TransactionRecord[] = [
      // Deliberately out of order to test chronological sorting
      makeTx({
        id: 't3',
        ticker: 'AAPL',
        side: 'SELL',
        quantity: 10,
        price: 150,
        fees: 5,
        executedAt: new Date('2026-02-01T10:00:00Z'),
      }),
      makeTx({
        id: 't1',
        ticker: 'AAPL',
        side: 'BUY',
        quantity: 10,
        price: 100,
        fees: 0,
        executedAt: new Date('2026-01-01T10:00:00Z'),
      }),
      makeTx({
        id: 't2',
        ticker: 'AAPL',
        side: 'BUY',
        quantity: 10,
        price: 120,
        fees: 0,
        executedAt: new Date('2026-01-15T10:00:00Z'),
      }),
      makeTx({
        id: 't4',
        ticker: 'MSFT',
        side: 'BUY',
        quantity: 5,
        price: 400,
        fees: 0,
        executedAt: new Date('2026-01-20T10:00:00Z'),
      }),
    ];

    const state = computePortfolioState(txs, { AAPL: 140, MSFT: 440 });

    // AAPL avg cost = (1000 + 1200) / 20 = 110. Sold 10 @ 150 - 5 fees => realized = 1495 - 1100 = 395
    // Remaining AAPL = 10 @ 110 costBasis = 1100, marketValue = 1400, unrealized = 300
    const aapl = state.holdings.find((h) => h.ticker === 'AAPL')!;
    expect(aapl.quantity).toBe(10);
    expect(aapl.avgCostBasis).toBe(110);
    expect(aapl.costBasis).toBe(1100);
    expect(aapl.marketValue).toBe(1400);
    expect(aapl.realizedPnl).toBe(395);
    expect(aapl.unrealizedPnl).toBe(300);

    // MSFT = 5 @ 400 => cost 2000, value 2200, unrealized 200
    expect(state.totalValue).toBe(3600);
    expect(state.totalCostBasis).toBe(3100);
    expect(state.unrealizedPnl).toBe(500);
    expect(state.realizedPnl).toBe(395);
    expect(state.totalPnl).toBe(895);

    const totalWeight = state.holdings.reduce((s, h) => s + h.weight, 0);
    expect(totalWeight).toBeCloseTo(100, 1);
  });

  it('tracks closed positions realized P&L without keeping zero-share holdings', () => {
    const txs: TransactionRecord[] = [
      makeTx({
        ticker: 'XOM',
        side: 'BUY',
        quantity: 10,
        price: 100,
        executedAt: new Date('2026-01-01T10:00:00Z'),
      }),
      makeTx({
        ticker: 'XOM',
        side: 'SELL',
        quantity: 10,
        price: 115,
        executedAt: new Date('2026-01-10T10:00:00Z'),
      }),
    ];

    const state = computePortfolioState(txs, { XOM: 120 });
    expect(state.holdings).toHaveLength(0);
    expect(state.closedTickers).toEqual([{ ticker: 'XOM', realizedPnl: 150 }]);
    expect(state.realizedPnl).toBe(150);
  });

  it('throws OversellError when selling more shares than held', () => {
    const txs: TransactionRecord[] = [
      makeTx({
        ticker: 'NVDA',
        side: 'BUY',
        quantity: 5,
        price: 120,
        executedAt: new Date('2026-01-01T10:00:00Z'),
      }),
      makeTx({
        ticker: 'NVDA',
        side: 'SELL',
        quantity: 6,
        price: 130,
        executedAt: new Date('2026-01-05T10:00:00Z'),
      }),
    ];

    expect(() => validateTransactionLedger(txs)).toThrow(OversellError);
  });
});
