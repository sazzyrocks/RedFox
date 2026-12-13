import { config } from '../config';
import { cache } from './cache';

export interface OhlcvBar {
  time: string; // YYYY-MM-DD
  timestamp: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TickerMetadata {
  ticker: string;
  name: string;
  sector: string;
  exchange: string;
  basePrice: number;
  annualDrift: number;
  annualVol: number;
}

export type MarketDataSource = 'finnhub' | 'yfinance' | 'synthetic_fallback';

export interface QuoteSnapshot {
  ticker: string;
  name: string;
  sector: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  source: MarketDataSource;
  updatedAt: string;
}

export type TrendRegime =
  | 'STRONG_BULLISH'
  | 'BULLISH'
  | 'NEUTRAL'
  | 'BEARISH'
  | 'STRONG_BEARISH';

export interface TrendAnalysis {
  regime: TrendRegime;
  score: number; // -100 to +100
  signals: string[];
}

export interface IndicatorPoint {
  time: string;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  ema12: number | null;
  ema26: number | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHistogram: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
  atr14: number | null;
}

export interface MarketAnalysisResult {
  ticker: string;
  name: string;
  sector: string;
  period: string;
  source: MarketDataSource;
  quote: QuoteSnapshot;
  candles: OhlcvBar[];
  indicators: IndicatorPoint[];
  latestIndicators: {
    rsi14: number | null;
    macd: number | null;
    macdSignal: number | null;
    macdHistogram: number | null;
    sma20: number | null;
    sma50: number | null;
    sma200: number | null;
    ema12: number | null;
    ema26: number | null;
    bbUpper: number | null;
    bbMiddle: number | null;
    bbLower: number | null;
    atr14: number | null;
  };
  trend: TrendAnalysis;
}

export const TICKER_UNIVERSE: Record<string, TickerMetadata> = {
  SPY: {
    ticker: 'SPY',
    name: 'SPDR S&P 500 ETF Trust',
    sector: 'Index ETF',
    exchange: 'NYSE Arca',
    basePrice: 572.4,
    annualDrift: 0.11,
    annualVol: 0.14,
  },
  QQQ: {
    ticker: 'QQQ',
    name: 'Invesco QQQ Trust',
    sector: 'Index ETF',
    exchange: 'NASDAQ',
    basePrice: 494.8,
    annualDrift: 0.15,
    annualVol: 0.19,
  },
  DIA: {
    ticker: 'DIA',
    name: 'SPDR Dow Jones Industrial Average ETF',
    sector: 'Index ETF',
    exchange: 'NYSE Arca',
    basePrice: 426.3,
    annualDrift: 0.09,
    annualVol: 0.13,
  },
  AAPL: {
    ticker: 'AAPL',
    name: 'Apple Inc.',
    sector: 'Technology',
    exchange: 'NASDAQ',
    basePrice: 226.8,
    annualDrift: 0.16,
    annualVol: 0.23,
  },
  NVDA: {
    ticker: 'NVDA',
    name: 'NVIDIA Corporation',
    sector: 'Semiconductors',
    exchange: 'NASDAQ',
    basePrice: 138.4,
    annualDrift: 0.28,
    annualVol: 0.42,
  },
  MSFT: {
    ticker: 'MSFT',
    name: 'Microsoft Corporation',
    sector: 'Technology',
    exchange: 'NASDAQ',
    basePrice: 429.6,
    annualDrift: 0.17,
    annualVol: 0.22,
  },
  JPM: {
    ticker: 'JPM',
    name: 'JPMorgan Chase & Co.',
    sector: 'Financials',
    exchange: 'NYSE',
    basePrice: 224.5,
    annualDrift: 0.13,
    annualVol: 0.2,
  },
  XOM: {
    ticker: 'XOM',
    name: 'Exxon Mobil Corporation',
    sector: 'Energy',
    exchange: 'NYSE',
    basePrice: 118.9,
    annualDrift: 0.08,
    annualVol: 0.21,
  },
  TSLA: {
    ticker: 'TSLA',
    name: 'Tesla, Inc.',
    sector: 'Consumer Discretionary',
    exchange: 'NASDAQ',
    basePrice: 258.4,
    annualDrift: 0.18,
    annualVol: 0.48,
  },
  AMZN: {
    ticker: 'AMZN',
    name: 'Amazon.com, Inc.',
    sector: 'Consumer Discretionary',
    exchange: 'NASDAQ',
    basePrice: 204.2,
    annualDrift: 0.18,
    annualVol: 0.27,
  },
  GOOGL: {
    ticker: 'GOOGL',
    name: 'Alphabet Inc.',
    sector: 'Communication Services',
    exchange: 'NASDAQ',
    basePrice: 174.6,
    annualDrift: 0.15,
    annualVol: 0.25,
  },
  META: {
    ticker: 'META',
    name: 'Meta Platforms, Inc.',
    sector: 'Communication Services',
    exchange: 'NASDAQ',
    basePrice: 576.1,
    annualDrift: 0.21,
    annualVol: 0.32,
  },
  AMD: {
    ticker: 'AMD',
    name: 'Advanced Micro Devices, Inc.',
    sector: 'Semiconductors',
    exchange: 'NASDAQ',
    basePrice: 146.7,
    annualDrift: 0.2,
    annualVol: 0.41,
  },
  AVGO: {
    ticker: 'AVGO',
    name: 'Broadcom Inc.',
    sector: 'Semiconductors',
    exchange: 'NASDAQ',
    basePrice: 176.5,
    annualDrift: 0.22,
    annualVol: 0.31,
  },
  NFLX: {
    ticker: 'NFLX',
    name: 'Netflix, Inc.',
    sector: 'Communication Services',
    exchange: 'NASDAQ',
    basePrice: 754.2,
    annualDrift: 0.19,
    annualVol: 0.3,
  },
  GS: {
    ticker: 'GS',
    name: 'The Goldman Sachs Group, Inc.',
    sector: 'Financials',
    exchange: 'NYSE',
    basePrice: 528.4,
    annualDrift: 0.12,
    annualVol: 0.24,
  },
  V: {
    ticker: 'V',
    name: 'Visa Inc.',
    sector: 'Financials',
    exchange: 'NYSE',
    basePrice: 294.1,
    annualDrift: 0.14,
    annualVol: 0.18,
  },
  UNH: {
    ticker: 'UNH',
    name: 'UnitedHealth Group Incorporated',
    sector: 'Healthcare',
    exchange: 'NYSE',
    basePrice: 562.3,
    annualDrift: 0.11,
    annualVol: 0.19,
  },
  LLY: {
    ticker: 'LLY',
    name: 'Eli Lilly and Company',
    sector: 'Healthcare',
    exchange: 'NYSE',
    basePrice: 834.0,
    annualDrift: 0.23,
    annualVol: 0.29,
  },
  CVX: {
    ticker: 'CVX',
    name: 'Chevron Corporation',
    sector: 'Energy',
    exchange: 'NYSE',
    basePrice: 152.7,
    annualDrift: 0.07,
    annualVol: 0.21,
  },
};

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createPrng(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTickerMetadata(rawTicker: string): TickerMetadata {
  const ticker = rawTicker.trim().toUpperCase();
  const known = TICKER_UNIVERSE[ticker];
  if (known) return known;

  const seed = hashSeed(ticker);
  return {
    ticker,
    name: `${ticker} Corporation`,
    sector: 'Equities',
    exchange: 'US',
    basePrice: 50 + (seed % 240),
    annualDrift: 0.1,
    annualVol: 0.24,
  };
}

export function periodToTradingDays(period: string): number {
  switch (period) {
    case '1mo':
      return 22;
    case '3mo':
      return 64;
    case '6mo':
      return 126;
    case '1y':
      return 252;
    case '2y':
      return 504;
    default:
      return 126;
  }
}

export function generateSyntheticOhlcv(
  rawTicker: string,
  tradingDays = 260,
  anchorEndDate?: Date
): OhlcvBar[] {
  const meta = getTickerMetadata(rawTicker);
  const rand = createPrng(hashSeed(meta.ticker));
  const spyRand = createPrng(hashSeed('MARKET_FACTOR_SPY'));

  // Build weekday dates ending on anchorEndDate (or latest weekday)
  const end = anchorEndDate ? new Date(anchorEndDate) : new Date();
  end.setUTCHours(16, 0, 0, 0);
  const dates: Date[] = [];
  const cursor = new Date(end);
  while (dates.length < tradingDays) {
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) {
      dates.push(new Date(cursor));
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  dates.reverse();

  const dt = 1 / 252;
  const dailyDrift = (meta.annualDrift - 0.5 * meta.annualVol * meta.annualVol) * dt;
  const dailyVol = meta.annualVol * Math.sqrt(dt);

  // Start price slightly below basePrice so drift lands near basePrice
  let price = meta.basePrice * Math.exp(-meta.annualDrift * (tradingDays / 252) * 0.7);
  const bars: OhlcvBar[] = [];

  for (let i = 0; i < dates.length; i++) {
    // Box-Muller normal approximation using deterministic PRNG
    const u1 = Math.max(1e-7, rand());
    const u2 = rand();
    const zIdiosyncratic = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);

    const m1 = Math.max(1e-7, spyRand());
    const m2 = spyRand();
    const zMarket = Math.sqrt(-2 * Math.log(m1)) * Math.cos(2 * Math.PI * m2);

    // Blend market factor + idiosyncratic factor + mild cyclical wave for realistic technical setups
    const wave = Math.sin(i / 14) * 0.0025;
    const ret =
      dailyDrift +
      wave +
      dailyVol * (0.55 * zMarket + 0.83 * zIdiosyncratic);

    const open = price * (1 + (rand() - 0.5) * 0.006);
    const close = Math.max(1, price * Math.exp(ret));
    const intradaySpread = Math.abs(close - open) + close * (0.004 + rand() * 0.012);
    const high = Math.max(open, close) + intradaySpread * (0.3 + rand() * 0.5);
    const low = Math.max(0.5, Math.min(open, close) - intradaySpread * (0.3 + rand() * 0.5));
    const baseVolume = meta.ticker === 'NVDA' || meta.ticker === 'SPY' ? 45_000_000 : 14_000_000;
    const volume = Math.round(baseVolume * (0.65 + rand() * 0.9));

    const dateObj = dates[i];
    bars.push({
      time: dateObj.toISOString().slice(0, 10),
      timestamp: Math.floor(dateObj.getTime() / 1000),
      open: round2(open),
      high: round2(high),
      low: round2(low),
      close: round2(close),
      volume,
    });

    price = close;
  }

  return bars;
}

export function computeSMA(values: number[], period: number): (number | null)[] {
  if (period <= 0) return values.map(() => null);
  const result: (number | null)[] = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) {
      sum -= values[i - period];
    }
    if (i >= period - 1) {
      result[i] = round4(sum / period);
    }
  }
  return result;
}

