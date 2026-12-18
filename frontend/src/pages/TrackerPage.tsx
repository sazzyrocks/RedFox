import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import { cn } from '../lib/cn';
import { formatCurrency, formatDateShort, formatNumber } from '../lib/format';
import type { ModelName, Prediction, PredictionMetricsResponse } from '../types/api';

const MODEL_LABELS: Record<ModelName, string> = {
  ensemble: 'Ensemble',
  xgboost: 'XGBoost',
  pytorch: 'PyTorch LSTM',
  sklearn: 'Scikit-learn',
};

export function TrackerPage() {
  const [metrics, setMetrics] = useState<PredictionMetricsResponse | null>(null);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTracker = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [metricsRes, listRes] = await Promise.all([
        api.predictions.metrics(),
        api.predictions.list(),
      ]);
      setMetrics(metricsRes);
      setPredictions(listRes.predictions ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load model metrics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTracker();
  }, [loadTracker]);

  const handleEvaluateDue = async () => {
    setEvaluating(true);
    setStatusMessage(null);
    setError(null);
    try {
      const res = await api.predictions.evaluate();
      setStatusMessage(
        res.evaluatedCount > 0
          ? `Evaluated ${res.evaluatedCount} due prediction${res.evaluatedCount === 1 ? '' : 's'} against market closes.`
          : 'No pending due predictions required evaluation right now.'
      );
      await loadTracker();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation run failed');
    } finally {
      setEvaluating(false);
    }
  };

  const sortedModels = [...(metrics?.models ?? [])].sort(
    (a, b) => b.directionalAccuracy - a.directionalAccuracy
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-rule pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-medium tracking-tight text-ink">
            Model Performance Tracker
          </h1>
          <p className="mt-0.5 text-xs text-ink-2">
            Out-of-sample forecast accountability, model comparison leaderboard, and evaluation audit log.
          </p>
        </div>

        <button
          type="button"
          onClick={handleEvaluateDue}
          disabled={evaluating}
          className="inline-flex items-center gap-1.5 bg-accent px-3.5 py-2 text-xs font-medium text-accent-ink transition-colors hover:opacity-90 active:scale-[0.98] disabled:opacity-55"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', evaluating && 'animate-spin')} aria-hidden="true" />
          <span>{evaluating ? 'Evaluating Due…' : 'Evaluate Due Predictions'}</span>
        </button>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="border border-bullish/40 bg-bullish/10 px-4 py-2.5 text-xs text-bullish"
        >
          {statusMessage}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="border border-bearish/40 bg-bearish/10 px-4 py-2.5 text-xs text-bearish"
        >
          {error}
        </div>
      )}

      {metrics && (
        <section
          aria-label="Overall Model Accuracy Summary"
          className="grid grid-cols-2 divide-y divide-rule border border-rule bg-paper-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0"
        >
          <div className="px-4 py-3.5">
            <div className="text-xs font-medium text-muted">
              Total Evaluated
            </div>
            <div className="mt-1 font-mono-num text-xl font-medium text-ink">
              {metrics.overall.evaluatedPredictions}{' '}
              <span className="text-xs font-normal text-muted">
                / {metrics.overall.totalPredictions}
              </span>
            </div>
            <div className="mt-1 font-mono-num text-[11px] text-ink-2">
              {metrics.overall.pendingPredictions} pending target date
            </div>
          </div>

          <div className="px-4 py-3.5 max-lg:border-l max-lg:border-rule">
            <div className="text-xs font-medium text-muted">
              Directional Accuracy
            </div>
            <div className="mt-1 font-mono-num text-xl font-medium text-bullish">
              {formatNumber(metrics.overall.directionalAccuracy, 1)}%
            </div>
            <div className="mt-1 font-mono-num text-[11px] text-ink-2">Aggregate win rate</div>
          </div>

          <div className="px-4 py-3.5">
            <div className="text-xs font-medium text-muted">
              Mean Absolute Error
            </div>
            <div className="mt-1 font-mono-num text-xl font-medium text-ink">
              {formatCurrency(metrics.overall.mae)}
            </div>
            <div className="mt-1 font-mono-num text-[11px] text-ink-2">
              MAPE {formatNumber(metrics.overall.mape, 2)}%
            </div>
          </div>

          <div className="px-4 py-3.5 max-lg:border-l max-lg:border-rule">
            <div className="text-xs font-medium text-muted">
              Range Hit Rate
            </div>
            <div className="mt-1 font-mono-num text-xl font-medium text-accent">
              {formatNumber(metrics.overall.rangeHitRate, 1)}%
            </div>
            <div className="mt-1 font-mono-num text-[11px] text-ink-2">Close inside [Low, High]</div>
          </div>
        </section>
      )}

      <section
        className="overflow-hidden border border-rule bg-paper-2"
        aria-labelledby="leaderboard-heading"
      >
        <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
          <h2 id="leaderboard-heading" className="text-xs font-medium text-ink">
            Model Leaderboard
          </h2>
          <span className="text-xs text-ink-2">Ranked by directional accuracy</span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="leaderboard-heading"
          className="rf-table-wrapper rf-responsive-table"
        >
          <table>
            <thead>
              <tr className="border-b border-rule bg-paper-3 text-left text-xs font-medium text-muted">
                <th scope="col" className="px-4 py-2.5">Rank</th>
                <th scope="col" className="px-4 py-2.5">Model</th>
                <th scope="col" className="px-4 py-2.5 text-right">Evaluated</th>
                <th scope="col" className="px-4 py-2.5 text-right">Pending</th>
                <th scope="col" className="px-4 py-2.5 text-right">Directional Acc</th>
                <th scope="col" className="px-4 py-2.5 text-right">MAE ($)</th>
                <th scope="col" className="px-4 py-2.5 text-right">MAPE (%)</th>
                <th scope="col" className="px-4 py-2.5 text-right">Range Hit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule-2 text-xs">
              {loading && !metrics ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={8} className="px-4 py-3">
                      <div className="h-4 w-full animate-pulse bg-paper-3" />
                    </td>
                  </tr>
                ))
              ) : sortedModels.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted">
                    No model metrics available yet.
                  </td>
                </tr>
              ) : (
                sortedModels.map((row, idx) => (
                  <tr key={row.model} className="transition-colors hover:bg-paper-3/60">
                    <td data-label="Rank" className="px-4 py-2.5 font-mono-num">
                      <span
                        className={cn(
                          'inline-flex border px-1.5 py-0.5 text-[11px] font-medium',
                          idx === 0
                            ? 'border-accent/40 bg-accent/15 text-accent'
                            : 'border-rule bg-paper text-ink-2'
                        )}
                      >
                        #{idx + 1}
                      </span>
                    </td>
                    <td data-label="Model" className="px-4 py-2.5 font-medium text-ink">
                      {MODEL_LABELS[row.model] || row.model}
                    </td>
                    <td data-label="Evaluated" className="px-4 py-2.5 text-right font-mono-num text-ink">
                      {row.evaluatedPredictions}
                    </td>
                    <td data-label="Pending" className="px-4 py-2.5 text-right font-mono-num text-ink-2">
                      {row.pendingPredictions}
                    </td>
                    <td data-label="Directional Acc" className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <div className="hidden h-1.5 w-20 overflow-hidden bg-paper-3 sm:block">
                          <div
                            className="h-full bg-bullish"
                            style={{ width: `${Math.min(100, Math.max(0, row.directionalAccuracy))}%` }}
                          />
                        </div>
                        <span className="w-12 text-right font-mono-num font-medium text-bullish">
                          {formatNumber(row.directionalAccuracy, 1)}%
                        </span>
                      </div>
                    </td>
                    <td data-label="MAE ($)" className="px-4 py-2.5 text-right font-mono-num text-ink">
                      {formatCurrency(row.mae)}
                    </td>
                    <td data-label="MAPE (%)" className="px-4 py-2.5 text-right font-mono-num text-ink-2">
                      {formatNumber(row.mape, 2)}%
                    </td>
                    <td data-label="Range Hit" className="px-4 py-2.5 text-right font-mono-num font-medium text-accent">
                      {formatNumber(row.rangeHitRate, 1)}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section
        className="overflow-hidden border border-rule bg-paper-2"
        aria-labelledby="audit-heading"
      >
        <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
          <h2 id="audit-heading" className="text-xs font-medium text-ink">
            Prediction Audit Log
          </h2>
          <span className="font-mono-num text-xs text-ink-2">
            {predictions.length} records
          </span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="audit-heading"
          className="rf-table-wrapper rf-responsive-table max-h-[460px]"
        >
          <table>
            <thead>
              <tr className="border-b border-rule bg-paper-3 text-left text-xs font-medium text-muted">
                <th scope="col" className="px-4 py-2.5">Target Date</th>
                <th scope="col" className="px-4 py-2.5">Ticker</th>
                <th scope="col" className="px-4 py-2.5">Model</th>
                <th scope="col" className="px-4 py-2.5">Horizon</th>
                <th scope="col" className="px-4 py-2.5 text-right">Predicted Median</th>
                <th scope="col" className="px-4 py-2.5 text-right">Actual Close</th>
                <th scope="col" className="px-4 py-2.5 text-right">Abs Error</th>
                <th scope="col" className="px-4 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule-2 text-xs">
              {predictions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted">
                    No forecasts recorded yet.
                  </td>
                </tr>
              ) : (
                predictions.map((p) => {
                  const ev = p.evaluation;
                  return (
                    <tr key={p.id} className="transition-colors hover:bg-paper-3/60">
                      <td data-label="Target Date" className="px-4 py-2.5 font-mono-num text-ink-2">
                        {formatDateShort(p.targetDate)}
                      </td>
                      <td data-label="Ticker" className="px-4 py-2.5 font-mono-num font-medium text-ink">
                        {p.ticker}
                      </td>
                      <td data-label="Model" className="px-4 py-2.5 text-ink">
                        {MODEL_LABELS[p.model] || p.model}
                      </td>
                      <td data-label="Horizon" className="px-4 py-2.5 font-mono-num text-ink-2">
                        {p.horizonDays}D ({p.direction})
                      </td>
                      <td data-label="Predicted Median" className="px-4 py-2.5 text-right font-mono-num text-ink">
                        {formatCurrency(p.predictedMedian)}
                      </td>
                      <td data-label="Actual Close" className="px-4 py-2.5 text-right font-mono-num text-ink">
                        {ev ? formatCurrency(ev.actualClose) : '—'}
                      </td>
                      <td data-label="Abs Error" className="px-4 py-2.5 text-right font-mono-num text-ink-2">
                        {ev
                          ? `${formatCurrency(ev.absoluteError)} (${formatNumber(ev.percentageError, 2)}%)`
                          : '—'}
                      </td>
                      <td data-label="Status" className="px-4 py-2.5">
                        {ev ? (
                          <div className="flex items-center gap-1.5">
                            {ev.directionCorrect ? (
                              <span className="inline-flex border border-bullish/30 bg-bullish/10 px-1.5 py-0.5 font-mono-num text-[11px] font-medium text-bullish">
                                Hit
                              </span>
                            ) : (
                              <span className="inline-flex border border-bearish/30 bg-bearish/10 px-1.5 py-0.5 font-mono-num text-[11px] font-medium text-bearish">
                                Miss
                              </span>
                            )}
                            {ev.withinRange && (
                              <span className="border border-rule bg-paper px-1.5 py-0.5 font-mono-num text-[11px] text-ink-2">
                                In band
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex border border-rule bg-paper-3 px-1.5 py-0.5 font-mono-num text-[11px] font-medium text-ink-2">
                            Pending
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
