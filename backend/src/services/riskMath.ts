import type { HoldingSummary } from './portfolioMath';

export interface HoldingRiskItem {
  ticker: string;
  weight: number; // percentage 0..100
  annualizedVolatility: number; // percentage
  beta: number;
  riskContribution: number; // percentage of portfolio volatility budget
}

export interface CorrelationMatrix {
  tickers: string[];
  matrix: number[][];
}

export interface PortfolioRiskResult {
  annualizedReturn: number; // percentage
  annualizedVolatility: number; // percentage
  sharpeRatio: number;
  sortinoRatio: number;
  maxDrawdown: number; // percentage (positive magnitude)
  var95: number; // percentage daily 95% Historical VaR (positive loss magnitude)
  betaVsSpy: number;
  diversificationScore: number; // 0..100 HHI-derived score
  hhi: number; // 0..1
  holdingWeights: HoldingRiskItem[];
  correlationMatrix: CorrelationMatrix;
}

const TRADING_DAYS_PER_YEAR = 252;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function computeDailyReturns(closes: number[]): number[] {
  if (closes.length < 2) return [];
  const returns: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const prev = closes[i - 1];
    const curr = closes[i];
    if (prev > 0) {
      returns.push((curr - prev) / prev);
    } else {
      returns.push(0);
    }
  }
  return returns;
}

export function computeMean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

export function computeSampleStdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = computeMean(values);
  const sqDiffSum = values.reduce((sum, v) => sum + (v - mean) ** 2, 0);
  return Math.sqrt(sqDiffSum / (values.length - 1));
}

export function computeAnnualizedReturn(dailyReturns: number[]): number {
  if (dailyReturns.length === 0) return 0;
  return computeMean(dailyReturns) * TRADING_DAYS_PER_YEAR;
}

export function computeAnnualizedVolatility(dailyReturns: number[]): number {
  if (dailyReturns.length < 2) return 0;
  return computeSampleStdDev(dailyReturns) * Math.sqrt(TRADING_DAYS_PER_YEAR);
}

export function computeSharpeRatio(
  dailyReturns: number[],
  riskFreeRate = 0.04
): number {
  if (dailyReturns.length < 2) return 0;
  const annReturn = computeAnnualizedReturn(dailyReturns);
  const annVol = computeAnnualizedVolatility(dailyReturns);
  if (annVol <= 1e-9) return 0;
  return (annReturn - riskFreeRate) / annVol;
}

export function computeSortinoRatio(
  dailyReturns: number[],
  riskFreeRate = 0.04
): number {
  if (dailyReturns.length < 2) return 0;
  const dailyRf = riskFreeRate / TRADING_DAYS_PER_YEAR;
  const annReturn = computeAnnualizedReturn(dailyReturns);
  const downsideSqSum = dailyReturns.reduce((sum, r) => {
    const diff = r - dailyRf;
    return diff < 0 ? sum + diff * diff : sum;
  }, 0);
  const downsideDev =
    Math.sqrt(downsideSqSum / dailyReturns.length) * Math.sqrt(TRADING_DAYS_PER_YEAR);
  if (downsideDev <= 1e-9) return annReturn > riskFreeRate ? 10 : 0;
  return (annReturn - riskFreeRate) / downsideDev;
}

export function computeMaxDrawdown(dailyReturns: number[]): number {
  if (dailyReturns.length === 0) return 0;
  let equity = 1;
  let peak = 1;
  let maxDd = 0;

  for (const r of dailyReturns) {
    equity *= 1 + r;
    if (equity > peak) {
      peak = equity;
    }
    const drawdown = peak > 0 ? (peak - equity) / peak : 0;
    if (drawdown > maxDd) {
      maxDd = drawdown;
    }
  }
  return maxDd;
}

export function computeHistoricalVaR(
  dailyReturns: number[],
  confidence = 0.95
): number {
  if (dailyReturns.length === 0) return 0;
  const sorted = [...dailyReturns].sort((a, b) => a - b);
  const alpha = Math.max(0, Math.min(1, 1 - confidence));
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.floor(alpha * sorted.length))
  );
  return Math.max(0, -sorted[index]);
}

export function computeBeta(
  portfolioReturns: number[],
  benchmarkReturns: number[]
): number {
  const n = Math.min(portfolioReturns.length, benchmarkReturns.length);
  if (n < 2) return 1;

  const pSlice = portfolioReturns.slice(-n);
  const bSlice = benchmarkReturns.slice(-n);
  const pMean = computeMean(pSlice);
  const bMean = computeMean(bSlice);

  let covariance = 0;
  let bVariance = 0;
  for (let i = 0; i < n; i++) {
    const pDiff = pSlice[i] - pMean;
    const bDiff = bSlice[i] - bMean;
    covariance += pDiff * bDiff;
    bVariance += bDiff * bDiff;
  }

  if (bVariance <= 1e-12) return 1;
  return covariance / bVariance;
}

export function computeHHIDiversificationScore(normalizedWeights: number[]): {
  hhi: number;
  score: number;
} {
  const positiveWeights = normalizedWeights.filter((w) => w > 0);
  if (positiveWeights.length === 0) {
    return { hhi: 0, score: 0 };
  }
  const sum = positiveWeights.reduce((acc, w) => acc + w, 0);
  const hhi = positiveWeights.reduce((acc, w) => {
    const norm = sum > 0 ? w / sum : 0;
    return acc + norm * norm;
  }, 0);
  const score = Math.max(0, Math.min(100, (1 - hhi) * 100));
  return { hhi: round4(hhi), score: round2(score) };
}