export function computeEMA(values: number[], period: number): (number | null)[] {
  if (period <= 0 || values.length < period) {
    return values.map(() => null);
  }
  const result: (number | null)[] = new Array(values.length).fill(null);
  const k = 2 / (period + 1);

  let initialSum = 0;
  for (let i = 0; i < period; i++) {
    initialSum += values[i];
  }
  let ema = initialSum / period;
  result[period - 1] = round4(ema);

  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    result[i] = round4(ema);
  }
  return result;
}

export function computeRSI(closes: number[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(closes.length).fill(null);
  if (closes.length <= period) return result;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const firstRs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  result[period] = avgLoss === 0 ? 100 : round4(100 - 100 / (1 + firstRs));

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    if (avgLoss === 0) {
      result[i] = 100;
    } else {
      const rs = avgGain / avgLoss;
      result[i] = round4(100 - 100 / (1 + rs));
    }
  }
  return result;
}

export function computeMACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): {
  macd: (number | null)[];
  signal: (number | null)[];
  histogram: (number | null)[];
} {
  const fastEma = computeEMA(closes, fastPeriod);
  const slowEma = computeEMA(closes, slowPeriod);

  const macdLine: (number | null)[] = closes.map((_, i) => {
    const f = fastEma[i];
    const s = slowEma[i];
    if (f === null || s === null) return null;
    return round4(f - s);
  });

  const validStart = macdLine.findIndex((v) => v !== null);
  const signalLine: (number | null)[] = new Array(closes.length).fill(null);
  const histogram: (number | null)[] = new Array(closes.length).fill(null);

  if (validStart !== -1) {
    const validMacdValues = macdLine.slice(validStart) as number[];
    const signalEma = computeEMA(validMacdValues, signalPeriod);
    for (let i = 0; i < signalEma.length; i++) {
      const idx = validStart + i;
      signalLine[idx] = signalEma[i];
      if (macdLine[idx] !== null && signalEma[i] !== null) {
        histogram[idx] = round4((macdLine[idx] as number) - (signalEma[i] as number));
      }
    }
  }

  return { macd: macdLine, signal: signalLine, histogram };
}

