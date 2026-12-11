import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Cpu,
  Minus,
} from 'lucide-react';
import { api } from '../lib/api';
import { cn } from '../lib/cn';
import {
  formatCurrency,
  formatDateShort,
  formatPercent,
  formatRatioPercent,
} from '../lib/format';
import { useSelectedTicker } from '../context/TickerContext';
import { StockChart, type ForecastCone } from '../components/StockChart';
import type { MarketAnalysisResponse, ModelName, Prediction } from '../types/api';

const MODELS: Array<{ id: ModelName; label: string; subtitle: string }> = [
  { id: 'ensemble', label: 'Ensemble', subtitle: 'Stacked Meta-Learner' },
  { id: 'xgboost', label: 'XGBoost', subtitle: 'Gradient Boosted Trees' },
  { id: 'pytorch', label: 'PyTorch LSTM', subtitle: 'Sequence Attention' },
  { id: 'sklearn', label: 'Scikit-learn', subtitle: 'Ridge / RF Baseline' },
];

const HORIZONS = [1, 5, 20] as const;
const QUICK_TICKERS = ['NVDA', 'AAPL', 'MSFT', 'SPY', 'QQQ', 'JPM', 'XOM'];

export function PredictionsPage() {
  const { selectedTicker, setSelectedTicker } = useSelectedTicker();

  const [tickerInput, setTickerInput] = useState(selectedTicker);
  const [horizonDays, setHorizonDays] = useState<(typeof HORIZONS)[number]>(5);
  const [model, setModel] = useState<ModelName>('ensemble');

  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [analysis, setAnalysis] = useState<MarketAnalysisResponse | null>(null);
  const [recentHistory, setRecentHistory] = useState<Prediction[]>([]);

  const [generating, setGenerating] = useState(false);
  const [loadingChart, setLoadingChart] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTickerInput(selectedTicker);
  }, [selectedTicker]);

  useEffect(() => {
    let active = true;
    setLoadingChart(true);

    Promise.allSettled([
      api.market.analysis(selectedTicker, '3mo'),
      api.predictions.list({ ticker: selectedTicker }),
    ])
      .then(([analysisRes, listRes]) => {
        if (!active) return;
        if (analysisRes.status === 'fulfilled') {
          setAnalysis(analysisRes.value);
        }
        if (listRes.status === 'fulfilled') {
          const list = listRes.value.predictions ?? [];
          setRecentHistory(list);
          if (list.length > 0 && !prediction) {
            setPrediction(list[0]);
          }
        }
      })
      .finally(() => {
        if (active) setLoadingChart(false);
      });

    return () => {
      active = false;
    };
  }, [selectedTicker]);

  const handleGenerate = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const targetTicker = tickerInput.trim().toUpperCase() || selectedTicker;
    setSelectedTicker(targetTicker);
    setGenerating(true);
    setError(null);

    try {
      const [genRes, analysisRes] = await Promise.all([
        api.predictions.generate({
          ticker: targetTicker,
          horizonDays,
          model,
        }),
        api.market.analysis(targetTicker, '3mo'),
      ]);
      setPrediction(genRes.prediction);
      setAnalysis(analysisRes);
      setRecentHistory((prev) => [
        genRes.prediction,
        ...prev.filter((p) => p.id !== genRes.prediction.id),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate prediction');
    } finally {
      setGenerating(false);
    }
  };

  const forecastCone = useMemo<ForecastCone | null>(() => {
    if (!prediction || !analysis || analysis.candles.length === 0) return null;
    const lastCandle = analysis.candles[analysis.candles.length - 1];
    const baseTime = lastCandle.time.slice(0, 10);
    let targetTime = prediction.targetDate.slice(0, 10);
    if (targetTime <= baseTime) {
      const d = new Date(baseTime);
      d.setDate(d.getDate() + prediction.horizonDays);
      targetTime = d.toISOString().slice(0, 10);
    }
    return {
      baseTime,
      basePrice: prediction.basePrice,
      targetTime,
      low: prediction.predictedLow,
      median: prediction.predictedMedian,
      high: prediction.predictedHigh,
    };
  }, [prediction, analysis]);

  const rangeMetrics = useMemo(() => {
    if (!prediction) return { medianPos: 50, basePos: 50, expectedMovePct: 0 };
    const span = Math.max(0.0001, prediction.predictedHigh - prediction.predictedLow);
    const medianPos = Math.min(
      100,
      Math.max(0, ((prediction.predictedMedian - prediction.predictedLow) / span) * 100)
    );
    const basePos = Math.min(
      100,
      Math.max(0, ((prediction.basePrice - prediction.predictedLow) / span) * 100)
    );
    const expectedMovePct =
      prediction.basePrice > 0
        ? ((prediction.predictedMedian - prediction.basePrice) / prediction.basePrice) * 100
        : 0;
    return { medianPos, basePos, expectedMovePct };
  }, [prediction]);

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-lg font-semibold tracking-tight text-[#E6EAF0]">
            Price Predictions
          </h1>
          <span className="text-xs text-[#8B949E]">
            Confidence-bounded horizon forecasts &amp; feature attribution
          </span>
        </div>

        {prediction?.mode === 'technical_baseline_stub' && (
          <div
            data-testid="stub-mode-badge"
            className="inline-flex items-center gap-1.5 self-start rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 font-mono-num text-[11px] font-medium text-amber-300 sm:self-auto"
          >
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Technical Baseline Stub Mode</span>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs text-[#EF4444]"
        >
          {error}
        </div>
      )}

      {/* 2-Pane Analytical Workbench */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        {/* Left Config Column */}
        <div className="w-full shrink-0 space-y-4 lg:w-80">
          <form
            onSubmit={handleGenerate}
            className="divide-y divide-[#1E2430] overflow-hidden rounded-md border border-[#1E2430] bg-[#101319]"
          >
            {/* Ticker Input + Quick Symbols */}
            <div className="space-y-2.5 p-3.5">
              <label
                htmlFor="pred-ticker"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]"
              >
                Ticker Symbol
              </label>
              <input
                id="pred-ticker"
                name="ticker"
                type="text"
                value={tickerInput}
                onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
                spellCheck={false}
                autoCapitalize="characters"
                required
                className="h-9 w-full rounded-md border border-[#1E2430] bg-[#0B0D11] px-2.5 font-mono-num text-sm font-semibold uppercase text-[#E6EAF0] focus:border-[#EA4B17] focus:outline-none"
              />
              <div className="flex flex-wrap gap-1">
                {QUICK_TICKERS.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => {
                      setTickerInput(sym);
                      setSelectedTicker(sym);
                    }}
                    className={cn(
                      'rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-medium transition-colors',
                      tickerInput === sym
                        ? 'border-[#EA4B17] bg-[#161B23] text-[#E6EAF0]'
                        : 'border-[#1E2430] bg-[#0B0D11] text-[#8B949E] hover:text-[#E6EAF0]'
                    )}
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </div>

            {/* Horizon Segmented Bar */}
            <fieldset className="space-y-2 p-3.5">
              <legend className="text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
                Horizon
              </legend>
              <div className="grid grid-cols-3 divide-x divide-[#1E2430] overflow-hidden rounded-md border border-[#1E2430] bg-[#0B0D11]">
                {HORIZONS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={horizonDays === h}
                    onClick={() => setHorizonDays(h)}
                    className={cn(
                      'h-8 font-mono-num text-xs font-medium transition-colors',
                      horizonDays === h
                        ? 'border-b-2 border-b-[#EA4B17] bg-[#161B23] text-[#E6EAF0]'
                        : 'border-b-2 border-b-transparent text-[#8B949E] hover:bg-[#101319] hover:text-[#E6EAF0]'
                    )}
                  >
                    {h}D
                  </button>
                ))}
              </div>
            </fieldset>

            {/* Model Selector Rows */}
            <fieldset className="space-y-2 p-3.5">
              <legend className="text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]">
                Model Architecture
              </legend>
              <div className="divide-y divide-[#1E2430] overflow-hidden rounded-md border border-[#1E2430] bg-[#0B0D11]">
                {MODELS.map((m) => {
                  const selected = model === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setModel(m.id)}
                      className={cn(
                        'flex w-full items-center justify-between px-3 py-2 text-left transition-colors',
                        selected
                          ? 'border-l-2 border-l-[#EA4B17] bg-[#161B23] text-[#E6EAF0]'
                          : 'border-l-2 border-l-transparent text-[#8B949E] hover:bg-[#101319] hover:text-[#E6EAF0]'
                      )}
                    >
                      <span className="text-xs font-medium">{m.label}</span>
                      <span className="text-[11px] text-[#8B949E]">{m.subtitle}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Submit Action */}
            <div className="p-3.5">
              <button
                type="submit"
                disabled={generating}
                className="flex h-9 w-full items-center justify-center rounded-md bg-[#EA4B17] px-4 text-xs font-medium text-white transition-colors hover:bg-[#d64212] disabled:opacity-60"
              >
                {generating ? 'Running Forecast...' : 'Generate Prediction'}
              </button>
            </div>
          </form>

          {/* Recent Runs */}
          {recentHistory.length > 0 && (
            <section
              className="overflow-hidden rounded-md border border-[#1E2430] bg-[#101319]"
              aria-labelledby="recent-forecasts-heading"
            >
              <div className="border-b border-[#1E2430] px-3.5 py-2.5">
                <h2
                  id="recent-forecasts-heading"
                  className="text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]"
                >
                  Recent {selectedTicker} Runs
                </h2>
              </div>
              <div className="divide-y divide-[#1E2430]">
                {recentHistory.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPrediction(item)}
                    className={cn(
                      'flex w-full items-center justify-between px-3.5 py-2 text-left text-xs transition-colors',
                      prediction?.id === item.id
                        ? 'border-l-2 border-l-[#EA4B17] bg-[#161B23]'
                        : 'border-l-2 border-l-transparent hover:bg-[#161B23]/50'
                    )}
                  >
                    <div>
                      <div className="font-mono-num font-medium uppercase text-[#E6EAF0]">
                        {item.model} · {item.horizonDays}D
                      </div>
                      <div className="font-mono-num text-[11px] text-[#8B949E]">
                        {formatDateShort(item.targetDate)}
                      </div>
                    </div>
                    <span
                      className={cn(
                        'font-mono-num text-[11px] font-medium',
                        item.direction === 'BULLISH'
                          ? 'text-[#22C55E]'
                          : item.direction === 'BEARISH'
                            ? 'text-[#EF4444]'
                            : 'text-[#8B949E]'
                      )}
                    >
                      {item.direction}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Output Column */}
        <div className="min-w-0 flex-1 space-y-4">
          {prediction ? (
            <>
              {/* Forecast Summary Strip */}
              <section
                className="overflow-hidden rounded-md border border-[#1E2430] bg-[#101319]"
                aria-label="Forecast Summary"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2430] px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono-num text-sm font-bold text-[#E6EAF0]">
                      {prediction.ticker}
                    </span>
                    <span className="rounded-md border border-[#1E2430] bg-[#0B0D11] px-2 py-0.5 font-mono-num text-[11px] uppercase text-[#8B949E]">
                      {prediction.model} · {prediction.horizonDays}D
                    </span>
                    <span className="font-mono-num text-xs text-[#8B949E]">
                      Target {formatDateShort(prediction.targetDate)}
                    </span>
                  </div>

                  <span
                    data-testid="direction-badge"
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md border px-2.5 py-0.5 font-mono-num text-xs font-semibold',
                      prediction.direction === 'BULLISH'
                        ? 'border-[#22C55E]/35 bg-[#22C55E]/10 text-[#22C55E]'
                        : prediction.direction === 'BEARISH'
                          ? 'border-[#EF4444]/35 bg-[#EF4444]/10 text-[#EF4444]'
                          : 'border-[#1E2430] bg-[#161B23] text-[#8B949E]'
                    )}
                  >
                    {prediction.direction === 'BULLISH' ? (
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : prediction.direction === 'BEARISH' ? (
                      <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {prediction.direction}
                  </span>
                </div>

                <div className="grid grid-cols-2 divide-y divide-[#1E2430] sm:grid-cols-4 sm:divide-y-0 sm:divide-x">
                  <div className="px-4 py-2.5">
                    <div className="text-[11px] text-[#8B949E]">Base Price</div>
                    <div className="mt-0.5 font-mono-num text-sm font-semibold text-[#E6EAF0]">
                      {formatCurrency(prediction.basePrice)}
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-[11px] text-[#8B949E]">Expected Return</div>
                    <div
                      className={cn(
                        'mt-0.5 font-mono-num text-sm font-semibold',
                        rangeMetrics.expectedMovePct >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'
                      )}
                    >
                      {formatPercent(rangeMetrics.expectedMovePct)}
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-[11px] text-[#8B949E]">Model Confidence</div>
                    <div className="mt-0.5 font-mono-num text-sm font-semibold text-[#E6EAF0]">
                      {formatRatioPercent(prediction.confidence, 1)}
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-[11px] text-[#8B949E]">OOS Accuracy</div>
                    <div className="mt-0.5 font-mono-num text-sm font-semibold text-[#22C55E]">
                      {prediction.outOfSampleAccuracy !== null
                        ? formatRatioPercent(prediction.outOfSampleAccuracy, 1)
                        : '—'}
                    </div>
                  </div>
                </div>
              </section>

              {/* Chart with Forecast Cone */}
              <section
                className="overflow-hidden rounded-md border border-[#1E2430] bg-[#101319] p-4"
                aria-label="Forecast Cone Chart"
              >
                {loadingChart && !analysis ? (
                  <div className="flex h-[340px] items-center justify-center rounded-md border border-[#1E2430] bg-[#0B0D11] font-mono-num text-xs text-[#8B949E]">
                    Loading price history...
                  </div>
                ) : analysis ? (
                  <StockChart
                    ticker={analysis.ticker}
                    candles={analysis.candles}
                    indicators={analysis.indicators}
                    forecast={forecastCone}
                    height={340}
                  />
                ) : null}
              </section>

              {/* Minimalist Price Range Ruler */}
              <section
                className="overflow-hidden rounded-md border border-[#1E2430] bg-[#101319] p-4"
                aria-label="Price Range Ruler"
              >
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-semibold uppercase tracking-wider text-[#8B949E]">
                    Projected Price Interval
                  </span>
                  <span className="font-mono-num text-[11px] text-[#8B949E]">
                    Base marker vs. target bounds
                  </span>
                </div>

                {/* Ruler Track */}
                <div className="relative my-4 h-2 w-full rounded-sm bg-[#161B23] border border-[#1E2430]">
                  <div
                    className="absolute inset-y-0 left-0 bg-[#1E2430]"
                    style={{ width: `${rangeMetrics.medianPos}%` }}
                  />
                  {/* Base Price Tick */}
                  <div
                    className="absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-[#8B949E]"
                    style={{ left: `${rangeMetrics.basePos}%` }}
                    title={`Base: ${formatCurrency(prediction.basePrice)}`}
                  />
                  {/* Median Target Marker */}
                  <div
                    className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-[#E6EAF0] bg-[#EA4B17]"
                    style={{ left: `${rangeMetrics.medianPos}%` }}
                    title={`Median: ${formatCurrency(prediction.predictedMedian)}`}
                  />
                </div>

                <div className="grid grid-cols-3 divide-x divide-[#1E2430] border-t border-[#1E2430] pt-3 font-mono-num text-xs">
                  <div className="pr-3">
                    <div className="text-[10px] uppercase text-[#8B949E]">Low Bound</div>
                    <div className="mt-0.5 text-sm font-semibold text-[#EF4444]">
                      {formatCurrency(prediction.predictedLow)}
                    </div>
                  </div>
                  <div className="px-3 text-center">
                    <div className="text-[10px] uppercase text-[#8B949E]">Median Target</div>
                    <div className="mt-0.5 text-sm font-semibold text-[#E6EAF0]">
                      {formatCurrency(prediction.predictedMedian)}
                    </div>
                  </div>
                  <div className="pl-3 text-right">
                    <div className="text-[10px] uppercase text-[#8B949E]">High Bound</div>
                    <div className="mt-0.5 text-sm font-semibold text-[#22C55E]">
                      {formatCurrency(prediction.predictedHigh)}
                    </div>
                  </div>
                </div>
              </section>

              {/* Feature Drivers Hairline Table */}
              <section
                className="overflow-hidden rounded-md border border-[#1E2430] bg-[#101319]"
                aria-labelledby="feature-drivers-heading"
              >
                <div className="border-b border-[#1E2430] px-4 py-2.5">
                  <h2
                    id="feature-drivers-heading"
                    className="text-xs font-semibold uppercase tracking-wider text-[#E6EAF0]"
                  >
                    Feature Drivers
                  </h2>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#1E2430] bg-[#0B0D11] text-left text-[11px] uppercase tracking-wider text-[#8B949E]">
                        <th className="px-4 py-2 font-medium">Feature</th>
                        <th className="px-4 py-2 text-right font-medium">Reading</th>
                        <th className="px-4 py-2 text-right font-medium">Weight</th>
                        <th className="px-4 py-2 text-right font-medium">Bias</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2430]">
                      {prediction.featureDrivers.map((driver) => {
                        const pct = Math.min(100, Math.round(Math.abs(driver.impact) * 100));
                        return (
                          <tr key={driver.feature} className="hover:bg-[#161B23]/50">
                            <td className="px-4 py-2 font-medium text-[#E6EAF0]">
                              {driver.feature}
                            </td>
                            <td className="px-4 py-2 text-right font-mono-num text-[#E6EAF0]">
                              {driver.value}
                            </td>
                            <td className="px-4 py-2 text-right font-mono-num text-[#8B949E]">
                              <div className="inline-flex items-center gap-2">
                                <div className="h-1.5 w-16 overflow-hidden rounded-sm bg-[#161B23]">
                                  <div
                                    className={cn(
                                      'h-full',
                                      driver.direction === 'BULLISH'
                                        ? 'bg-[#22C55E]'
                                        : driver.direction === 'BEARISH'
                                          ? 'bg-[#EF4444]'
                                          : 'bg-[#8B949E]'
                                    )}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span>{pct}%</span>
                              </div>
                            </td>
                            <td
                              className={cn(
                                'px-4 py-2 text-right font-mono-num font-medium',
                                driver.direction === 'BULLISH'
                                  ? 'text-[#22C55E]'
                                  : driver.direction === 'BEARISH'
                                    ? 'text-[#EF4444]'
                                    : 'text-[#8B949E]'
                              )}
                            >
                              {driver.direction}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : (
            <div className="rounded-md border border-[#1E2430] bg-[#101319] p-8 text-center text-xs text-[#8B949E]">
              Select a ticker, horizon, and model architecture, then click{' '}
              <strong className="font-semibold text-[#E6EAF0]">Generate Prediction</strong> to
              compute the forecast cone.
            </div>
          )}

          {/* Analytical Disclaimer */}
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-md border border-[#1E2430] bg-[#101319] px-3.5 py-2.5 text-xs text-[#8B949E]"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EA4B17]" aria-hidden="true" />
            <p>
              <strong className="font-medium text-[#E6EAF0]">
                Analytical predictions only — not financial advice.
              </strong>{' '}
              Confidence intervals reflect statistical volatility bounds and historical indicator
              weights; actual market prices can fall outside projected ranges.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
