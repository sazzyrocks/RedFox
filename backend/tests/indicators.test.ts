import { describe, expect, it } from 'vitest';
import {
  analyzeTicker,
  computeATR,
  computeBollingerBands,
  computeEMA,
  computeMACD,
  computeRSI,
  computeSMA,
  computeTrendRegime,
  generateSyntheticOhlcv,
  parseYahooChartResponse,
} from '../src/services/marketData';

describe('marketData indicators and parser', () => {
  it('computes SMA, EMA, and Bollinger Bands accurately', () => {
    const closes = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
    const sma5 = computeSMA(closes, 5);
    expect(sma5.slice(0, 4).every((v) => v === null)).toBe(true);
    expect(sma5[4]).toBe(12);
    expect(sma5[10]).toBe(18);

    const ema5 = computeEMA(closes, 5);
    expect(ema5[4]).toBe(12);
    // For a constant unit slope, EMA(5) steady-state lag is (5-1)/2 = 2 => 20 - 2 = 18
    expect(ema5[10]).toBe(18);

    // On an accelerating move, EMA responds faster than SMA
    const accel = [10, 11, 12, 13, 14, 15, 16, 18, 22, 28];
    const smaAccel = computeSMA(accel, 5);
    const emaAccel = computeEMA(accel, 5);
    expect(emaAccel[9]!).toBeGreaterThan(smaAccel[9]!);

    const bb = computeBollingerBands(closes, 5, 2);
    expect(bb.middle[10]).toBe(18);
    expect(bb.upper[10]!).toBeGreaterThan(bb.middle[10]!);
    expect(bb.lower[10]!).toBeLessThan(bb.middle[10]!);
  });

  it('computes RSI(14) near 100 on steady gains and near 0 on steady losses', () => {
    const rising = Array.from({ length: 30 }, (_, i) => 100 + i * 2);
    const falling = Array.from({ length: 30 }, (_, i) => 200 - i * 2);

    const rsiUp = computeRSI(rising, 14);
    const rsiDown = computeRSI(falling, 14);

    expect(rsiUp[29]).toBe(100);
    expect(rsiDown[29]).toBe(0);
  });

  it('computes MACD(12,26,9) and ATR(14) on synthetic OHLCV', () => {
    const bars = generateSyntheticOhlcv('NVDA', 120);
    const closes = bars.map((b) => b.close);
    const macd = computeMACD(closes, 12, 26, 9);
    const atr = computeATR(bars, 14);

    expect(macd.macd[119]).not.toBeNull();
    expect(macd.signal[119]).not.toBeNull();
    expect(macd.histogram[119]).not.toBeNull();
    expect(atr[119]).toBeGreaterThan(0);
  });

  it('classifies bullish vs bearish trend regimes cleanly', () => {
    const bull = computeTrendRegime([200], {
      rsi14: 62,
      macd: 2.1,
      macdSignal: 1.4,
      macdHistogram: 0.7,
      sma20: 192,
      sma50: 184,
      sma200: 165,
      ema12: 196,
      ema26: 189,
    });
    expect(bull.regime).toBe('STRONG_BULLISH');
    expect(bull.score).toBeGreaterThanOrEqual(50);

    const bear = computeTrendRegime([140], {
      rsi14: 38,
      macd: -2.4,
      macdSignal: -1.1,
      macdHistogram: -1.3,
      sma20: 148,
      sma50: 156,
      sma200: 170,
      ema12: 144,
      ema26: 152,
    });
    expect(bear.regime).toBe('STRONG_BEARISH');
    expect(bear.score).toBeLessThanOrEqual(-50);
  });

  it('parses valid Yahoo Finance chart payloads and rejects malformed ones', () => {
    const payload = {
      chart: {
        result: [
          {
            meta: { shortName: 'Apple Inc.' },
            timestamp: [1704153600, 1704240000, 1704326400, 1704412800, 1704672000],
            indicators: {
              quote: [
                {
                  open: [185, 186, 187, 188, 189],
                  high: [187, 188, 189, 190, 191],
                  low: [184, 185, 186, 187, 188],
                  close: [186, 187, 188, 189, 190],
                  volume: [1000, 1100, 1200, 1300, 1400],
                },
              ],
            },
          },
        ],
      },
    };

    const parsed = parseYahooChartResponse(payload);
    expect(parsed.name).toBe('Apple Inc.');
    expect(parsed.bars).toHaveLength(5);
    expect(parsed.bars[4].close).toBe(190);

    expect(() => parseYahooChartResponse({})).toThrow();
  });

  it('runs full analyzeTicker with deterministic fallback and populated SMA(200)', async () => {
    const analysis = await analyzeTicker('AAPL', '6mo');
    expect(analysis.ticker).toBe('AAPL');
    expect(analysis.source).toBe('synthetic_fallback');
    expect(analysis.candles.length).toBe(126);
    expect(analysis.latestIndicators.sma200).not.toBeNull();
    expect(analysis.latestIndicators.rsi14).not.toBeNull();
    expect(analysis.latestIndicators.atr14).not.toBeNull();
  });
});