export function computePearsonCorrelation(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 2) return 0;
  const aSlice = a.slice(-n);
  const bSlice = b.slice(-n);
  const aMean = computeMean(aSlice);
  const bMean = computeMean(bSlice);

  let cov = 0;
  let aSq = 0;
  let bSq = 0;
  for (let i = 0; i < n; i++) {
    const ad = aSlice[i] - aMean;
    const bd = bSlice[i] - bMean;
    cov += ad * bd;
    aSq += ad * ad;
    bSq += bd * bd;
  }

  const denom = Math.sqrt(aSq * bSq);
  if (denom <= 1e-12) return 0;
  return Math.max(-1, Math.min(1, cov / denom));
}

export function computeCorrelationMatrix(
  tickers: string[],
  returnsByTicker: Record<string, number[]>
): CorrelationMatrix {
  const matrix: number[][] = tickers.map((rowTicker, i) =>
    tickers.map((colTicker, j) => {
      if (i === j) return 1;
      const rA = returnsByTicker[rowTicker] ?? [];
      const rB = returnsByTicker[colTicker] ?? [];
      return round4(computePearsonCorrelation(rA, rB));
    })
  );
  return { tickers, matrix };
}

export function computePortfolioRisk(
  holdings: HoldingSummary[],
  closesByTicker: Record<string, number[]>,
  spyCloses: number[]
): PortfolioRiskResult {
  if (holdings.length === 0) {
    return {
      annualizedReturn: 0,
      annualizedVolatility: 0,
      sharpeRatio: 0,
      sortinoRatio: 0,
      maxDrawdown: 0,
      var95: 0,
      betaVsSpy: 0,
      diversificationScore: 0,
      hhi: 0,
      holdingWeights: [],
      correlationMatrix: { tickers: [], matrix: [] },
    };
  }

  const tickers = holdings.map((h) => h.ticker);
  const totalValue = holdings.reduce((s, h) => s + Math.max(0, h.marketValue), 0);
  const weights = holdings.map((h) =>
    totalValue > 0 ? Math.max(0, h.marketValue) / totalValue : 1 / holdings.length
  );

  const returnsByTicker: Record<string, number[]> = {};
  let minLen = Number.POSITIVE_INFINITY;
  for (const ticker of tickers) {
    const ret = computeDailyReturns(closesByTicker[ticker] ?? []);
    returnsByTicker[ticker] = ret;
    if (ret.length > 0) {
      minLen = Math.min(minLen, ret.length);
    }
  }

  const spyReturns = computeDailyReturns(spyCloses);
  if (spyReturns.length > 0) {
    minLen = Math.min(minLen, spyReturns.length);
  }
  if (!Number.isFinite(minLen) || minLen <= 0) {
    minLen = 0;
  }

  const portfolioReturns: number[] = [];
  for (let dayIdx = 0; dayIdx < minLen; dayIdx++) {
    let dayReturn = 0;
    for (let tIdx = 0; tIdx < tickers.length; tIdx++) {
      const series = returnsByTicker[tickers[tIdx]];
      const alignedIdx = series.length - minLen + dayIdx;
      dayReturn += weights[tIdx] * (series[alignedIdx] ?? 0);
    }
    portfolioReturns.push(dayReturn);
  }

  const annReturn = computeAnnualizedReturn(portfolioReturns);
  const annVol = computeAnnualizedVolatility(portfolioReturns);
  const sharpe = computeSharpeRatio(portfolioReturns);
  const sortino = computeSortinoRatio(portfolioReturns);
  const maxDd = computeMaxDrawdown(portfolioReturns);
  const var95 = computeHistoricalVaR(portfolioReturns, 0.95);
  const beta = computeBeta(portfolioReturns, spyReturns);
  const { hhi, score: diversificationScore } = computeHHIDiversificationScore(weights);

  // Per-holding standalone risk & weighted contribution
  const rawStandalone = holdings.map((h, idx) => {
    const r = returnsByTicker[h.ticker] ?? [];
    const vol = computeAnnualizedVolatility(r);
    const b = computeBeta(r, spyReturns);
    const weightedVol = weights[idx] * vol;
    return { h, vol, b, weightedVol, weightPct: round2(weights[idx] * 100) };
  });
  const sumWeightedVol = rawStandalone.reduce((s, x) => s + x.weightedVol, 0);

  const holdingWeights: HoldingRiskItem[] = rawStandalone.map((item) => ({
    ticker: item.h.ticker,
    weight: item.weightPct,
    annualizedVolatility: round2(item.vol * 100),
    beta: round2(item.b),
    riskContribution:
      sumWeightedVol > 1e-9 ? round2((item.weightedVol / sumWeightedVol) * 100) : item.weightPct,
  }));

  const correlationMatrix = computeCorrelationMatrix(tickers, returnsByTicker);

  return {
    annualizedReturn: round2(annReturn * 100),
    annualizedVolatility: round2(annVol * 100),
    sharpeRatio: round2(sharpe),
    sortinoRatio: round2(sortino),
    maxDrawdown: round2(maxDd * 100),
    var95: round2(var95 * 100),
    betaVsSpy: round2(beta),
    diversificationScore,
    hhi,
    holdingWeights,
    correlationMatrix,
  };
}