export function computeBollingerBands(
  closes: number[],
  period = 20,
  stdDevMultiplier = 2
): {
  upper: (number | null)[];
  middle: (number | null)[];
  lower: (number | null)[];
} {
  const middle = computeSMA(closes, period);
  const upper: (number | null)[] = new Array(closes.length).fill(null);
  const lower: (number | null)[] = new Array(closes.length).fill(null);

  for (let i = period - 1; i < closes.length; i++) {
    const mean = middle[i];
    if (mean === null) continue;
    let sqSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = closes[j] - mean;
      sqSum += diff * diff;
    }
    const std = Math.sqrt(sqSum / period);
    upper[i] = round4(mean + stdDevMultiplier * std);
    lower[i] = round4(mean - stdDevMultiplier * std);
  }

  return { upper, middle, lower };
}

export function computeATR(bars: OhlcvBar[], period = 14): (number | null)[] {
  const result: (number | null)[] = new Array(bars.length).fill(null);
  if (bars.length <= period) return result;

  const trs: number[] = [bars[0].high - bars[0].low];
  for (let i = 1; i < bars.length; i++) {
    const prevClose = bars[i - 1].close;
    const highLow = bars[i].high - bars[i].low;
    const highPrev = Math.abs(bars[i].high - prevClose);
    const lowPrev = Math.abs(bars[i].low - prevClose);
    trs.push(Math.max(highLow, highPrev, lowPrev));
  }

  let sum = 0;
  for (let i = 1; i <= period; i++) {
    sum += trs[i];
  }
  let atr = sum / period;
  result[period] = round4(atr);

  for (let i = period + 1; i < bars.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    result[i] = round4(atr);
  }

  return result;
}

