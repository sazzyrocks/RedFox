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
import { formatCurrency, formatDateShort, formatRatioPercent } from '../lib/format';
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

  const modelRef = useRef<ModelName>(model);
  modelRef.current = model;
  const abortRef = useRef<AbortController | null>(null);
  const lastAutoKeyRef = useRef<string | null>(null);
  const skipAutoKeyRef = useRef<string | null>(null);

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
          setPrediction((current) => {
            if (current && current.ticker === selectedTicker) return current;
            return list[0] ?? null;
          });
        }
      })
      .finally(() => {
        if (active) setLoadingChart(false);
      });

    return () => {
      active = false;
    };
  }, [selectedTicker]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const runPrediction = useCallback(
    async (targetTicker: string, targetHorizon: number, targetModel: ModelName) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setGenerating(true);
      setError(null);

      try {
        const [genRes, analysisRes] = await Promise.all([
          api.predictions.generate(
            {
              ticker: targetTicker,
              horizonDays: targetHorizon,
              model: targetModel,
            },
            controller.signal
          ),
          api.market.analysis(targetTicker, '3mo'),
        ]);
        if (controller.signal.aborted) return;
        setPrediction(genRes.prediction);
        setAnalysis(analysisRes);
        setRecentHistory((prev) => [
          genRes.prediction,
          ...prev.filter((p) => p.id !== genRes.prediction.id),
        ]);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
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
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-lg font-medium tracking-tight text-ink">
            Price Predictions
          </h1>
          <span className="text-xs text-muted">
            Confidence-bounded horizon forecasts &amp; feature attribution
          </span>
        </div>

        {prediction?.mode === 'technical_baseline_stub' && (
          <div
            data-testid="stub-mode-badge"
            className="inline-flex items-center gap-1.5 self-start border border-warning/40 bg-warning/10 px-2.5 py-1 font-mono-num text-[11px] font-medium text-warning sm:self-auto"
          >
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Technical Baseline Stub Mode</span>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="border border-bearish/40 bg-bearish/10 px-3.5 py-2.5 text-xs text-bearish"
        >
          {error}
        </div>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="w-full shrink-0 space-y-4 lg:w-80">
          <form
            onSubmit={handleGenerate}
            className="divide-y divide-rule overflow-hidden border border-rule bg-paper-2"
          >
            <div className="space-y-2.5 p-3.5">
              <label
                htmlFor="pred-ticker"
                className="block text-xs font-medium text-ink-2"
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
                className="h-9 w-full border border-rule bg-paper px-2.5 font-mono-num text-sm font-medium text-ink focus:border-accent focus:outline-none"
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
                      'border px-2 py-0.5 font-mono-num text-[11px] font-medium transition-colors',
                      tickerInput === sym
                        ? 'border-accent bg-paper-3 text-ink'
                        : 'border-rule bg-paper text-muted hover:text-ink'
                    )}
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </div>

            <fieldset className="space-y-2 p-3.5">
              <legend className="text-xs font-medium text-ink-2">
                Horizon
              </legend>
              <div className="grid grid-cols-3 divide-x divide-rule border border-rule bg-paper-3">
                {HORIZONS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={horizonDays === h}
                    onClick={() => setHorizonDays(h)}
                    className={cn(
                      'h-8 font-mono-num text-xs font-medium transition-colors',
                      horizonDays === h
                        ? 'border-b-2 border-b-accent bg-paper-2 text-ink'
                        : 'border-b-2 border-b-transparent text-muted hover:bg-paper-2/60 hover:text-ink'
                    )}
                  >
                    {h}D
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="space-y-2 p-3.5">
              <legend className="text-xs font-medium text-ink-2">
                Model Architecture
              </legend>
              <div className="divide-y divide-rule border border-rule bg-paper-3">
                {MODELS.map((m) => {
                  const selected = model === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setModel(m.id)}
                      className={cn(
                        'flex w-full items-center justify-between border-l-2 px-3 py-2 text-left transition-colors',
                        selected
                          ? 'border-l-accent bg-paper-2 text-ink'
                          : 'border-l-transparent text-ink-2 hover:bg-paper-2/60 hover:text-ink'
                      )}
                    >
                      <span className="text-xs font-medium">{m.label}</span>
                      <span className="text-[11px] text-muted">{m.subtitle}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="space-y-2 p-3.5">
              <button
                type="submit"
                disabled={generating}
                className="flex h-9 w-full items-center justify-center bg-accent px-4 text-xs font-medium text-accent-ink transition-colors hover:opacity-90 disabled:opacity-55"
              >
                {generating ? 'Running Forecast…' : 'Generate Prediction'}
              </button>
              {generating ? (
                <button
                  type="button"
                  onClick={cancelGeneration}
                  className="flex h-8 w-full items-center justify-center border border-rule bg-paper-3 text-xs font-medium text-ink-2 transition-colors hover:border-bearish/50 hover:text-bearish"
                >
                  Stop Forecast
                </button>
              ) : (
                <p className="text-center text-[11px] leading-relaxed text-muted">
                  Auto-runs when ticker or horizon changes
                </p>
              )}
            </div>
          </form>

          {recentHistory.length > 0 && (
            <section
              className="overflow-hidden border border-rule bg-paper-2"
              aria-labelledby="recent-forecasts-heading"
            >
              <div className="border-b border-rule px-3.5 py-2.5">
                <h2
                  id="recent-forecasts-heading"
                  className="text-xs font-medium text-ink-2"
                >
                  Recent {selectedTicker} Runs
                </h2>
              </div>
              <div className="divide-y divide-rule-2">
                {recentHistory.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPrediction(item)}
                    className={cn(
                      'flex w-full items-center justify-between border-l-2 px-3.5 py-2 text-left text-xs transition-colors',
                      prediction?.id === item.id
                        ? 'border-l-accent bg-paper-3'
                        : 'border-l-transparent hover:bg-paper-3/60'
                    )}
                  >
                    <div>
                      <div className="font-mono-num font-medium text-ink">
                        {item.model} ({item.horizonDays}D)
                      </div>
                      <div className="font-mono-num text-[11px] text-muted">
                        {formatDateShort(item.targetDate)}
                      </div>
                    </div>
                    <span
                      className={cn(
                        'font-mono-num text-[11px] font-medium',
                        item.direction === 'BULLISH'
                          ? 'text-bullish'
                          : item.direction === 'BEARISH'
                            ? 'text-bearish'
                            : 'text-muted'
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

        <div className="min-w-0 flex-1 space-y-4">
          {prediction ? (
            <>
              <section
                className="overflow-hidden border border-rule bg-paper-2"
                aria-label="Forecast Summary"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono-num text-sm font-medium text-ink">
                      {prediction.ticker}
                    </span>
                    <span className="border border-rule bg-paper-3 px-2 py-0.5 font-mono-num text-[11px] text-ink-2">
                      {prediction.model} ({prediction.horizonDays}D)
                    </span>
                    <span className="font-mono-num text-xs text-muted">
                      Target {formatDateShort(prediction.targetDate)}
                    </span>
                  </div>

                  <span
                    data-testid="direction-badge"
                    className={cn(
                      'inline-flex items-center gap-1 border px-2.5 py-0.5 font-mono-num text-xs font-medium',
                      prediction.direction === 'BULLISH'
                        ? 'border-bullish/35 bg-bullish/10 text-bullish'
                        : prediction.direction === 'BEARISH'
                          ? 'border-bearish/35 bg-bearish/10 text-bearish'
                          : 'border-rule bg-paper-3 text-ink-2'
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

                <div className="grid grid-cols-2 divide-y divide-rule sm:grid-cols-4 sm:divide-y-0 sm:divide-x">
                  <div className="px-4 py-2.5">
                    <div className="text-xs text-muted">Base Price</div>
                    <div className="mt-0.5 font-mono-num text-sm font-medium text-ink">
                      {formatCurrency(prediction.basePrice)}
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-xs text-muted">Expected Return</div>
                    <div
                      className={cn(
                        'mt-0.5 font-mono-num text-sm font-medium',
                        rangeMetrics.expectedMovePct >= 0 ? 'text-bullish' : 'text-bearish'
                      )}
                    >
                      {rangeMetrics.expectedMovePct >= 0 ? '+' : ''}
                      {rangeMetrics.expectedMovePct.toFixed(2)}%
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-xs text-muted">Model Confidence</div>
                    <div className="mt-0.5 font-mono-num text-sm font-medium text-ink">
                      {formatRatioPercent(prediction.confidence, 1)}
                    </div>
                  </div>
                  <div className="px-4 py-2.5">
                    <div className="text-xs text-muted">OOS Accuracy</div>
                    <div className="mt-0.5 font-mono-num text-sm font-medium text-bullish">
                      {prediction.outOfSampleAccuracy !== null
                        ? formatRatioPercent(prediction.outOfSampleAccuracy, 1)
                        : '—'}
                    </div>
                  </div>
                </div>
              </section>

              <section
                className="overflow-hidden border border-rule bg-paper-2 p-4"
                aria-label="Forecast Cone Chart"
              >
                {loadingChart && !analysis ? (
                  <div className="flex h-[340px] items-center justify-center border border-rule bg-paper-3 font-mono-num text-xs text-muted">
                    Loading price history…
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

              <section
                className="overflow-hidden border border-rule bg-paper-2 p-4"
                aria-label="Price Range Ruler"
              >
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-medium text-ink">
                    Projected Price Interval
                  </span>
                  <span className="font-mono-num text-[11px] text-muted">
                    Base marker vs. target bounds
                  </span>
                </div>

                <div className="relative my-4 h-2 w-full border border-rule bg-paper-3">
                  <div
                    className="absolute inset-y-0 left-0 bg-rule"
                    style={{ width: `${rangeMetrics.medianPos}%` }}
                  />
                  <div
                    className="absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-ink-2"
                    style={{ left: `${rangeMetrics.basePos}%` }}
                    title={`Base: ${formatCurrency(prediction.basePrice)}`}
                  />
                  <div
                    className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 border border-ink bg-accent"
                    style={{ left: `${rangeMetrics.medianPos}%` }}
                    title={`Median: ${formatCurrency(prediction.predictedMedian)}`}
                  />
                </div>

                <div className="grid grid-cols-3 divide-x divide-rule border-t border-rule pt-3 font-mono-num text-xs">
                  <div className="pr-3">
                    <div className="text-[11px] text-muted">Low Bound</div>
                    <div className="mt-0.5 text-sm font-medium text-bearish">
                      {formatCurrency(prediction.predictedLow)}
                    </div>
                  </div>
                  <div className="px-3 text-center">
                    <div className="text-[11px] text-muted">Median Target</div>
                    <div className="mt-0.5 text-sm font-medium text-ink">
                      {formatCurrency(prediction.predictedMedian)}
                    </div>
                  </div>
                  <div className="pl-3 text-right">
                    <div className="text-[11px] text-muted">High Bound</div>
                    <div className="mt-0.5 text-sm font-medium text-bullish">
                      {formatCurrency(prediction.predictedHigh)}
                    </div>
                  </div>
                </div>
              </section>

              <section
                className="overflow-hidden border border-rule bg-paper-2"
                aria-labelledby="feature-drivers-heading"
              >
                <div className="border-b border-rule px-4 py-2.5">
                  <h2
                    id="feature-drivers-heading"
                    className="text-xs font-medium text-ink"
                  >
                    Feature Drivers
                  </h2>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-rule bg-paper-3 text-left text-xs text-muted">
                        <th className="px-4 py-2 font-medium">Feature</th>
                        <th className="px-4 py-2 text-right font-medium">Reading</th>
                        <th className="px-4 py-2 text-right font-medium">Weight</th>
                        <th className="px-4 py-2 text-right font-medium">Bias</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rule-2">
                      {prediction.featureDrivers.map((driver) => {
                        const pct = Math.min(100, Math.round(Math.abs(driver.impact) * 100));
                        return (
                          <tr key={driver.feature} className="transition-colors hover:bg-paper-3/60">
                            <td className="px-4 py-2 font-medium text-ink">
                              {driver.feature}
                            </td>
                            <td className="px-4 py-2 text-right font-mono-num text-ink">
                              {driver.value}
                            </td>
                            <td className="px-4 py-2 text-right font-mono-num text-muted">
                              <div className="inline-flex items-center gap-2">
                                <div className="h-1.5 w-16 overflow-hidden bg-paper-3">
                                  <div
                                    className={cn(
                                      'h-full',
                                      driver.direction === 'BULLISH'
                                        ? 'bg-bullish'
                                        : driver.direction === 'BEARISH'
                                          ? 'bg-bearish'
                                          : 'bg-muted'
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
                                  ? 'text-bullish'
                                  : driver.direction === 'BEARISH'
                                    ? 'text-bearish'
                                    : 'text-muted'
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
            <div className="border border-rule bg-paper-2 p-8 text-center text-xs text-muted">
              Select a ticker, horizon, and model architecture, then click{' '}
              <strong className="font-medium text-ink">Generate Prediction</strong> to
              compute the forecast cone.
            </div>
          )}

          <div
            role="note"
            className="flex items-start gap-2.5 border border-rule bg-paper-2 px-3.5 py-2.5 text-xs text-ink-2"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
            <p>
              <strong className="font-medium text-ink">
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
