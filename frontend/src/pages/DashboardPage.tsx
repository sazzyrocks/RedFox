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
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-lg font-medium tracking-tight text-ink">
            Market Overview
          </h1>
          <span className="font-mono-num text-xs text-ink-2">
            {selectedTicker}
            {analysis?.name ? ` (${analysis.name})` : ''}
            {quote ? ` ${formatCurrency(quote.price)} ${formatPercent(quote.changePercent)}` : ''}
          </span>
        </div>

        <Link
          to="/predictions"
          className="inline-flex items-center gap-1.5 self-start bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:opacity-90 sm:self-auto"
        >
          <span>Run Forecast</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <section aria-label="Market Ticker Tape">
        <div className="grid grid-cols-2 divide-y divide-rule overflow-hidden border border-rule bg-paper-2 sm:grid-cols-3 sm:divide-y-0 sm:divide-x xl:grid-cols-6">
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
                    ? 'border-b-2 border-b-accent bg-paper-3'
                    : 'border-b-2 border-b-transparent hover:bg-paper-3/60'
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-mono-num text-xs font-medium text-ink">
                    {item.ticker}
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 font-mono-num text-[11px] font-medium',
                      !hasPrice
                        ? 'text-muted'
                        : positive
                          ? 'text-bullish'
                          : 'text-bearish'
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
                  <span className="font-mono-num text-sm font-medium text-ink">
                    {hasPrice ? formatCurrency(item.price) : '—'}
                  </span>
                  <span className="truncate text-[11px] text-muted">{item.name}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="border border-bearish/40 bg-bearish/10 px-3.5 py-2.5 text-xs text-bearish"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <div className="overflow-hidden border border-rule bg-paper-2">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num text-base font-medium text-ink">
                    {quote?.ticker || selectedTicker}
                  </span>
                  <span className="text-xs text-ink-2">{analysis?.name || quote?.name}</span>
                  {analysis?.source && (
                    <span className="border border-rule bg-paper-3 px-1.5 py-0.5 font-mono-num text-[11px] text-muted">
                      {analysis.source}
                    </span>
                  )}
                </div>

                {quote && (
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <span className="font-mono-num text-2xl font-medium text-ink">
                      {formatCurrency(quote.price)}
                    </span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-0.5 font-mono-num text-xs font-medium',
                        isUp ? 'text-bullish' : 'text-bearish'
                      )}
                    >
                      {isUp ? (
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {formatSignedCurrency(quote.change)} ({formatPercent(quote.changePercent)})
                    </span>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-num text-[11px] text-muted">
                      <span>
                        O <span className="text-ink">{formatCurrency(quote.open)}</span>
                      </span>
                      <span>
                        H <span className="text-ink">{formatCurrency(quote.high)}</span>
                      </span>
                      <span>
                        L <span className="text-ink">{formatCurrency(quote.low)}</span>
                      </span>
                      <span>
                        Vol <span className="text-ink">{formatCompactNumber(quote.volume)}</span>
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div
                className="inline-flex divide-x divide-rule border border-rule bg-paper-3"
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
                        ? 'border-b-2 border-b-accent bg-paper-2 text-ink'
                        : 'border-b-2 border-b-transparent text-muted hover:bg-paper-2/60 hover:text-ink'
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4">
              {loadingAnalysis && !analysis ? (
                <div className="flex h-[380px] items-center justify-center border border-rule bg-paper-3 font-mono-num text-xs text-muted">
                  Loading OHLCV &amp; technical indicators for {selectedTicker}…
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

        <div className="space-y-4 xl:col-span-4">
          <section
            className="overflow-hidden border border-rule bg-paper-2"
            aria-labelledby="technical-signals-heading"
          >
            <div className="flex items-center justify-between border-b border-rule px-3.5 py-2.5">
              <h2 id="technical-signals-heading" className="text-xs font-medium text-ink">
                Technical Signals
              </h2>
              <span
                className={cn(
                  'border px-2 py-0.5 font-mono-num text-[11px] font-medium',
                  trend?.regime?.includes('BULLISH')
                    ? 'border-bullish/30 bg-bullish/10 text-bullish'
                    : trend?.regime?.includes('BEARISH')
                      ? 'border-bearish/30 bg-bearish/10 text-bearish'
                      : 'border-rule bg-paper-3 text-ink-2'
                )}
              >
                {trend?.regime ?? 'NEUTRAL'}
                {trend?.score !== undefined ? ` (${trend.score > 0 ? '+' : ''}${trend.score})` : ''}
              </span>
            </div>

            <table className="w-full text-xs">
              <tbody className="divide-y divide-rule-2">
                <tr className="transition-colors hover:bg-paper-3/60">
                  <td className="px-3.5 py-2 text-ink-2">RSI (14)</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-ink">
                    <span>{formatNumber(latest?.rsi14, 1)}</span>
                    <span
                      className={cn(
                        'ml-2 text-[11px]',
                        (rsiValue ?? 50) >= 70
                          ? 'text-bearish'
                          : (rsiValue ?? 50) <= 30
                            ? 'text-bullish'
                            : 'text-muted'
                      )}
                    >
                      {rsiLabel}
                    </span>
                  </td>
                </tr>
                <tr className="transition-colors hover:bg-paper-3/60">
                  <td className="px-3.5 py-2 text-ink-2">MACD (12, 26, 9)</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-ink">
                    <span>{formatNumber(latest?.macd, 2)}</span>
                    <span className="ml-2 text-[11px] text-muted">
                      Sig {formatNumber(latest?.macdSignal, 2)}
                    </span>
                    <span
                      className={cn(
                        'ml-2 text-[11px]',
                        (latest?.macdHistogram ?? 0) >= 0 ? 'text-bullish' : 'text-bearish'
                      )}
                    >
                      H {formatNumber(latest?.macdHistogram, 2)}
                    </span>
                  </td>
                </tr>
                <tr className="transition-colors hover:bg-paper-3/60">
                  <td className="px-3.5 py-2 text-ink-2">SMA 20</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-ink">
                    {formatCurrency(latest?.sma20)}
                  </td>
                </tr>
                <tr className="transition-colors hover:bg-paper-3/60">
                  <td className="px-3.5 py-2 text-ink-2">SMA 50</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-ink">
                    {formatCurrency(latest?.sma50)}
                  </td>
                </tr>
                <tr className="transition-colors hover:bg-paper-3/60">
                  <td className="px-3.5 py-2 text-ink-2">SMA 200</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-ink">
                    {formatCurrency(latest?.sma200)}
                  </td>
                </tr>
                <tr className="transition-colors hover:bg-paper-3/60">
                  <td className="px-3.5 py-2 text-ink-2">ATR (14)</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-ink">
                    {formatCurrency(latest?.atr14)}
                  </td>
                </tr>
                <tr className="transition-colors hover:bg-paper-3/60">
                  <td className="px-3.5 py-2 text-ink-2">Regime</td>
                  <td className="px-3.5 py-2 text-right font-mono-num text-ink">
                    {trend?.regime ?? 'NEUTRAL'}
                    {trend?.signals?.[0] ? (
                      <span className="block truncate font-body text-[11px] text-muted">
                        {trend.signals[0]}
                      </span>
                    ) : null}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          <section
            className="overflow-hidden border border-rule bg-paper-2"
            aria-labelledby="watchlist-heading"
          >
            <div className="flex items-center justify-between border-b border-rule px-3.5 py-2.5">
              <h2 id="watchlist-heading" className="text-xs font-medium text-ink">
                Watchlist
              </h2>
              <span className="font-mono-num text-[11px] text-muted">
                {watchlist.length} symbols
              </span>
            </div>

            <form onSubmit={handleAddWatchlist} className="flex gap-2 border-b border-rule p-2.5">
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
                className="h-8 flex-1 border border-rule bg-paper px-2.5 font-mono-num text-xs text-ink placeholder-muted focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={watchlistBusy || !newWatchTicker.trim()}
                className="inline-flex h-8 items-center gap-1 border border-rule bg-paper-3 px-2.5 text-xs font-medium text-ink transition-colors hover:border-accent disabled:opacity-55"
              >
                <Plus className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>Add</span>
              </button>
            </form>

            <ul className="divide-y divide-rule-2">
              {watchlist.length === 0 ? (
                <li className="px-3.5 py-4 text-center text-xs text-muted">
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
                          ? 'border-l-2 border-l-accent bg-paper-3'
                          : 'hover:bg-paper-3/60'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedTicker(item.ticker)}
                        className="flex flex-1 items-center justify-between px-3.5 py-2 text-left"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="font-mono-num text-xs font-medium text-ink">
                            {item.ticker}
                          </div>
                          <div className="max-w-[130px] truncate text-[11px] text-muted">
                            {q?.name || 'Equity'}
                          </div>
                        </div>
                        <div className="text-right font-mono-num">
                          <div className="text-xs font-medium text-ink">
                            {q ? formatCurrency(q.price) : '—'}
                          </div>
                          {q && (
                            <div
                              className={cn(
                                'text-[11px]',
                                pos ? 'text-bullish' : 'text-bearish'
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
                        className="mr-2 p-1.5 text-muted transition-colors hover:bg-paper hover:text-bearish"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </section>

          <section
            className="overflow-hidden border border-rule bg-paper-2"
            aria-labelledby="portfolio-snap-heading"
          >
            <div className="flex items-center justify-between border-b border-rule px-3.5 py-2.5">
              <h2 id="portfolio-snap-heading" className="text-xs font-medium text-ink">
                Portfolio
              </h2>
              <Link
                to="/portfolio"
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
              >
                <span>Open Ledger</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {portfolio ? (
              <table className="w-full text-xs">
                <tbody className="divide-y divide-rule-2">
                  <tr className="transition-colors hover:bg-paper-3/60">
                    <td className="px-3.5 py-2 text-ink-2">Market Value</td>
                    <td className="px-3.5 py-2 text-right font-mono-num font-medium text-ink">
                      {formatCurrency(portfolio.totalValue)}
                    </td>
                  </tr>
                  <tr className="transition-colors hover:bg-paper-3/60">
                    <td className="px-3.5 py-2 text-ink-2">Unrealized P&amp;L</td>
                    <td
                      className={cn(
                        'px-3.5 py-2 text-right font-mono-num font-medium',
                        portfolio.unrealizedPnl >= 0 ? 'text-bullish' : 'text-bearish'
                      )}
                    >
                      {formatSignedCurrency(portfolio.unrealizedPnl)} ({formatPercent(portfolio.unrealizedPnlPercent)})
                    </td>
                  </tr>
                  <tr className="transition-colors hover:bg-paper-3/60">
                    <td className="px-3.5 py-2 text-ink-2">Realized P&amp;L</td>
                    <td
                      className={cn(
                        'px-3.5 py-2 text-right font-mono-num font-medium',
                        portfolio.realizedPnl >= 0 ? 'text-bullish' : 'text-bearish'
                      )}
                    >
                      {formatSignedCurrency(portfolio.realizedPnl)}
                    </td>
                  </tr>
                  <tr className="transition-colors hover:bg-paper-3/60">
                    <td className="px-3.5 py-2 text-ink-2">Active Positions</td>
                    <td className="px-3.5 py-2 text-right font-mono-num font-medium text-ink">
                      {portfolio.holdingsCount}
                    </td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <p className="px-3.5 py-3 text-xs text-muted">Loading portfolio metrics…</p>
            )}
          </section>

          <section
            className="overflow-hidden border border-rule bg-paper-2"
            aria-labelledby="prediction-snap-heading"
          >
            <div className="flex items-center justify-between border-b border-rule px-3.5 py-2.5">
              <h2 id="prediction-snap-heading" className="text-xs font-medium text-ink">
                Latest Forecast {selectedTicker}
              </h2>
              <Link
                to="/predictions"
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
              >
                <span>Predictions</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {latestPrediction ? (
              <div>
                <div className="flex items-center justify-between border-b border-rule px-3.5 py-2 text-xs">
                  <span className="font-mono-num text-ink-2">
                    {latestPrediction.model} ({latestPrediction.horizonDays}D)
                  </span>
                  <span
                    className={cn(
                      'border px-2 py-0.5 font-mono-num text-[11px] font-medium',
                      latestPrediction.direction === 'BULLISH'
                        ? 'border-bullish/30 bg-bullish/10 text-bullish'
                        : latestPrediction.direction === 'BEARISH'
                          ? 'border-bearish/30 bg-bearish/10 text-bearish'
                          : 'border-rule bg-paper-3 text-ink-2'
                    )}
                  >
                    {latestPrediction.direction}
                  </span>
                </div>
                <div className="grid grid-cols-3 divide-x divide-rule font-mono-num text-xs">
                  <div className="px-3 py-2.5">
                    <div className="text-[11px] text-muted">Low</div>
                    <div className="mt-0.5 font-medium text-bearish">
                      {formatCurrency(latestPrediction.predictedLow)}
                    </div>
                  </div>
                  <div className="px-3 py-2.5">
                    <div className="text-[11px] text-muted">Median</div>
                    <div className="mt-0.5 font-medium text-ink">
                      {formatCurrency(latestPrediction.predictedMedian)}
                    </div>
                  </div>
                  <div className="px-3 py-2.5">
                    <div className="text-[11px] text-muted">High</div>
                    <div className="mt-0.5 font-medium text-bullish">
                      {formatCurrency(latestPrediction.predictedHigh)}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="px-3.5 py-3 text-xs text-muted">
                No forecast generated for {selectedTicker} yet.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