export function computeTrendRegime(
  closes: number[],
  latest: {
    rsi14: number | null;
    macd: number | null;
    macdSignal: number | null;
    macdHistogram: number | null;
    sma20: number | null;
    sma50: number | null;
    sma200: number | null;
    ema12: number | null;
    ema26: number | null;
  }
): TrendAnalysis {
  const price = closes[closes.length - 1] ?? 0;
  let score = 0;
  const signals: string[] = [];

  if (latest.sma20 !== null) {
    if (price > latest.sma20) {
      score += 18;
      signals.push('Price above SMA(20)');
    } else {
      score -= 18;
      signals.push('Price below SMA(20)');
    }
  }

  if (latest.sma50 !== null) {
    if (price > latest.sma50) {
      score += 20;
      signals.push('Price above SMA(50)');
    } else {
      score -= 20;
      signals.push('Price below SMA(50)');
    }
  }

  if (latest.sma200 !== null) {
    if (price > latest.sma200) {
      score += 22;
      signals.push('Primary uptrend above SMA(200)');
    } else {
      score -= 22;
      signals.push('Primary downtrend below SMA(200)');
    }
  }

  if (latest.ema12 !== null && latest.ema26 !== null) {
    if (latest.ema12 > latest.ema26) {
      score += 15;
      signals.push('EMA(12) > EMA(26) bullish spread');
    } else {
      score -= 15;
      signals.push('EMA(12) < EMA(26) bearish spread');
    }
  }

  if (latest.macdHistogram !== null) {
    if (latest.macdHistogram > 0) {
      score += 15;
      signals.push('MACD histogram positive');
    } else if (latest.macdHistogram < 0) {
      score -= 15;
      signals.push('MACD histogram negative');
    }
  }

  if (latest.rsi14 !== null) {
    if (latest.rsi14 >= 55 && latest.rsi14 <= 70) {
      score += 10;
      signals.push(`RSI(14) bullish momentum (${latest.rsi14.toFixed(1)})`);
    } else if (latest.rsi14 > 70) {
      score += 4;
      signals.push(`RSI(14) overbought (${latest.rsi14.toFixed(1)})`);
    } else if (latest.rsi14 >= 30 && latest.rsi14 <= 45) {
      score -= 10;
      signals.push(`RSI(14) bearish momentum (${latest.rsi14.toFixed(1)})`);
    } else if (latest.rsi14 < 30) {
      score -= 4;
      signals.push(`RSI(14) oversold (${latest.rsi14.toFixed(1)})`);
    }
  }

  score = Math.max(-100, Math.min(100, Math.round(score)));

  let regime: TrendRegime = 'NEUTRAL';
  if (score >= 50) regime = 'STRONG_BULLISH';
  else if (score >= 15) regime = 'BULLISH';
  else if (score <= -50) regime = 'STRONG_BEARISH';
  else if (score <= -15) regime = 'BEARISH';

  return { regime, score, signals };
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        longName?: string;
        shortName?: string;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
  };
}

