import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { IRange } from 'lightweight-charts';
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
  const [visibleRange, setVisibleRange] = useState<IRange<number> | null>(null);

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
          <h1 className="text-lg font-semibold tracking-tight text-[#E6EAF0]">
            Market Overview
          </h1>
          <span className="font-mono-num text-xs text-[#8B949E]">
            {selectedTicker}
            {analysis?.name ? ` · ${analysis.name}` : ''}
            {quote ? ` · ${formatCurrency(quote.price)} (${formatPercent(quote.changePercent)})` : ''}
          </span>
        </div>

        <Link
          to="/predictions"
          className="inline-flex items-center gap-1.5 self-start rounded-md bg-[#EA4B17] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#d64212] sm:self-auto"
        >
          <span>Run Forecast</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {/* Horizontal Hairline-Divided Ticker Tape Bar */}
      <section aria-label="Market Ticker Tape">
        <div className="grid grid-cols-2 divide-y divide-[#1E2430] overflow-hidden rounded-md border border-[#1E2430] bg-[#101319] sm:grid-cols-3 sm:divide-y-0 sm:divide-x xl:grid-cols-6">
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
                    ? 'border-b-2 border-b-[#EA4B17] bg-[#161B23]'
                    : 'border-b-2 border-b-transparent hover:bg-[#161B23]/60'
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-mono-num text-xs font-semibold text-[#E6EAF0]">
                    {item.ticker}
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 font-mono-num text-[11px] font-medium',
                      !hasPrice
                        ? 'text-[#8B949E]'
                        : positive
                          ? 'text-[#22C55E]'
                          : 'text-[#EF4444]'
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
                  <span className="font-mono-num text-sm font-semibold text-[#E6EAF0]">
                    {hasPrice ? formatCurrency(item.price) : '—'}
                  </span>
                  <span className="truncate text-[11px] text-[#8B949E]">{item.name}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs text-[#EF4444]"
        >
          {error}
        </div>
      )}

      {/* 8/4 Workstation Grid */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left 8 cols: Quote Header + Price Chart + Synchronized Oscillator Charts */}
        <div className="space-y-4 xl:col-span-8">
          <div className="overflow-hidden rounded-md border border-[#1E2430] bg-[#101319]">
            {/* Quote Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2430] px-4 py-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num text-base font-bold text-[#E6EAF0]">
                    {quote?.ticker || selectedTicker}
                  </span>
                  <span className="text-xs text-[#8B949E]">{analysis?.name || quote?.name}</span>
                  {analysis?.source && (
                    <span className="rounded-md border border-[#1E2430] bg-[#0B0D11] px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#8B949E]">
                      {analysis.source}
                    </span>
                  )}
                </div>

                {quote && (
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <span className="font-mono-num text-2xl font-semibold text-[#E6EAF0]">
                      {formatCurrency(quote.price)}
                    </span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-0.5 font-mono-num text-xs font-medium',
                        isUp ? 'text-[#22C55E]' : 'text-[#EF4444]'
                      )}
                    >
                      {isUp ? (
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {formatSignedCurrency(quote.change)} ({formatPercent(quote.changePercent)})
                    </span>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-num text-[11px] text-[#8B949E]">
                      <span>
                        O <span className="text-[#E6EAF0]">{formatCurrency(quote.open)}</span>
                      </span>
                      <span>
                        H <span className="text-[#E6EAF0]">{formatCurrency(quote.high)}</span>
                      </span>
                      <span>
                        L <span className="text-[#E6EAF0]">{formatCurrency(quote.low)}</span>
                      </span>
                      <span>
                        Vol <span className="text-[#E6EAF0]">{formatCompactNumber(quote.volume)}</span>
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Period Segmented Switch */}
              <div
                className="inline-flex divide-x divide-[#1E2430] overflow-hidden rounded-md border border-[#1E2430] bg-[#0B0D11]"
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
                        ? 'border-b-2 border-b-[#EA4B17] bg-[#161B23] text-[#E6EAF0]'
                        : 'border-b-2 border-b-transparent text-[#8B949E] hover:bg-[#101319] hover:text-[#E6EAF0]'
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
                <div className="flex h-[380px] items-center justify-center rounded-md border border-[#1E2430] bg-[#0B0D11] font-mono-num text-xs text-[#8B949E]">
                  Loading OHLCV &amp; technical indicators for {selectedTicker}...
                </div>
              ) : analysis ? (
                <StockChart
                  ticker={analysis.ticker}
                  candles={analysis.candles}
                  indicators={analysis.indicators}
                  height={380}
                  onVisibleLogicalRangeChange={setVisibleRange}
                  externalLogicalRange={visibleRange}
                />
              ) : null}
            </div>
          </div>

          {analysis && (
            <IndicatorCharts
              indicators={analysis.indicators}
              visibleLogicalRange={visibleRange}
              onVisibleLogicalRangeChange={setVisibleRange}
            />
          )}
        </div>

        {/* Right 4 cols: Technical Signals Table + Watchlist + Portfolio & Latest Forecast */}
        <div className="space-y-4 xl:col-span-4">
          {/* Technical Signals Table */}
          <section
            className="overflow-hidden rounded-md border border-[#1E2430] bg-[#101319]"
            aria-labelledby="technical-signals-heading"
          >
            <div className="flex items-center justify-between border-b border-[#1E2430] px-3.5 py-2.5">
              <h2 id="technical-signals-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E6EAF0]">
                Technical Signals
              </h2>
              <span
                className={cn(
                  'rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-medium',
                  trend?.regime?.includes('BULLISH')
                    ? 'border-[#22C55E]/30 bg-[#22C55E]/10 text-[#22C55E]'
                    : trend?.regime?.includes('BEARISH')
                      ? 'border-[#EF4444]/30 bg-[#EF4444]/10 text-[#EF4444]'
                      : 'border-[#1E2430] bg-[#161B23] text-[#8B949E]'
                )}
              >
                {trend?.regime ?? 'NEUTRAL'}
                {trend?.score !== undefined ? ` (${trend.score > 0 ? '+' : ''}${trend.score})` : ''}
              </span>
            </div>

            <table className="w-full text-xs">
              <tbody className="divide-y divide-[#1E2430]">
                <tr className="hover:bg-[#161B23]/50">
                  <td className="px-3.5 py-2 text-[#8B949E]">RSI (14)</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E6EAF0]">
                    <span>{formatNumber(latest?.rsi14, 1)}</span>
                    <span
                      className={cn(
                        'ml-2 text-[11px]',
                        (rsiValue ?? 50) >= 70
                          ? 'text-[#EF4444]'
                          : (rsiValue ?? 50) <= 30
                            ? 'text-[#22C55E]'
                            : 'text-[#8B949E]'
                      )}
                    >
                      {rsiLabel}
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-[#161B23]/50">
                  <td className="px-3.5 py-2 text-[#8B949E]">MACD (12, 26, 9)</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E6EAF0]">
                    <span>{formatNumber(latest?.macd, 2)}</span>
                    <span className="ml-2 text-[11px] text-[#8B949E]">
                      Sig {formatNumber(latest?.macdSignal, 2)}
                    </span>
                    <span
                      className={cn(
                        'ml-2 text-[11px]',
                        (latest?.macdHistogram ?? 0) >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'
                      )}
                    >
                      H {formatNumber(latest?.macdHistogram, 2)}
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-[#161B23]/50">
                  <td className="px-3.5 py-2 text-[#8B949E]">SMA 20</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E6EAF0]">
                    {formatCurrency(latest?.sma20)}
                  </td>
                </tr>
                <tr className="hover:bg-[#161B23]/50">
                  <td className="px-3.5 py-2 text-[#8B949E]">SMA 50</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E6EAF0]">
                    {formatCurrency(latest?.sma50)}
                  </td>
                </tr>
                <tr className="hover:bg-[#161B23]/50">
                  <td className="px-3.5 py-2 text-[#8B949E]">SMA 200</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E6EAF0]">
                    {formatCurrency(latest?.sma200)}
                  </td>
                </tr>
                <tr className="hover:bg-[#161B23]/50">
                  <td className="px-3.5 py-2 text-[#8B949E]">ATR (14)</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E6EAF0]">
                    {formatCurrency(latest?.atr14)}
                  </td>
                </tr>
                <tr className="hover:bg-[#161B23]/50">
                  <td className="px-3.5 py-2 text-[#8B949E]">Regime</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-[#E6EAF0]">
                    {trend?.regime ?? 'NEUTRAL'}
                    {trend?.signals?.[0] ? (
                      <span className="block truncate text-[11px] font-sans text-[#8B949E]">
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
            className="overflow-hidden rounded-md border border-[#1E2430] bg-[#101319]"
            aria-labelledby="watchlist-heading"
          >
            <div className="flex items-center justify-between border-b border-[#1E2430] px-3.5 py-2.5">
              <h2 id="watchlist-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E6EAF0]">
                Watchlist
              </h2>
              <span className="font-mono-num text-[11px] text-[#8B949E]">
                {watchlist.length} symbols
              </span>
            </div>

            <form onSubmit={handleAddWatchlist} className="flex gap-2 border-b border-[#1E2430] p-2.5">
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
                className="h-8 flex-1 rounded-md border border-[#1E2430] bg-[#0B0D11] px-2.5 font-mono-num text-xs uppercase text-[#E6EAF0] placeholder-[#636C76] focus:border-[#EA4B17] focus:outline-none"
              />
              <button
                type="submit"
                disabled={watchlistBusy || !newWatchTicker.trim()}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-[#1E2430] bg-[#161B23] px-2.5 text-xs font-medium text-[#E6EAF0] transition-colors hover:border-[#EA4B17] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5 text-[#EA4B17]" aria-hidden="true" />
                <span>Add</span>
              </button>
            </form>

            <ul className="divide-y divide-[#1E2430]">
              {watchlist.length === 0 ? (
                <li className="px-3.5 py-4 text-center text-xs text-[#8B949E]">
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
                          ? 'border-l-2 border-l-[#EA4B17] bg-[#161B23]'
                          : 'hover:bg-[#161B23]/50'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedTicker(item.ticker)}
                        className="flex flex-1 items-center justify-between px-3.5 py-2 text-left"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="font-mono-num text-xs font-semibold text-[#E6EAF0]">
                            {item.ticker}
                          </div>
                          <div className="max-w-[130px] truncate text-[11px] text-[#8B949E]">
                            {q?.name || 'Equity'}
                          </div>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="text-xs font-medium text-[#E6EAF0]">
                            {q ? formatCurrency(q.price) : '—'}
                          </div>
                          {q && (
                            <div
                              className={cn(
                                'text-[11px]',
                                pos ? 'text-[#22C55E]' : 'text-[#EF4444]'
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
                        className="mr-2 rounded-md p-1.5 text-[#8B949E] transition-colors hover:bg-[#0B0D11] hover:text-[#EF4444]"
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
            className="overflow-hidden rounded-md border border-[#1E2430] bg-[#101319]"
            aria-labelledby="portfolio-snap-heading"
          >
            <div className="flex items-center justify-between border-b border-[#1E2430] px-3.5 py-2.5">
              <h2 id="portfolio-snap-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E6EAF0]">
                Portfolio
              </h2>
              <Link
                to="/portfolio"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#EA4B17] hover:underline"
              >
                <span>Open Ledger</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {portfolio ? (
              <table className="w-full text-xs">
                <tbody className="divide-y divide-[#1E2430]">
                  <tr className="hover:bg-[#161B23]/50">
                    <td className="px-3.5 py-2 text-[#8B949E]">Market Value</td>
                    <td className="px-3.5 py-2 text-right font-mono-num font-semibold text-[#E6EAF0]">
                      {formatCurrency(portfolio.totalValue)}
                    </td>
                  </tr>
                  <tr className="hover:bg-[#161B23]/50">
                    <td className="px-3.5 py-2 text-[#8B949E]">Unrealized P&amp;L</td>
                    <td
                      className={cn(
                        'px-3.5 py-2 text-right font-mono-num font-medium',
                        portfolio.unrealizedPnl >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'
                      )}
                    >
                      {formatSignedCurrency(portfolio.unrealizedPnl)} ({formatPercent(portfolio.unrealizedPnlPercent)})
                    </td>
                  </tr>
                  <tr className="hover:bg-[#161B23]/50">
                    <td className="px-3.5 py-2 text-[#8B949E]">Realized P&amp;L</td>
                    <td
                      className={cn(
                        'px-3.5 py-2 text-right font-mono-num font-medium',
                        portfolio.realizedPnl >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'
                      )}
                    >
                      {formatSignedCurrency(portfolio.realizedPnl)}
                    </td>
                  </tr>
                  <tr className="hover:bg-[#161B23]/50">
                    <td className="px-3.5 py-2 text-[#8B949E]">Active Positions</td>
                    <td className="px-3.5 py-2 text-right font-mono-num font-medium text-[#E6EAF0]">
                      {portfolio.holdingsCount}
                    </td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <p className="px-3.5 py-3 text-xs text-[#8B949E]">Loading portfolio metrics...</p>
            )}
          </section>

          {/* Latest Forecast Summary */}
          <section
            className="overflow-hidden rounded-md border border-[#1E2430] bg-[#101319]"
            aria-labelledby="prediction-snap-heading"
          >
            <div className="flex items-center justify-between border-b border-[#1E2430] px-3.5 py-2.5">
              <h2 id="prediction-snap-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E6EAF0]">
                Latest Forecast · {selectedTicker}
              </h2>
              <Link
                to="/predictions"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#EA4B17] hover:underline"
              >
                <span>Predictions</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {latestPrediction ? (
              <div>
                <div className="flex items-center justify-between border-b border-[#1E2430] px-3.5 py-2 text-xs">
                  <span className="font-mono-num uppercase text-[#8B949E]">
                    {latestPrediction.model} · {latestPrediction.horizonDays}D
                  </span>
                  <span
                    className={cn(
                      'rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-medium',
                      latestPrediction.direction === 'BULLISH'
                        ? 'border-[#22C55E]/30 bg-[#22C55E]/10 text-[#22C55E]'
                        : latestPrediction.direction === 'BEARISH'
                          ? 'border-[#EF4444]/30 bg-[#EF4444]/10 text-[#EF4444]'
                          : 'border-[#1E2430] bg-[#161B23] text-[#8B949E]'
                    )}
                  >
                    {latestPrediction.direction}
                  </span>
                </div>
                <div className="grid grid-cols-3 divide-x divide-[#1E2430] font-mono-num text-xs">
                  <div className="px-3 py-2.5">
                    <div className="text-[10px] uppercase text-[#8B949E]">Low</div>
                    <div className="mt-0.5 font-semibold text-[#EF4444]">
                      {formatCurrency(latestPrediction.predictedLow)}
                    </div>
                  </div>
                  <div className="px-3 py-2.5">
                    <div className="text-[10px] uppercase text-[#8B949E]">Median</div>
                    <div className="mt-0.5 font-semibold text-[#E6EAF0]">
                      {formatCurrency(latestPrediction.predictedMedian)}
                    </div>
                  </div>
                  <div className="px-3 py-2.5">
                    <div className="text-[10px] uppercase text-[#8B949E]">High</div>
                    <div className="mt-0.5 font-semibold text-[#22C55E]">
                      {formatCurrency(latestPrediction.predictedHigh)}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="px-3.5 py-3 text-xs text-[#8B949E]">
                No forecast generated for {selectedTicker} yet.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
