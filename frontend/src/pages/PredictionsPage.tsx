import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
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

  const abortRef = useRef<AbortController | null>(null);
  const lastAutoKeyRef = useRef('');
  const skipAutoKeyRef = useRef<string | null>(null);
  const modelRef = useRef(model);

  useEffect(() => {
    modelRef.current = model;
  }, [model]);

  useEffect(() => () => abortRef.current?.abort(), []);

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
          setPrediction((prev) =>
            prev && prev.ticker === selectedTicker ? prev : (list[0] ?? null)
          );
        }
      })
      .finally(() => {
        if (active) setLoadingChart(false);
      });

    return () => {
      active = false;
    };
  }, [selectedTicker]);

  const runPrediction = useCallback(
    async (symbol: string, horizon: number, modelId: ModelName) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setGenerating(true);
      setError(null);

      try {
        const genRes = await api.predictions.generate(
          { ticker: symbol, horizonDays: horizon, model: modelId },
          controller.signal
        );
        if (controller.signal.aborted) return;
        setPrediction(genRes.prediction);
        setRecentHistory((prev) => [
          genRes.prediction,
          ...prev.filter((p) => p.id !== genRes.prediction.id),
        ]);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Failed to generate prediction');
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          setGenerating(false);
        }
      }
    },
    []
  );

  // Auto-run the forecast whenever the ticker or horizon changes (plus the first load).
  useEffect(() => {
    const key = `${selectedTicker}:${horizonDays}`;
    if (lastAutoKeyRef.current === key) return;
    lastAutoKeyRef.current = key;
    if (skipAutoKeyRef.current === key) {
      skipAutoKeyRef.current = null;
      return;
    }
    void runPrediction(selectedTicker, horizonDays, modelRef.current);
  }, [selectedTicker, horizonDays, runPrediction]);

  const handleGenerate = (e?: FormEvent) => {
    if (e) e.preventDefault();
    const targetTicker = tickerInput.trim().toUpperCase() || selectedTicker;
    if (targetTicker !== selectedTicker) {
      skipAutoKeyRef.current = `${targetTicker}:${horizonDays}`;
    }
    setSelectedTicker(targetTicker);
    void runPrediction(targetTicker, horizonDays, model);
  };

  const cancelGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setGenerating(false);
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
          <h1 className="text-lg font-semibold tracking-tight text-[#E8EFF7]">
            Price Predictions
          </h1>
          <span className="text-xs text-[#A5B3C4]">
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
          className="rounded-md border border-[#F87171]/40 bg-[#F87171]/10 px-3.5 py-2.5 text-xs text-[#F87171]"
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
            className="divide-y divide-[#1D2836] overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]"
          >
            {/* Ticker Input + Quick Symbols */}
            <div className="space-y-2.5 p-3.5">
              <label
                htmlFor="pred-ticker"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[#A5B3C4]"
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
                className="h-9 w-full rounded-md border border-[#1D2836] bg-[#080D14] px-2.5 font-mono-num text-sm font-semibold uppercase text-[#E8EFF7] focus:border-[#4CC3F7] focus:outline-none"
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
                        ? 'border-[#4CC3F7] bg-[#141D28] text-[#E8EFF7]'
                        : 'border-[#1D2836] bg-[#080D14] text-[#A5B3C4] hover:text-[#E8EFF7]'
                    )}
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </div>

            {/* Horizon Segmented Bar */}
            <fieldset className="space-y-2 p-3.5">
              <legend className="text-[11px] font-semibold uppercase tracking-wider text-[#A5B3C4]">
                Horizon
              </legend>
              <div className="grid grid-cols-3 divide-x divide-[#1D2836] overflow-hidden rounded-md border border-[#1D2836] bg-[#080D14]">
                {HORIZONS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={horizonDays === h}
                    onClick={() => setHorizonDays(h)}
                    className={cn(
                      'h-8 font-mono-num text-xs font-medium transition-colors',
                      horizonDays === h
                        ? 'border-b-2 border-b-[#4CC3F7] bg-[#141D28] text-[#E8EFF7]'
                        : 'border-b-2 border-b-transparent text-[#A5B3C4] hover:bg-[#0E151E] hover:text-[#E8EFF7]'
                    )}
                  >
                    {h}D
                  </button>
                ))}
              </div>
            </fieldset>

            {/* Model Selector Rows */}
            <fieldset className="space-y-2 p-3.5">
              <legend className="text-[11px] font-semibold uppercase tracking-wider text-[#A5B3C4]">
                Model Architecture
              </legend>
              <div className="divide-y divide-[#1D2836] overflow-hidden rounded-md border border-[#1D2836] bg-[#080D14]">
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
                          ? 'border-l-2 border-l-[#4CC3F7] bg-[#141D28] text-[#E8EFF7]'
                          : 'border-l-2 border-l-transparent text-[#A5B3C4] hover:bg-[#0E151E] hover:text-[#E8EFF7]'
                      )}
                    >
                      <span className="text-xs font-medium">{m.label}</span>
                      <span className="text-[11px] text-[#A5B3C4]">{m.subtitle}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Submit Action */}
            <div className="space-y-2 p-3.5">
              <button
                type="submit"
                disabled={generating}
                className="flex h-9 w-full items-center justify-center rounded-md bg-[#4CC3F7] px-4 text-xs font-medium text-[#04121C] transition-colors hover:bg-[#6FD2F9] disabled:opacity-60"
              >
                {generating ? 'Running Forecast...' : 'Generate Prediction'}
              </button>
              {generating ? (
                <button
                  type="button"
                  onClick={cancelGeneration}
                  className="flex h-8 w-full items-center justify-center rounded-md border border-[#1D2836] bg-[#080D14] text-[11px] font-medium text-[#A5B3C4] transition-colors hover:border-[#F87171]/50 hover:text-[#F87171]"
                >
                  Stop Forecast
                </button>
              ) : (
                <p className="text-center text-[10px] leading-relaxed text-[#7E8FA3]">
                  Auto-runs when ticker or horizon changes
                </p>
              )}
            </div>
          </form>

          {/* Recent Runs */}
          {recentHistory.length > 0 && (
            <section
              className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]"
              aria-labelledby="recent-forecasts-heading"
            >
              <div className="border-b border-[#1D2836] px-3.5 py-2.5">
                <h2
                  id="recent-forecasts-heading"
                  className="text-[11px] font-semibold uppercase tracking-wider text-[#A5B3C4]"
                >
                  Recent {selectedTicker} Runs
                </h2>
              </div>
              <div className="divide-y divide-[#1D2836]">
                {recentHistory.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPrediction(item)}
                    className={cn(
                      'flex w-full items-center justify-between px-3.5 py-2 text-left text-xs transition-colors',
                      prediction?.id === item.id
                        ? 'border-l-2 border-l-[#4CC3F7] bg-[#141D28]'
                        : 'border-l-2 border-l-transparent hover:bg-[#141D28]/50'
                    )}
                  >
                    <div>
                      <div className="font-mono-num font-medium uppercase text-[#E8EFF7]">
                        {item.model} · {item.horizonDays}D
                      </div>
                      <div className="font-mono-num text-[11px] text-[#A5B3C4]">
                        {formatDateShort(item.targetDate)}
                      </div>
                    </div>
                    <span
                      className={cn(
                        'font-mono-num text-[11px] font-medium',
                        item.direction === 'BULLISH'
                          ? 'text-[#34D399]'
                          : item.direction === 'BEARISH'
                            ? 'text-[#F87171]'
                            : 'text-[#A5B3C4]'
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
                className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]"
                aria-label="Forecast Summary"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1D2836] px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono-num text-sm font-bold text-[#E8EFF7]">
                      {prediction.ticker}
                    </span>
                    <span className="rounded-md border border-[#1D2836] bg-[#080D14] px-2 py-0.5 font-mono-num text-[11px] uppercase text-[#A5B3C4]">
                      {prediction.model} · {prediction.horizonDays}D
                    </span>
                    <span className="font-mono-num text-xs text-[#A5B3C4]">
                      Target {formatDateShort(prediction.targetDate)}
                    </span>
                  </div>

                  <span
                    data-testid="direction-badge"
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md border px-2.5 py-0.5 font-mono-num text-xs font-semibold',
                      prediction.direction === 'BULLISH'
                        ? 'border-[#34D399]/35 bg-[#34D399]/10 text-[#34D399]'
                        : prediction.direction === 'BEARISH'
                          ? 'border-[#F87171]/35 bg-[#F87171]/10 text-[#F87171]'
                          : 'border-[#1D2836] bg-[#141D28] text-[#A5B3C4]'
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

                <div className="grid grid-cols-2 divide-y divide-[#1D2836] sm:grid-cols-4 sm:divide-y-0 sm:divide-x">
                  <div className="px-4 py-2.5">
                    <div className="text-[11px] text-[#A5B3C4]">Base Price</div>
                    <div className="mt-0.5 font-mono-num text-sm font-semibold text-[#E8EFF7]">
                      {formatCurrency(prediction.basePrice)}
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-[11px] text-[#A5B3C4]">Expected Return</div>
                    <div
                      className={cn(
                        'mt-0.5 font-mono-num text-sm font-semibold',
                        rangeMetrics.expectedMovePct >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
                      )}
                    >
                      {formatPercent(rangeMetrics.expectedMovePct)}
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-[11px] text-[#A5B3C4]">Model Confidence</div>
                    <div className="mt-0.5 font-mono-num text-sm font-semibold text-[#E8EFF7]">
                      {formatRatioPercent(prediction.confidence, 1)}
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-[11px] text-[#A5B3C4]">OOS Accuracy</div>
                    <div className="mt-0.5 font-mono-num text-sm font-semibold text-[#34D399]">
                      {prediction.outOfSampleAccuracy !== null
                        ? formatRatioPercent(prediction.outOfSampleAccuracy, 1)
                        : '—'}
                    </div>
                  </div>
                </div>
              </section>

              {/* Chart with Forecast Cone */}
              <section
                className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E] p-4"
                aria-label="Forecast Cone Chart"
              >
                {loadingChart && !analysis ? (
                  <div className="flex h-[340px] items-center justify-center rounded-md border border-[#1D2836] bg-[#080D14] font-mono-num text-xs text-[#A5B3C4]">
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
                className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E] p-4"
                aria-label="Price Range Ruler"
              >
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-semibold uppercase tracking-wider text-[#A5B3C4]">
                    Projected Price Interval
                  </span>
                  <span className="font-mono-num text-[11px] text-[#A5B3C4]">
                    Base marker vs. target bounds
                  </span>
                </div>

                {/* Ruler Track */}
                <div className="relative my-4 h-2 w-full rounded-sm bg-[#141D28] border border-[#1D2836]">
                  <div
                    className="absolute inset-y-0 left-0 bg-[#1D2836]"
                    style={{ width: `${rangeMetrics.medianPos}%` }}
                  />
                  {/* Base Price Tick */}
                  <div
                    className="absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-[#A5B3C4]"
                    style={{ left: `${rangeMetrics.basePos}%` }}
                    title={`Base: ${formatCurrency(prediction.basePrice)}`}
                  />
                  {/* Median Target Marker */}
                  <div
                    className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-[#E8EFF7] bg-[#4CC3F7]"
                    style={{ left: `${rangeMetrics.medianPos}%` }}
                    title={`Median: ${formatCurrency(prediction.predictedMedian)}`}
                  />
                </div>

                <div className="grid grid-cols-3 divide-x divide-[#1D2836] border-t border-[#1D2836] pt-3 font-mono-num text-xs">
                  <div className="pr-3">
                    <div className="text-[10px] uppercase text-[#A5B3C4]">Low Bound</div>
                    <div className="mt-0.5 text-sm font-semibold text-[#F87171]">
                      {formatCurrency(prediction.predictedLow)}
                    </div>
                  </div>
                  <div className="px-3 text-center">
                    <div className="text-[10px] uppercase text-[#A5B3C4]">Median Target</div>
                    <div className="mt-0.5 text-sm font-semibold text-[#E8EFF7]">
                      {formatCurrency(prediction.predictedMedian)}
                    </div>
                  </div>
                  <div className="pl-3 text-right">
                    <div className="text-[10px] uppercase text-[#A5B3C4]">High Bound</div>
                    <div className="mt-0.5 text-sm font-semibold text-[#34D399]">
                      {formatCurrency(prediction.predictedHigh)}
                    </div>
                  </div>
                </div>
              </section>

              {/* Feature Drivers Hairline Table */}
              <section
                className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]"
                aria-labelledby="feature-drivers-heading"
              >
                <div className="border-b border-[#1D2836] px-4 py-2.5">
                  <h2
                    id="feature-drivers-heading"
                    className="text-xs font-semibold uppercase tracking-wider text-[#E8EFF7]"
                  >
                    Feature Drivers
                  </h2>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#1D2836] bg-[#080D14] text-left text-[11px] uppercase tracking-wider text-[#A5B3C4]">
                        <th className="px-4 py-2 font-medium">Feature</th>
                        <th className="px-4 py-2 text-right font-medium">Reading</th>
                        <th className="px-4 py-2 text-right font-medium">Weight</th>
                        <th className="px-4 py-2 text-right font-medium">Bias</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1D2836]">
                      {prediction.featureDrivers.map((driver) => {
                        const pct = Math.min(100, Math.round(Math.abs(driver.impact) * 100));
                        return (
                          <tr key={driver.feature} className="hover:bg-[#141D28]/50">
                            <td className="px-4 py-2 font-medium text-[#E8EFF7]">
                              {driver.feature}
                            </td>
                            <td className="px-4 py-2 text-right font-mono-num text-[#E8EFF7]">
                              {driver.value}
                            </td>
                            <td className="px-4 py-2 text-right font-mono-num text-[#A5B3C4]">
                              <div className="inline-flex items-center gap-2">
                                <div className="h-1.5 w-16 overflow-hidden rounded-sm bg-[#141D28]">
                                  <div
                                    className={cn(
                                      'h-full',
                                      driver.direction === 'BULLISH'
                                        ? 'bg-[#34D399]'
                                        : driver.direction === 'BEARISH'
                                          ? 'bg-[#F87171]'
                                          : 'bg-[#A5B3C4]'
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
                                  ? 'text-[#34D399]'
                                  : driver.direction === 'BEARISH'
                                    ? 'text-[#F87171]'
                                    : 'text-[#A5B3C4]'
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
            <div className="rounded-md border border-[#1D2836] bg-[#0E151E] p-8 text-center text-xs text-[#A5B3C4]">
              Select a ticker, horizon, and model architecture, then click{' '}
              <strong className="font-semibold text-[#E8EFF7]">Generate Prediction</strong> to
              compute the forecast cone.
            </div>
          )}

          {/* Analytical Disclaimer */}
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-md border border-[#1D2836] bg-[#0E151E] px-3.5 py-2.5 text-xs text-[#A5B3C4]"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4CC3F7]" aria-hidden="true" />
            <p>
              <strong className="font-medium text-[#E8EFF7]">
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