export function parseYahooChartResponse(payload: YahooChartResponse): {
  bars: OhlcvBar[];
  name?: string;
} {
  const result = payload?.chart?.result?.[0];
  if (!result || !result.timestamp || !result.indicators?.quote?.[0]) {
    throw new Error('Malformed Yahoo Finance chart payload');
  }

  const timestamps = result.timestamp;
  const quote = result.indicators.quote[0];
  const opens = quote.open ?? [];
  const highs = quote.high ?? [];
  const lows = quote.low ?? [];
  const closes = quote.close ?? [];
  const volumes = quote.volume ?? [];

  const bars: OhlcvBar[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const close = closes[i];
    const open = opens[i];
    const high = highs[i];
    const low = lows[i];
    const ts = timestamps[i];
    if (
      close === null ||
      close === undefined ||
      open === null ||
      open === undefined ||
      high === null ||
      high === undefined ||
      low === null ||
      low === undefined ||
      !Number.isFinite(close)
    ) {
      continue;
    }

    bars.push({
      time: new Date(ts * 1000).toISOString().slice(0, 10),
      timestamp: ts,
      open: round2(open),
      high: round2(high),
      low: round2(low),
      close: round2(close),
      volume: Math.round(volumes[i] ?? 0),
    });
  }

  if (bars.length < 5) {
    throw new Error('Insufficient valid OHLCV bars from Yahoo Finance');
  }

  return {
    bars,
    name: result.meta?.longName ?? result.meta?.shortName,
  };
}

const FINNHUB_BASE_URL = 'https://finnhub.io/api/v1';

export function hasValidFinnhubKey(apiKey: string = config.finnhubApiKey): boolean {
  const key = apiKey.trim();
  return Boolean(key && key !== 'your_finnhub_api_key_here');
}

interface FinnhubQuotePayload {
  c?: number;
  d?: number | null;
  dp?: number | null;
  h?: number;
  l?: number;
  o?: number;
  pc?: number;
  t?: number;
}

interface FinnhubCandlePayload {
  s?: string;
  t?: number[];
  o?: number[];
  h?: number[];
  l?: number[];
  c?: number[];
  v?: number[];
}

