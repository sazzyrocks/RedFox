import type { TransactionRecord } from '../db/repository';

export class OversellError extends Error {
  readonly statusCode = 400;
  readonly ticker: string;
  readonly requestedQuantity: number;
  readonly availableQuantity: number;

  constructor(ticker: string, requestedQuantity: number, availableQuantity: number) {
    super(
      `Cannot sell ${requestedQuantity} shares of ${ticker}: only ${availableQuantity.toFixed(
        4
      )} shares held.`
    );
    this.name = 'OversellError';
    this.ticker = ticker;
    this.requestedQuantity = requestedQuantity;
    this.availableQuantity = availableQuantity;
  }
}

export interface HoldingSummary {
  ticker: string;
  quantity: number;
  avgCostBasis: number;
  costBasis: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPnl: number;
  unrealizedPnlPercent: number;
  realizedPnl: number;
  weight: number; // percentage 0..100
}

export interface PortfolioSummaryResult {
  holdings: HoldingSummary[];
  closedTickers: Array<{ ticker: string; realizedPnl: number }>;
  totalValue: number;
  totalCostBasis: number;
  unrealizedPnl: number;
  unrealizedPnlPercent: number;
  realizedPnl: number;
  totalPnl: number;
  holdingsCount: number;
}

interface TickerPositionAccumulator {
  shares: number;
  totalCost: number;
  avgCost: number;
  realizedPnl: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function sortTransactionsChronologically(
  txs: TransactionRecord[]
): TransactionRecord[] {
  return [...txs].sort((a, b) => {
    const execDiff = new Date(a.executedAt).getTime() - new Date(b.executedAt).getTime();
    if (execDiff !== 0) return execDiff;
    const createdDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (createdDiff !== 0) return createdDiff;
    return a.id.localeCompare(b.id);
  });
}

export function computePortfolioState(
  transactions: TransactionRecord[],
  currentPrices: Record<string, number>
): PortfolioSummaryResult {
  const ordered = sortTransactionsChronologically(transactions);
  const accumulators = new Map<string, TickerPositionAccumulator>();

  for (const tx of ordered) {
    const ticker = tx.ticker.toUpperCase();
    const qty = Number(tx.quantity);
    const price = Number(tx.price);
    const fees = Number(tx.fees ?? 0);

    let acc = accumulators.get(ticker);
    if (!acc) {
      acc = { shares: 0, totalCost: 0, avgCost: 0, realizedPnl: 0 };
      accumulators.set(ticker, acc);
    }

    if (tx.side === 'BUY') {
      acc.totalCost += qty * price + fees;
      acc.shares += qty;
      acc.avgCost = acc.shares > 1e-9 ? acc.totalCost / acc.shares : 0;
    } else if (tx.side === 'SELL') {
      if (qty > acc.shares + 1e-8) {
        throw new OversellError(ticker, qty, Math.max(0, acc.shares));
      }
      const costRemoved = acc.avgCost * qty;
      const proceeds = qty * price - fees;
      acc.realizedPnl += proceeds - costRemoved;
      acc.shares = Math.max(0, acc.shares - qty);
      acc.totalCost = Math.max(0, acc.totalCost - costRemoved);
      if (acc.shares <= 1e-8) {
        acc.shares = 0;
        acc.totalCost = 0;
        acc.avgCost = 0;
      }
    }
  }

  const openHoldingsRaw: Array<Omit<HoldingSummary, 'weight'>> = [];
  const closedTickers: Array<{ ticker: string; realizedPnl: number }> = [];
  let totalMarketValue = 0;
  let totalCostBasis = 0;
  let totalRealizedPnl = 0;

  for (const [ticker, acc] of accumulators.entries()) {
    totalRealizedPnl += acc.realizedPnl;
    if (acc.shares > 1e-8) {
      const currentPrice = currentPrices[ticker] ?? acc.avgCost;
      const marketValue = acc.shares * currentPrice;
      const costBasis = acc.totalCost;
      const unrealizedPnl = marketValue - costBasis;
      const unrealizedPnlPercent =
        costBasis > 1e-8 ? (unrealizedPnl / costBasis) * 100 : 0;

      totalMarketValue += marketValue;
      totalCostBasis += costBasis;

      openHoldingsRaw.push({
        ticker,
        quantity: round4(acc.shares),
        avgCostBasis: round4(acc.avgCost),
        costBasis: round2(costBasis),
        currentPrice: round2(currentPrice),
        marketValue: round2(marketValue),
        unrealizedPnl: round2(unrealizedPnl),
        unrealizedPnlPercent: round2(unrealizedPnlPercent),
        realizedPnl: round2(acc.realizedPnl),
      });
    } else if (Math.abs(acc.realizedPnl) > 1e-6) {
      closedTickers.push({
        ticker,
        realizedPnl: round2(acc.realizedPnl),
      });
    }
  }

  const holdings: HoldingSummary[] = openHoldingsRaw
    .map((h) => ({
      ...h,
      weight: totalMarketValue > 0 ? round2((h.marketValue / totalMarketValue) * 100) : 0,
    }))
    .sort((a, b) => b.marketValue - a.marketValue);

  const unrealizedPnl = totalMarketValue - totalCostBasis;
  const unrealizedPnlPercent =
    totalCostBasis > 1e-8 ? (unrealizedPnl / totalCostBasis) * 100 : 0;

  return {
    holdings,
    closedTickers,
    totalValue: round2(totalMarketValue),
    totalCostBasis: round2(totalCostBasis),
    unrealizedPnl: round2(unrealizedPnl),
    unrealizedPnlPercent: round2(unrealizedPnlPercent),
    realizedPnl: round2(totalRealizedPnl),
    totalPnl: round2(unrealizedPnl + totalRealizedPnl),
    holdingsCount: holdings.length,
  };
}

export function validateTransactionLedger(transactions: TransactionRecord[]): void {
  computePortfolioState(transactions, {});
}
