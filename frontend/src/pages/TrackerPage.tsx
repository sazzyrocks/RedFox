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
      <div className="flex flex-col gap-3 border-b border-[#1E2430] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#E6EAF0]">
            Model Performance Tracker
          </h1>
          <p className="mt-0.5 text-xs text-[#8B949E]">
            Out-of-sample forecast accountability, model comparison leaderboard, and evaluation audit log.
          </p>
        </div>

        <button
          type="button"
          onClick={handleEvaluateDue}
          disabled={evaluating}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#EA4B17] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#d44112] active:scale-[0.98] disabled:opacity-60"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', evaluating && 'animate-spin')} aria-hidden="true" />
          <span>{evaluating ? 'Evaluating Due...' : 'Evaluate Due Predictions'}</span>
        </button>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-md border border-[#22C55E]/40 bg-[#22C55E]/10 px-4 py-2.5 text-xs text-[#86EFAC]"
        >
          {statusMessage}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-2.5 text-xs text-[#FCA5A5]"
        >
          {error}
        </div>
      )}

      {/* 4-Column Hairline Accuracy Strip */}
      {metrics && (
        <section
          aria-label="Overall Model Accuracy Summary"
          className="grid grid-cols-2 divide-y divide-[#1E2430] rounded-md border border-[#1E2430] bg-[#101319] lg:grid-cols-4 lg:divide-x lg:divide-y-0"
        >
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#636C76]">
              Total Evaluated
            </div>
            <div className="mt-1 font-mono-num text-xl font-semibold text-[#E6EAF0]">
              {metrics.overall.evaluatedPredictions}{' '}
              <span className="text-xs font-normal text-[#636C76]">
                / {metrics.overall.totalPredictions}
              </span>
            </div>
            <div className="mt-1 font-mono-num text-[11px] text-[#8B949E]">
              {metrics.overall.pendingPredictions} pending target date
            </div>
          </div>

          <div className="px-4 py-3.5 max-lg:border-l max-lg:border-[#1E2430]">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#636C76]">
              Directional Accuracy
            </div>
            <div className="mt-1 font-mono-num text-xl font-semibold text-[#22C55E]">
              {formatNumber(metrics.overall.directionalAccuracy, 1)}%
            </div>
            <div className="mt-1 font-mono-num text-[11px] text-[#8B949E]">Aggregate win rate</div>
          </div>

          <div className="px-4 py-3.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#636C76]">
              Mean Absolute Error
            </div>
            <div className="mt-1 font-mono-num text-xl font-semibold text-[#E6EAF0]">
              {formatCurrency(metrics.overall.mae)}
            </div>
            <div className="mt-1 font-mono-num text-[11px] text-[#8B949E]">
              MAPE {formatNumber(metrics.overall.mape, 2)}%
            </div>
          </div>

          <div className="px-4 py-3.5 max-lg:border-l max-lg:border-[#1E2430]">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#636C76]">
              Range Hit Rate
            </div>
            <div className="mt-1 font-mono-num text-xl font-semibold text-[#EA4B17]">
              {formatNumber(metrics.overall.rangeHitRate, 1)}%
            </div>
            <div className="mt-1 font-mono-num text-[11px] text-[#8B949E]">Close inside [Low, High]</div>
          </div>
        </section>
      )}

      {/* Model Leaderboard Comparison Table */}
      <section
        className="overflow-hidden rounded-md border border-[#1E2430] bg-[#101319]"
        aria-labelledby="leaderboard-heading"
      >
        <div className="flex items-center justify-between border-b border-[#1E2430] px-4 py-2.5">
          <h2 id="leaderboard-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E6EAF0]">
            Model Leaderboard
          </h2>
          <span className="text-xs text-[#8B949E]">Ranked by directional accuracy</span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="leaderboard-heading"
          className="rf-table-wrapper rf-responsive-table"
        >
          <table>
            <thead>
              <tr className="border-b border-[#1E2430] bg-[#0D1016] text-left text-xs font-medium uppercase tracking-wider text-[#636C76]">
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
            <tbody className="divide-y divide-[#1E2430] text-xs">
              {loading && !metrics ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={8} className="px-4 py-3">
                      <div className="h-4 w-full animate-pulse rounded bg-[#161B23]" />
                    </td>
                  </tr>
                ))
              ) : sortedModels.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#8B949E]">
                    No model metrics available yet.
                  </td>
                </tr>
              ) : (
                sortedModels.map((row, idx) => (
                  <tr key={row.model} className="transition-colors hover:bg-[#161B23]/70">
                    <td data-label="Rank" className="px-4 py-2.5 font-mono-num">
                      <span
                        className={cn(
                          'inline-flex rounded border px-1.5 py-0.5 text-[11px] font-semibold',
                          idx === 0
                            ? 'border-[#EA4B17]/40 bg-[#EA4B17]/15 text-[#EA4B17]'
                            : 'border-[#1E2430] bg-[#0B0D11] text-[#8B949E]'
                        )}
                      >
                        #{idx + 1}
                      </span>
                    </td>
                    <td data-label="Model" className="px-4 py-2.5 font-semibold text-[#E6EAF0]">
                      {MODEL_LABELS[row.model] || row.model}
                    </td>
                    <td data-label="Evaluated" className="px-4 py-2.5 text-right font-mono-num text-[#E6EAF0]">
                      {row.evaluatedPredictions}
                    </td>
                    <td data-label="Pending" className="px-4 py-2.5 text-right font-mono-num text-[#8B949E]">
                      {row.pendingPredictions}
                    </td>
                    <td data-label="Directional Acc" className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <div className="hidden h-1.5 w-20 overflow-hidden rounded-sm bg-[#1E2430] sm:block">
                          <div
                            className="h-full bg-[#22C55E]"
                            style={{ width: `${Math.min(100, Math.max(0, row.directionalAccuracy))}%` }}
                          />
                        </div>
                        <span className="w-12 text-right font-mono-num font-semibold text-[#22C55E]">
                          {formatNumber(row.directionalAccuracy, 1)}%
                        </span>
                      </div>
                    </td>
                    <td data-label="MAE ($)" className="px-4 py-2.5 text-right font-mono-num text-[#E6EAF0]">
                      {formatCurrency(row.mae)}
                    </td>
                    <td data-label="MAPE (%)" className="px-4 py-2.5 text-right font-mono-num text-[#8B949E]">
                      {formatNumber(row.mape, 2)}%
                    </td>
                    <td data-label="Range Hit" className="px-4 py-2.5 text-right font-mono-num font-medium text-[#EA4B17]">
                      {formatNumber(row.rangeHitRate, 1)}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Prediction Audit Table */}
      <section
        className="overflow-hidden rounded-md border border-[#1E2430] bg-[#101319]"
        aria-labelledby="audit-heading"
      >
        <div className="flex items-center justify-between border-b border-[#1E2430] px-4 py-2.5">
          <h2 id="audit-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E6EAF0]">
            Prediction Audit Log
          </h2>
          <span className="font-mono-num text-xs text-[#8B949E]">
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
              <tr className="border-b border-[#1E2430] bg-[#0D1016] text-left text-xs font-medium uppercase tracking-wider text-[#636C76]">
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
            <tbody className="divide-y divide-[#1E2430] text-xs">
              {predictions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#8B949E]">
                    No forecasts recorded yet.
                  </td>
                </tr>
              ) : (
                predictions.map((p) => {
                  const ev = p.evaluation;
                  return (
                    <tr key={p.id} className="transition-colors hover:bg-[#161B23]/70">
                      <td data-label="Target Date" className="px-4 py-2.5 font-mono-num text-[#8B949E]">
                        {formatDateShort(p.targetDate)}
                      </td>
                      <td data-label="Ticker" className="px-4 py-2.5 font-mono-num font-semibold text-[#E6EAF0]">
                        {p.ticker}
                      </td>
                      <td data-label="Model" className="px-4 py-2.5 text-[#E6EAF0]">
                        {MODEL_LABELS[p.model] || p.model}
                      </td>
                      <td data-label="Horizon" className="px-4 py-2.5 font-mono-num text-[#8B949E]">
                        {p.horizonDays}D · {p.direction}
                      </td>
                      <td data-label="Predicted Median" className="px-4 py-2.5 text-right font-mono-num text-[#E6EAF0]">
                        {formatCurrency(p.predictedMedian)}
                      </td>
                      <td data-label="Actual Close" className="px-4 py-2.5 text-right font-mono-num text-[#E6EAF0]">
                        {ev ? formatCurrency(ev.actualClose) : '—'}
                      </td>
                      <td data-label="Abs Error" className="px-4 py-2.5 text-right font-mono-num text-[#8B949E]">
                        {ev
                          ? `${formatCurrency(ev.absoluteError)} (${formatNumber(ev.percentageError, 2)}%)`
                          : '—'}
                      </td>
                      <td data-label="Status" className="px-4 py-2.5">
                        {ev ? (
                          <div className="flex items-center gap-1.5">
                            {ev.directionCorrect ? (
                              <span className="inline-flex rounded border border-[#22C55E]/30 bg-[#22C55E]/10 px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#22C55E]">
                                HIT
                              </span>
                            ) : (
                              <span className="inline-flex rounded border border-[#EF4444]/30 bg-[#EF4444]/10 px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#EF4444]">
                                MISS
                              </span>
                            )}
                            {ev.withinRange && (
                              <span className="rounded border border-[#1E2430] bg-[#0B0D11] px-1.5 py-0.5 font-mono-num text-[10px] text-[#8B949E]">
                                IN BAND
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex rounded border border-[#1E2430] bg-[#161B23] px-1.5 py-0.5 font-mono-num text-[11px] font-medium text-[#8B949E]">
                            PENDING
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