export async function fetchFinnhubQuote(
  ticker: string,
  fetchImpl: typeof fetch = fetch,
  apiKey: string = config.finnhubApiKey
): Promise<QuoteSnapshot | null> {
  if (!hasValidFinnhubKey(apiKey)) return null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const url = `${FINNHUB_BASE_URL}/quote?symbol=${encodeURIComponent(
      ticker
    )}&token=${encodeURIComponent(apiKey)}`;
    const res = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) return null;
    const payload = (await res.json()) as FinnhubQuotePayload;
    if (typeof payload.c !== 'number' || !Number.isFinite(payload.c) || payload.c <= 0) {
      return null;
    }

    const meta = getTickerMetadata(ticker);
    const prevClose =
      typeof payload.pc === 'number' && payload.pc > 0 ? round2(payload.pc) : round2(payload.c);
    const price = round2(payload.c);
    const change =
      typeof payload.d === 'number' && Number.isFinite(payload.d)
        ? round2(payload.d)
        : round2(price - prevClose);
    const changePercent =
      typeof payload.dp === 'number' && Number.isFinite(payload.dp)
        ? round4(payload.dp)
        : prevClose > 0
          ? round4((change / prevClose) * 100)
          : 0;

    return {
      ticker,
      name: meta.name,
      sector: meta.sector,
      price,
      previousClose: prevClose,
      change,
      changePercent,
      open: typeof payload.o === 'number' && payload.o > 0 ? round2(payload.o) : price,
      high: typeof payload.h === 'number' && payload.h > 0 ? round2(payload.h) : price,
      low: typeof payload.l === 'number' && payload.l > 0 ? round2(payload.l) : price,
      volume: 0,
      source: 'finnhub',
      updatedAt:
        typeof payload.t === 'number' && payload.t > 0
          ? new Date(payload.t * 1000).toISOString()
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function fetchFinnhubCandles(
  ticker: string,
  range: string,
  fetchImpl: typeof fetch = fetch,
  apiKey: string = config.finnhubApiKey
): Promise<OhlcvBar[] | null> {
  if (!hasValidFinnhubKey(apiKey)) return null;

  const tradingDays = periodToTradingDays(range);
  const toTs = Math.floor(Date.now() / 1000);
  const fromTs = toTs - Math.ceil(tradingDays * 1.55) * 86400;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const url = `${FINNHUB_BASE_URL}/stock/candle?symbol=${encodeURIComponent(
      ticker
    )}&resolution=D&from=${fromTs}&to=${toTs}&token=${encodeURIComponent(apiKey)}`;
    const res = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) return null;
    const payload = (await res.json()) as FinnhubCandlePayload;
    if (
      payload.s !== 'ok' ||
      !Array.isArray(payload.t) ||
      !Array.isArray(payload.c) ||
      !Array.isArray(payload.o) ||
      !Array.isArray(payload.h) ||
      !Array.isArray(payload.l)
    ) {
      return null;
    }

    const bars: OhlcvBar[] = [];
    for (let i = 0; i < payload.t.length; i++) {
      const ts = payload.t[i];
      const close = payload.c[i];
      const open = payload.o[i];
      const high = payload.h[i];
      const low = payload.l[i];
      const vol = payload.v?.[i] ?? 0;
      if (!Number.isFinite(close) || !Number.isFinite(open)) continue;
      bars.push({
        time: new Date(ts * 1000).toISOString().slice(0, 10),
        timestamp: ts,
        open: round2(open),
        high: round2(high),
        low: round2(low),
        close: round2(close),
        volume: Math.round(vol),
      });
    }

    return bars.length >= 5 ? bars.slice(-tradingDays) : null;
  } catch {
    return null;
  }
}

