import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Plus,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import { cn } from '../lib/cn';
import {
  formatCompactNumber,
  formatCurrency,
  formatNumber,
  formatPercent,
  formatSignedCurrency,
} from '../lib/format';
import { useSelectedTicker } from '../context/TickerContext';
import { StockChart } from '../components/StockChart';
import { IndicatorCharts } from '../components/IndicatorCharts';
import type {
  MarketAnalysisResponse,
  MarketQuote,
  PortfolioSummary,
  Prediction,
  WatchlistItem,
} from '../types/api';

const PULSE_TICKERS = ['SPY', 'QQQ', 'DIA', 'NVDA', 'AAPL', 'MSFT'] as const;
const PERIODS: Array<{ id: '1mo' | '3mo' | '6mo' | '1y'; label: string }> = [
  { id: '1mo', label: '1M' },
  { id: '3mo', label: '3M' },
  { id: '6mo', label: '6M' },
  { id: '1y', label: '1Y' },
];

export function DashboardPage() {
  const { selectedTicker, setSelectedTicker } = useSelectedTicker();

  const [period, setPeriod] = useState<'1mo' | '3mo' | '6mo' | '1y'>('6mo');
  const [pulseQuotes, setPulseQuotes] = useState<MarketQuote[]>([]);
  const [analysis, setAnalysis] = useState<MarketAnalysisResponse | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [portfolio, setPortfolio] = useState<PortfolioSummary | null>(null);
  const [latestPrediction, setLatestPrediction] = useState<Prediction | null>(null);

  const [newWatchTicker, setNewWatchTicker] = useState('');
  const [loadingAnalysis, setLoadingAnalysis] = useState(true);
  const [watchlistBusy, setWatchlistBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSidebars = useCallback(async () => {
    const [overviewRes, watchRes, portRes, predRes] = await Promise.allSettled([
      api.market.overview(),
      api.watchlist.list(),
      api.portfolio.summary(),
      api.predictions.list({ ticker: selectedTicker }),
    ]);

    if (overviewRes.status === 'fulfilled') {
      const quotes = overviewRes.value.quotes ?? [];
      const ordered = PULSE_TICKERS.map((sym) => quotes.find((q) => q.ticker === sym)).filter(
        (q): q is MarketQuote => Boolean(q)
      );
      setPulseQuotes(ordered.length > 0 ? ordered : quotes.slice(0, 6));
    }
    if (watchRes.status === 'fulfilled') {
      setWatchlist(watchRes.value.items ?? []);
    }
    if (portRes.status === 'fulfilled') {
      setPortfolio(portRes.value);
    }
    if (predRes.status === 'fulfilled') {
      const list = predRes.value.predictions ?? [];
      setLatestPrediction(list[0] ?? null);
    }
  }, [selectedTicker]);

  useEffect(() => {
    let active = true;
    setLoadingAnalysis(true);
    setError(null);

    api.market
      .analysis(selectedTicker, period)
      .then((res) => {
        if (active) setAnalysis(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : `Failed to load analysis for ${selectedTicker}`);
        }
      })
      .finally(() => {
        if (active) setLoadingAnalysis(false);
      });

    loadSidebars();
    return () => {
      active = false;
    };
  }, [selectedTicker, period, loadSidebars]);

  const handleAddWatchlist = async (e: FormEvent) => {
    e.preventDefault();
    const sym = newWatchTicker.trim().toUpperCase();
    if (!sym) return;
    setWatchlistBusy(true);
    try {
      await api.watchlist.add(sym);
      const refreshed = await api.watchlist.list();
      setWatchlist(refreshed.items ?? []);
      setNewWatchTicker('');
    } finally {
      setWatchlistBusy(false);
    }
  };

  const handleRemoveWatchlist = async (ticker: string) => {
    setWatchlistBusy(true);
    try {
      await api.watchlist.remove(ticker);
      setWatchlist((prev) => prev.filter((item) => item.ticker !== ticker));
    } finally {
      setWatchlistBusy(false);
    }
  };

  const quote = analysis?.quote;
  const latest = analysis?.latestIndicators;
  const trend = analysis?.trend;
  const isUp = (quote?.change ?? 0) >= 0;

  const rsiValue = latest?.rsi14;
  const rsiLabel =
    rsiValue === null || rsiValue === undefined
      ? '—'
      : rsiValue >= 70
        ? 'Overbought'
        : rsiValue <= 30
          ? 'Oversold'
          : 'Neutral';

  const tapeItems = PULSE_TICKERS.map((sym) => {
    const found = pulseQuotes.find((q) => q.ticker === sym);
    return (
      found ?? {
        ticker: sym,
        name: sym,
        price: NaN,
        previousClose: NaN,
        change: NaN,
        changePercent: NaN,
        open: NaN,
        high: NaN,
        low: NaN,
        volume: NaN,
      }
    );
  });

  return (
    <div className="space-y-4">
      {/* Understated Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-lg font-semibold tracking-tight text-[#E8EFF7]">
            Market Overview
          </h1>
          <span className="font-mono-num text-xs text-[#A5B3C4]">
            {selectedTicker}
            {analysis?.name ? ` · ${analysis.name}` : ''}
            {quote ? ` · ${formatCurrency(quote.price)} (${formatPercent(quote.changePercent)})` : ''}
          </span>
        </div>

        <Link
          to="/predictions"
          className="inline-flex items-center gap-1.5 self-start rounded-md bg-[#4CC3F7] px-3 py-1.5 text-xs font-medium text-[#04121C] transition-colors hover:bg-[#6FD2F9] sm:self-auto"
        >
          <span>Run Forecast</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Horizontal Hairline-Divided Ticker Tape Bar */}
      <section aria-label="Market Ticker Tape">
        <div className="grid grid-cols-2 divide-y divide-[#1D2836] overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E] sm:grid-cols-3 sm:divide-y-0 sm:divide-x xl:grid-cols-6">
          {tapeItems.map((item) => {
            const hasPrice = Number.isFinite(item.price);
            const positive = (item.changePercent ?? 0) >= 0;
            const active = item.ticker === selectedTicker;
            return (
              <button
                key={item.ticker}
                type="button"
                onClick={() => setSelectedTicker(item.ticker)}
                className={cn(
                  'flex flex-col items-start px-3 py-2.5 text-left transition-colors',
                  active
                    ? 'border-b-2 border-b-[#4CC3F7] bg-[#141D28]'
                    : 'border-b-2 border-b-transparent hover:bg-[#141D28]/60'
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-mono-num text-xs font-semibold text-[#E8EFF7]">
                    {item.ticker}
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 font-mono-num text-[11px] font-medium',
                      !hasPrice
                        ? 'text-[#A5B3C4]'
                        : positive
                          ? 'text-[#34D399]'
                          : 'text-[#F87171]'
                    )}
                  >
                    {hasPrice &&
                      (positive ? (
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
                      ))}
                    {hasPrice ? formatPercent(item.changePercent) : '—'}
                  </span>
                </div>
                <div className="mt-1 flex w-full items-baseline justify-between gap-2">
                  <span className="font-mono-num text-sm font-semibold text-[#E8EFF7]">
                    {hasPrice ? formatCurrency(item.price) : '—'}
                  </span>
                  <span className="truncate text-[11px] text-[#A5B3C4]">{item.name}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-[#F87171]/40 bg-[#F87171]/10 px-3.5 py-2.5 text-xs text-[#F87171]"
        >
          {error}
        </div>
      )}

      {/* 8/4 Workstation Grid */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left 8 cols: Quote Header + Price Chart + Synchronized Oscillator Charts */}
        <div className="space-y-4 xl:col-span-8">
          <div className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]">
            {/* Quote Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1D2836] px-4 py-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num text-base font-bold text-[#E8EFF7]">
                    {quote?.ticker || selectedTicker}
                  </span>
                  <span className="text-xs text-[#A5B3C4]">{analysis?.name || quote?.name}</span>
                  {analysis?.source && (
                    <span className="rounded-md border border-[#1D2836] bg-[#080D14] px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#A5B3C4]">
                      {analysis.source}
                    </span>
                  )}
                </div>

                {quote && (
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <span className="font-mono-num text-2xl font-semibold text-[#E8EFF7]">
                      {formatCurrency(quote.price)}
                    </span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-0.5 font-mono-num text-xs font-medium',
                        isUp ? 'text-[#34D399]' : 'text-[#F87171]'
                      )}
                    >
                      {isUp ? (
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {formatSignedCurrency(quote.change)} ({formatPercent(quote.changePercent)})
                    </span>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-num text-[11px] text-[#A5B3C4]">
                      <span>
                        O <span className="text-[#E8EFF7]">{formatCurrency(quote.open)}</span>
                      </span>
                      <span>
                        H <span className="text-[#E8EFF7]">{formatCurrency(quote.high)}</span>
                      </span>
                      <span>
                        L <span className="text-[#E8EFF7]">{formatCurrency(quote.low)}</span>
                      </span>
                      <span>
                        Vol <span className="text-[#E8EFF7]">{formatCompactNumber(quote.volume)}</span>
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Period Segmented Switch */}
              <div
                className="inline-flex divide-x divide-[#1D2836] overflow-hidden rounded-md border border-[#1D2836] bg-[#080D14]"
                role="group"
                aria-label="Chart timeframe"
              >
                {PERIODS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={period === p.id}
                    onClick={() => setPeriod(p.id)}
                    className={cn(
                      'px-2.5 py-1 font-mono-num text-xs font-medium transition-colors',
                      period === p.id
                        ? 'border-b-2 border-b-[#4CC3F7] bg-[#141D28] text-[#E8EFF7]'
                        : 'border-b-2 border-b-transparent text-[#A5B3C4] hover:bg-[#0E151E] hover:text-[#E8EFF7]'
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Candlestick Chart */}
            <div className="p-4">
              {loadingAnalysis && !analysis ? (
                <div className="flex h-[380px] items-center justify-center rounded-md border border-[#1D2836] bg-[#080D14] font-mono-num text-xs text-[#A5B3C4]">
                  Loading OHLCV &amp; technical indicators for {selectedTicker}...
                </div>
              ) : analysis ? (
                <StockChart
                  ticker={analysis.ticker}
                  candles={analysis.candles}
                  indicators={analysis.indicators}
                  height={380}
                />
              ) : null}
            </div>
          </div>

          {analysis && (
            <IndicatorCharts indicators={analysis.indicators} />
          )}
        </div>

        {/* Right 4 cols: Technical Signals Table + Watchlist + Portfolio & Latest Forecast */}
        <div className="space-y-4 xl:col-span-4">
          {/* Technical Signals Table */}
          <section
            className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]"
            aria-labelledby="technical-signals-heading"
          >
            <div className="flex items-center justify-between border-b border-[#1D2836] px-3.5 py-2.5">
              <h2 id="technical-signals-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E8EFF7]">
                Technical Signals
              </h2>
              <span
                className={cn(
                  'rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-medium',
                  trend?.regime?.includes('BULLISH')
                    ? 'border-[#34D399]/30 bg-[#34D399]/10 text-[#34D399]'
                    : trend?.regime?.includes('BEARISH')
                      ? 'border-[#F87171]/30 bg-[#F87171]/10 text-[#F87171]'
                      : 'border-[#1D2836] bg-[#141D28] text-[#A5B3C4]'
                )}
              >
                {trend?.regime ?? 'NEUTRAL'}
                {trend?.score !== undefined ? ` (${trend.score > 0 ? '+' : ''}${trend.score})` : ''}
              </span>
            </div>

            <table className="w-full text-xs">
              <tbody className="divide-y divide-[#1D2836]">
                <tr className="hover:bg-[#141D28]/50">
                  <td className="px-3.5 py-2 text-[#A5B3C4]">RSI (14)</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E8EFF7]">
                    <span>{formatNumber(latest?.rsi14, 1)}</span>
                    <span
                      className={cn(
                        'ml-2 text-[11px]',
                        (rsiValue ?? 50) >= 70
                          ? 'text-[#F87171]'
                          : (rsiValue ?? 50) <= 30
                            ? 'text-[#34D399]'
                            : 'text-[#A5B3C4]'
                      )}
                    >
                      {rsiLabel}
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-[#141D28]/50">
                  <td className="px-3.5 py-2 text-[#A5B3C4]">MACD (12, 26, 9)</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E8EFF7]">
                    <span>{formatNumber(latest?.macd, 2)}</span>
                    <span className="ml-2 text-[11px] text-[#A5B3C4]">
                      Sig {formatNumber(latest?.macdSignal, 2)}
                    </span>
                    <span
                      className={cn(
                        'ml-2 text-[11px]',
                        (latest?.macdHistogram ?? 0) >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                      )}
                    >
                      H {formatNumber(latest?.macdHistogram, 2)}
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-[#141D28]/50">
                  <td className="px-3.5 py-2 text-[#A5B3C4]">SMA 20</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E8EFF7]">
                    {formatCurrency(latest?.sma20)}
                  </td>
                </tr>
                <tr className="hover:bg-[#141D28]/50">
                  <td className="px-3.5 py-2 text-[#A5B3C4]">SMA 50</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E8EFF7]">
                    {formatCurrency(latest?.sma50)}
                  </td>
                </tr>
                <tr className="hover:bg-[#141D28]/50">
                  <td className="px-3.5 py-2 text-[#A5B3C4]">SMA 200</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E8EFF7]">
                    {formatCurrency(latest?.sma200)}
                  </td>
                </tr>
                <tr className="hover:bg-[#141D28]/50">
                  <td className="px-3.5 py-2 text-[#A5B3C4]">ATR (14)</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E8EFF7]">
                    {formatCurrency(latest?.atr14)}
                  </td>
                </tr>
                <tr className="hover:bg-[#141D28]/50">
                  <td className="px-3.5 py-2 text-[#A5B3C4]">Regime</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E8EFF7]">
                    {trend?.regime ?? 'NEUTRAL'}
                    {trend?.signals?.[0] ? (
                      <span className="block truncate text-[11px] font-sans text-[#A5B3C4]">
                        {trend.signals[0]}
                      </span>
                    ) : null}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          {/* Watchlist Panel */}
          <section
            className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]"
            aria-labelledby="watchlist-heading"
          >
            <div className="flex items-center justify-between border-b border-[#1D2836] px-3.5 py-2.5">
              <h2 id="watchlist-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E8EFF7]">
                Watchlist
              </h2>
              <span className="font-mono-num text-[11px] text-[#A5B3C4]">
                {watchlist.length} symbols
              </span>
            </div>

            <form onSubmit={handleAddWatchlist} className="flex gap-2 border-b border-[#1D2836] p-2.5">
              <label htmlFor="add-watchlist-ticker" className="visually-hidden">
                Add ticker to watchlist
              </label>
              <input
                id="add-watchlist-ticker"
                type="text"
                value={newWatchTicker}
                onChange={(e) => setNewWatchTicker(e.target.value)}
                placeholder="Add ticker (e.g. TSLA)"
                spellCheck={false}
                autoCapitalize="characters"
                className="h-8 flex-1 rounded-md border border-[#1D2836] bg-[#080D14] px-2.5 font-mono-num text-xs uppercase text-[#E8EFF7] placeholder-[#7E8FA3] focus:border-[#4CC3F7] focus:outline-none"
              />
              <button
                type="submit"
                disabled={watchlistBusy || !newWatchTicker.trim()}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-[#1D2836] bg-[#141D28] px-2.5 text-xs font-medium text-[#E8EFF7] transition-colors hover:border-[#4CC3F7] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5 text-[#4CC3F7]" aria-hidden="true" />
                <span>Add</span>
              </button>
            </form>

            <ul className="divide-y divide-[#1D2836]">
              {watchlist.length === 0 ? (
                <li className="px-3.5 py-4 text-center text-xs text-[#A5B3C4]">
                  No symbols saved in watchlist yet.
                </li>
              ) : (
                watchlist.map((item) => {
                  const q = item.quote;
                  const pos = (q?.changePercent ?? 0) >= 0;
                  const active = item.ticker === selectedTicker;
                  return (
                    <li
                      key={item.ticker}
                      className={cn(
                        'flex items-center justify-between transition-colors',
                        active
                          ? 'border-l-2 border-l-[#4CC3F7] bg-[#141D28]'
                          : 'hover:bg-[#141D28]/50'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedTicker(item.ticker)}
                        className="flex flex-1 items-center justify-between px-3.5 py-2 text-left"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="font-mono-num text-xs font-semibold text-[#E8EFF7]">
                            {item.ticker}
                          </div>
                          <div className="max-w-[130px] truncate text-[11px] text-[#A5B3C4]">
                            {q?.name || 'Equity'}
                          </div>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="text-xs font-medium text-[#E8EFF7]">
                            {q ? formatCurrency(q.price) : '—'}
                          </div>
                          {q && (
                            <div
                              className={cn(
                                'text-[11px]',
                                pos ? 'text-[#34D399]' : 'text-[#F87171]'
                              )}
                            >
                              {formatPercent(q.changePercent)}
                            </div>
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${item.ticker} from watchlist`}
                        onClick={() => handleRemoveWatchlist(item.ticker)}
                        disabled={watchlistBusy}
                        className="mr-2 rounded-md p-1.5 text-[#A5B3C4] transition-colors hover:bg-[#080D14] hover:text-[#F87171]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </section>

          {/* Portfolio Summary */}
          <section
            className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]"
            aria-labelledby="portfolio-snap-heading"
          >
            <div className="flex items-center justify-between border-b border-[#1D2836] px-3.5 py-2.5">
              <h2 id="portfolio-snap-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E8EFF7]">
                Portfolio
              </h2>
              <Link
                to="/portfolio"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#4CC3F7] hover:underline"
              >
                <span>Open Ledger</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {portfolio ? (
              <table className="w-full text-xs">
                <tbody className="divide-y divide-[#1D2836]">
                  <tr className="hover:bg-[#141D28]/50">
                    <td className="px-3.5 py-2 text-[#A5B3C4]">Market Value</td>
                    <td className="px-3.5 py-2 text-right font-mono-num font-semibold text-[#E8EFF7]">
                      {formatCurrency(portfolio.totalValue)}
                    </td>
                  </tr>
                  <tr className="hover:bg-[#141D28]/50">
                    <td className="px-3.5 py-2 text-[#A5B3C4]">Unrealized P&amp;L</td>
                    <td
                      className={cn(
                        'px-3.5 py-2 text-right font-mono-num font-medium',
                        portfolio.unrealizedPnl >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                      )}
                    >
                      {formatSignedCurrency(portfolio.unrealizedPnl)} ({formatPercent(portfolio.unrealizedPnlPercent)})
                    </td>
                  </tr>
                  <tr className="hover:bg-[#141D28]/50">
                    <td className="px-3.5 py-2 text-[#A5B3C4]">Realized P&amp;L</td>
                    <td
                      className={cn(
                        'px-3.5 py-2 text-right font-mono-num font-medium',
                        portfolio.realizedPnl >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                      )}
                    >
                      {formatSignedCurrency(portfolio.realizedPnl)}
                    </td>
                  </tr>
                  <tr className="hover:bg-[#141D28]/50">
                    <td className="px-3.5 py-2 text-[#A5B3C4]">Active Positions</td>
                    <td className="px-3.5 py-2 text-right font-mono-num font-medium text-[#E8EFF7]">
                      {portfolio.holdingsCount}
                    </td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <p className="px-3.5 py-3 text-xs text-[#A5B3C4]">Loading portfolio metrics...</p>
            )}
          </section>

          {/* Latest Forecast Summary */}
          <section
            className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]"
            aria-labelledby="prediction-snap-heading"
          >
            <div className="flex items-center justify-between border-b border-[#1D2836] px-3.5 py-2.5">
              <h2 id="prediction-snap-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E8EFF7]">
                Latest Forecast · {selectedTicker}
              </h2>
              <Link
                to="/predictions"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#4CC3F7] hover:underline"
              >
                <span>Predictions</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {latestPrediction ? (
              <div>
                <div className="flex items-center justify-between border-b border-[#1D2836] px-3.5 py-2 text-xs">
                  <span className="font-mono-num uppercase text-[#A5B3C4]">
                    {latestPrediction.model} · {latestPrediction.horizonDays}D
                  </span>
                  <span
                    className={cn(
                      'rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-medium',
                      latestPrediction.direction === 'BULLISH'
                        ? 'border-[#34D399]/30 bg-[#34D399]/10 text-[#34D399]'
                        : latestPrediction.direction === 'BEARISH'
                          ? 'border-[#F87171]/30 bg-[#F87171]/10 text-[#F87171]'
                          : 'border-[#1D2836] bg-[#141D28] text-[#A5B3C4]'
                    )}
                  >
                    {latestPrediction.direction}
                  </span>
                </div>
                <div className="grid grid-cols-3 divide-x divide-[#1D2836] font-mono-num text-xs">
                  <div className="px-3 py-2.5">
                    <div className="text-[10px] uppercase text-[#A5B3C4]">Low</div>
                    <div className="mt-0.5 font-semibold text-[#F87171]">
                      {formatCurrency(latestPrediction.predictedLow)}
                    </div>
                  </div>
                  <div className="px-3 py-2.5">
                    <div className="text-[10px] uppercase text-[#A5B3C4]">Median</div>
                    <div className="mt-0.5 font-semibold text-[#E8EFF7]">
                      {formatCurrency(latestPrediction.predictedMedian)}
                    </div>
                  </div>
                  <div className="px-3 py-2.5">
                    <div className="text-[10px] uppercase text-[#A5B3C4]">High</div>
                    <div className="mt-0.5 font-semibold text-[#34D399]">
                      {formatCurrency(latestPrediction.predictedHigh)}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="px-3.5 py-3 text-xs text-[#A5B3C4]">
                No forecast generated for {selectedTicker} yet.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
