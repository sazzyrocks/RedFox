import { describe, expect, it, vi } from 'vitest';
import {
  fetchFinnhubCandles,
  fetchFinnhubQuote,
  hasValidFinnhubKey,
} from '../src/services/marketData';

describe('Finnhub market data helpers', () => {
  it('validates real vs placeholder Finnhub API keys', () => {
    expect(hasValidFinnhubKey('')).toBe(false);
    expect(hasValidFinnhubKey('your_finnhub_api_key_here')).toBe(false);
    expect(hasValidFinnhubKey('fh_live_abc123')).toBe(true);
  });

  it('parses live Finnhub /quote payload', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          c: 229.45,
          d: 2.65,
          dp: 1.1684,
          h: 230.1,
          l: 226.4,
          o: 227.0,
          pc: 226.8,
          t: 1765555200,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const quote = await fetchFinnhubQuote('AAPL', mockFetch, 'fh_live_abc123');
    expect(quote).not.toBeNull();
    expect(quote?.source).toBe('finnhub');
    expect(quote?.price).toBe(229.45);
    expect(quote?.previousClose).toBe(226.8);
    expect(quote?.change).toBe(2.65);
  });

  it('parses Finnhub /stock/candle payload and returns null on non-ok status', async () => {
    const okFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          s: 'ok',
          t: [1700000000, 1700086400, 1700172800, 1700259200, 1700345600],
          o: [100, 101, 102, 103, 104],
          h: [102, 103, 104, 105, 106],
          l: [99, 100, 101, 102, 103],
          c: [101, 102, 103, 104, 105],
          v: [1000, 1100, 1200, 1300, 1400],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as unknown as typeof fetch;

    const bars = await fetchFinnhubCandles('NVDA', '1mo', okFetch, 'fh_live_abc123');
    expect(bars).toHaveLength(5);
    expect(bars?.[4].close).toBe(105);

    const deniedFetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'You do not have access' }), { status: 403 })
    ) as unknown as typeof fetch;

    const denied = await fetchFinnhubCandles('NVDA', '1mo', deniedFetch, 'fh_live_abc123');
    expect(denied).toBeNull();
  });
});