export async function fetchOhlcv(
  rawTicker: string,
  range: string = '1y',
  fetchImpl: typeof fetch = fetch
): Promise<{
  bars: OhlcvBar[];
  source: MarketDataSource;
  resolvedName?: string;
}> {
  const ticker = rawTicker.trim().toUpperCase();
  const cacheKey = `market:ohlcv:${config.marketDataProvider}:${ticker}:${range}`;

  const cached = await cache.getJson<{
    bars: OhlcvBar[];
    source: MarketDataSource;
    resolvedName?: string;
  }>(cacheKey);
  if (cached) return cached;

  const shouldUseSyntheticDirectly =
    config.nodeEnv === 'test' || config.marketDataProvider === 'synthetic';

  if (!shouldUseSyntheticDirectly) {
    if (config.marketDataProvider === 'finnhub' && hasValidFinnhubKey()) {
      const finnhubBars = await fetchFinnhubCandles(ticker, range, fetchImpl);
      if (finnhubBars) {
        const result = {
          bars: finnhubBars,
          source: 'finnhub' as const,
          resolvedName: getTickerMetadata(ticker).name,
        };
        await cache.setJson(cacheKey, result, 300);
        return result;
      }
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        ticker
      )}?range=${encodeURIComponent(range)}&interval=1d`;

      const res = await fetchImpl(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; RedFoxTerminal/1.0)',
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (res.ok) {
        const json = (await res.json()) as YahooChartResponse;
        const parsed = parseYahooChartResponse(json);
        let source: MarketDataSource = 'yfinance';
        const bars = [...parsed.bars];

        if (config.marketDataProvider === 'finnhub' && hasValidFinnhubKey()) {
          const liveFinnhub = await fetchFinnhubQuote(ticker, fetchImpl);
          if (liveFinnhub && bars.length > 0) {
            const last = bars[bars.length - 1];
            bars[bars.length - 1] = {
              ...last,
              close: liveFinnhub.price,
              high: Math.max(last.high, liveFinnhub.high, liveFinnhub.price),
              low: Math.min(last.low, liveFinnhub.low, liveFinnhub.price),
            };
            source = 'finnhub';
          }
        }

        const result = {
          bars,
          source,
          resolvedName: parsed.name,
        };
        await cache.setJson(cacheKey, result, 300);
        return result;
      }
    } catch {
      // Fall through to deterministic synthetic fallback
    }
  }

  const days = Math.max(260, periodToTradingDays(range) + 40);
  const bars = generateSyntheticOhlcv(ticker, days);
  const fallback = {
    bars,
    source: 'synthetic_fallback' as const,
  };
  await cache.setJson(cacheKey, fallback, 300);
  return fallback;
}

export async function getQuote(
  rawTicker: string,
  fetchImpl: typeof fetch = fetch
): Promise<QuoteSnapshot> {
  const ticker = rawTicker.trim().toUpperCase();
  const cacheKey = `market:quote:${config.marketDataProvider}:${ticker}`;
  const cached = await cache.getJson<QuoteSnapshot>(cacheKey);
  if (cached) return cached;

  if (
    config.nodeEnv !== 'test' &&
    config.marketDataProvider === 'finnhub' &&
    hasValidFinnhubKey()
  ) {
    const liveQuote = await fetchFinnhubQuote(ticker, fetchImpl);
    if (liveQuote) {
      await cache.setJson(cacheKey, liveQuote, 60);
      return liveQuote;
    }
  }

  const meta = getTickerMetadata(ticker);
  const { bars, source, resolvedName } = await fetchOhlcv(ticker, '1y', fetchImpl);
  const latest = bars[bars.length - 1];
  const prev = bars[bars.length - 2] ?? latest;
  const change = round2(latest.close - prev.close);
  const changePercent =
    prev.close > 0 ? round4((change / prev.close) * 100) : 0;

  const quote: QuoteSnapshot = {
    ticker,
    name: resolvedName ?? meta.name,
    sector: meta.sector,
    price: latest.close,
    previousClose: prev.close,
    change,
    changePercent,
    open: latest.open,
    high: latest.high,
    low: latest.low,
    volume: latest.volume,
    source,
    updatedAt: new Date().toISOString(),
  };

  await cache.setJson(cacheKey, quote, 60);
  return quote;
}

export async function getMarketOverview(): Promise<QuoteSnapshot[]> {
  const tickers = ['SPY', 'QQQ', 'DIA', 'NVDA', 'AAPL', 'MSFT'];
  return Promise.all(tickers.map((t) => getQuote(t)));
}

export async function searchTickers(
  query: string
): Promise<Array<{ ticker: string; name: string; sector: string; exchange: string }>> {
  const q = query.trim().toLowerCase();
  const universeList = Object.values(TICKER_UNIVERSE);
  if (!q) {
    return universeList.slice(0, 10).map(({ ticker, name, sector, exchange }) => ({
      ticker,
      name,
      sector,
      exchange,
    }));
  }

  const localMatches = universeList
    .filter(
      (item) =>
        item.ticker.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.sector.toLowerCase().includes(q)
    )
    .map(({ ticker, name, sector, exchange }) => ({
      ticker,
      name,
      sector,
      exchange,
    }));

  if (localMatches.length > 0 || config.nodeEnv === 'test') {
    return localMatches.slice(0, 12);
  }

  if (config.marketDataProvider === 'finnhub' && hasValidFinnhubKey()) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const url = `${FINNHUB_BASE_URL}/search?q=${encodeURIComponent(
        query.trim()
      )}&token=${encodeURIComponent(config.finnhubApiKey)}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        const json = (await res.json()) as {
          result?: Array<{ symbol?: string; description?: string; type?: string }>;
        };
        const matches = (json.result ?? [])
          .filter((item) => item.symbol && !item.symbol.includes('.'))
          .slice(0, 10)
          .map((item) => ({
            ticker: (item.symbol ?? '').toUpperCase(),
            name: item.description ?? item.symbol ?? '',
            sector: item.type ?? 'Equities',
            exchange: 'US',
          }));
        if (matches.length > 0) return matches;
      }
    } catch {
      // Fall through to Yahoo search fallback
    }
  }

  // Fallback remote search if symbol isn't in curated list
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      query.trim()
    )}&quotesCount=8&newsCount=0`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RedFoxTerminal/1.0)' },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (res.ok) {
      const json = (await res.json()) as {
        quotes?: Array<{
          symbol?: string;
          shortname?: string;
          longname?: string;
          exchDisp?: string;
          sector?: string;
        }>;
      };
      return (json.quotes ?? [])
        .filter((item) => item.symbol)
        .slice(0, 10)
        .map((item) => ({
          ticker: (item.symbol ?? '').toUpperCase(),
          name: item.longname ?? item.shortname ?? item.symbol ?? '',
          sector: item.sector ?? 'Equities',
          exchange: item.exchDisp ?? 'US',
        }));
    }
  } catch {
    // Ignore search network failure
  }

  return localMatches;
}

export async function analyzeTicker(
  rawTicker: string,
  period = '6mo'
): Promise<MarketAnalysisResult> {
  const ticker = rawTicker.trim().toUpperCase();
  const meta = getTickerMetadata(ticker);
  const requestedDays = periodToTradingDays(period);
  const fetchRange = requestedDays > 252 ? '2y' : '1y';

  const { bars, source, resolvedName } = await fetchOhlcv(ticker, fetchRange);
  const closes = bars.map((b) => b.close);

  const sma20 = computeSMA(closes, 20);
  const sma50 = computeSMA(closes, 50);
  const sma200 = computeSMA(closes, 200);
  const ema12 = computeEMA(closes, 12);
  const ema26 = computeEMA(closes, 26);
  const rsi14 = computeRSI(closes, 14);
  const macdRes = computeMACD(closes, 12, 26, 9);
  const bb = computeBollingerBands(closes, 20, 2);
  const atr14 = computeATR(bars, 14);

  const fullIndicators: IndicatorPoint[] = bars.map((bar, i) => ({
    time: bar.time,
    sma20: sma20[i],
    sma50: sma50[i],
    sma200: sma200[i],
    ema12: ema12[i],
    ema26: ema26[i],
    rsi14: rsi14[i],
    macd: macdRes.macd[i],
    macdSignal: macdRes.signal[i],
    macdHistogram: macdRes.histogram[i],
    bbUpper: bb.upper[i],
    bbMiddle: bb.middle[i],
    bbLower: bb.lower[i],
    atr14: atr14[i],
  }));

  const sliceStart = Math.max(0, bars.length - requestedDays);
  const slicedCandles = bars.slice(sliceStart);
  const slicedIndicators = fullIndicators.slice(sliceStart);
  const lastInd = slicedIndicators[slicedIndicators.length - 1];
  const latestBar = bars[bars.length - 1];
  const prevBar = bars[bars.length - 2] ?? latestBar;
  const change = round2(latestBar.close - prevBar.close);
  const changePercent =
    prevBar.close > 0 ? round4((change / prevBar.close) * 100) : 0;

  const latestIndicators = {
    rsi14: lastInd?.rsi14 ?? null,
    macd: lastInd?.macd ?? null,
    macdSignal: lastInd?.macdSignal ?? null,
    macdHistogram: lastInd?.macdHistogram ?? null,
    sma20: lastInd?.sma20 ?? null,
    sma50: lastInd?.sma50 ?? null,
    sma200: lastInd?.sma200 ?? null,
    ema12: lastInd?.ema12 ?? null,
    ema26: lastInd?.ema26 ?? null,
    bbUpper: lastInd?.bbUpper ?? null,
    bbMiddle: lastInd?.bbMiddle ?? null,
    bbLower: lastInd?.bbLower ?? null,
    atr14: lastInd?.atr14 ?? null,
  };

  const trend = computeTrendRegime(closes, latestIndicators);

  const quote: QuoteSnapshot = {
    ticker,
    name: resolvedName ?? meta.name,
    sector: meta.sector,
    price: latestBar.close,
    previousClose: prevBar.close,
    change,
    changePercent,
    open: latestBar.open,
    high: latestBar.high,
    low: latestBar.low,
    volume: latestBar.volume,
    source,
    updatedAt: new Date().toISOString(),
  };

  return {
    ticker,
    name: resolvedName ?? meta.name,
    sector: meta.sector,
    period,
    source,
    quote,
    candles: slicedCandles,
    indicators: slicedIndicators,
    latestIndicators,
    trend,
  };
}
