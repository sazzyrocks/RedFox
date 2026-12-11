import { describe, expect, it } from 'vitest';
import type { HoldingSummary } from '../src/services/portfolioMath';
import {
  computeAnnualizedReturn,
  computeAnnualizedVolatility,
  computeBeta,
  computeCorrelationMatrix,
  computeDailyReturns,
  computeHHIDiversificationScore,
  computeHistoricalVaR,
  computeMaxDrawdown,
  computePortfolioRisk,
  computeSharpeRatio,
  computeSortinoRatio,
} from '../src/services/riskMath';

describe('riskMath', () => {
  it('computes max drawdown accurately on a known equity trajectory', () => {
    // Prices: 100 -> 120 -> 90 (-25% from peak 120) -> 110
    const closes = [100, 120, 90, 110];
    const returns = computeDailyReturns(closes);
    const maxDd = computeMaxDrawdown(returns);
    expect(maxDd).toBeCloseTo(0.25, 4);
  });

  it('computes beta = 1 for identical returns and beta = 2 for 2x leveraged series', () => {
    const bench = [0.01, -0.02, 0.015, -0.005, 0.02, -0.01];
    const leveraged = bench.map((r) => r * 2);

    expect(computeBeta(bench, bench)).toBeCloseTo(1, 6);
    expect(computeBeta(leveraged, bench)).toBeCloseTo(2, 6);
  });

  it('computes HHI diversification score from 0 (concentrated) to higher for equal weights', () => {
    expect(computeHHIDiversificationScore([1]).score).toBe(0);
    // 4 equal holdings: HHI = 4 * 0.25^2 = 0.25 => score = 75
    const fourEqual = computeHHIDiversificationScore([0.25, 0.25, 0.25, 0.25]);
    expect(fourEqual.hhi).toBeCloseTo(0.25, 4);
    expect(fourEqual.score).toBeCloseTo(75, 2);
  });

  it('computes Sharpe, Sortino, VaR, volatility, and NxN correlation matrix', () => {
    const upSeries = [0.005, 0.008, -0.002, 0.006, 0.004, -0.001, 0.007, 0.003];
    const downMirror = upSeries.map((r) => -r);

    expect(computeAnnualizedReturn(upSeries)).toBeGreaterThan(0);
    expect(computeAnnualizedVolatility(upSeries)).toBeGreaterThan(0);
    expect(computeSharpeRatio(upSeries, 0.04)).toBeGreaterThan(0);
    expect(computeSortinoRatio(upSeries, 0.04)).toBeGreaterThan(0);
    expect(computeHistoricalVaR(upSeries, 0.95)).toBeGreaterThanOrEqual(0);

    const corr = computeCorrelationMatrix(['A', 'B'], {
      A: upSeries,
      B: downMirror,
    });
    expect(corr.matrix[0][0]).toBe(1);
    expect(corr.matrix[1][1]).toBe(1);
    expect(corr.matrix[0][1]).toBeCloseTo(-1, 4);
    expect(corr.matrix[1][0]).toBeCloseTo(-1, 4);
  });

  it('computes full portfolio risk summary cleanly', () => {
    const holdings: HoldingSummary[] = [
      {
        ticker: 'AAPL',
        quantity: 10,
        avgCostBasis: 180,
        costBasis: 1800,
        currentPrice: 200,
        marketValue: 2000,
        unrealizedPnl: 200,
        unrealizedPnlPercent: 11.11,
        realizedPnl: 0,
        weight: 50,
      },
      {
        ticker: 'JPM',
        quantity: 10,
        avgCostBasis: 190,
        costBasis: 1900,
        currentPrice: 200,
        marketValue: 2000,
        unrealizedPnl: 100,
        unrealizedPnlPercent: 5.26,
        realizedPnl: 0,
        weight: 50,
      },
    ];

    const aaplCloses = Array.from({ length: 60 }, (_, i) => 180 + i * 0.4 + Math.sin(i) * 1.5);
    const jpmCloses = Array.from({ length: 60 }, (_, i) => 190 + i * 0.25 + Math.cos(i) * 1.2);
    const spyCloses = Array.from({ length: 60 }, (_, i) => 500 + i * 0.6 + Math.sin(i) * 2.0);

    const risk = computePortfolioRisk(
      holdings,
      { AAPL: aaplCloses, JPM: jpmCloses },
      spyCloses
    );

    expect(risk.diversificationScore).toBeCloseTo(50, 1);
    expect(risk.holdingWeights).toHaveLength(2);
    expect(risk.correlationMatrix.tickers).toEqual(['AAPL', 'JPM']);
    expect(risk.correlationMatrix.matrix).toHaveLength(2);
    expect(Number.isFinite(risk.sharpeRatio)).toBe(true);
    expect(Number.isFinite(risk.betaVsSpy)).toBe(true);
  });
});
