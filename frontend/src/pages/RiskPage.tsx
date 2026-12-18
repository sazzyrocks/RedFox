import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { cn } from '../lib/cn';
import { formatNumber } from '../lib/format';
import type { PortfolioRiskMetrics } from '../types/api';

function getCorrelationCellStyle(corr: number, isDiagonal: boolean): string {
  if (isDiagonal) return 'bg-paper-3 text-muted border-rule';
  if (corr >= 0.75) return 'bg-accent/20 text-accent border-accent/35';
  if (corr >= 0.45) return 'bg-warning/15 text-ink border-rule';
  if (corr > -0.2) return 'bg-paper text-ink-2 border-rule';
  return 'bg-accent-2/15 text-accent-2 border-accent-2/30';
}

export function RiskPage() {
  const [risk, setRisk] = useState<PortfolioRiskMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.portfolio
      .risk()
      .then((res) => {
        if (active) setRisk(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load risk analytics');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const divScore = Math.max(0, Math.min(100, risk?.diversificationScore ?? 0));
  const divTier =
    divScore >= 70
      ? {
          label: 'Diversified',
          badgeClass: 'border-bullish/30 bg-bullish/10 text-bullish',
          barClass: 'bg-bullish',
          note: 'Well-diversified multi-asset risk budget',
        }
      : divScore >= 40
        ? {
            label: 'Moderate',
            badgeClass: 'border-warning/30 bg-warning/10 text-warning',
            barClass: 'bg-warning',
            note: 'Moderate concentration; monitor top weights',
          }
        : {
            label: 'Concentrated',
            badgeClass: 'border-bearish/30 bg-bearish/10 text-bearish',
            barClass: 'bg-bearish',
            note: 'Concentrated exposure; high idiosyncratic risk',
          };

  const maxPositionWeight = risk?.holdingWeights.reduce(
    (max, item) => Math.max(max, item.weight),
    0
  );

  return (
    <div className="space-y-5">
      <div className="border-b border-rule pb-4">
        <h1 className="text-xl font-medium tracking-tight text-ink">
          Institutional Risk Analytics
        </h1>
        <p className="mt-0.5 text-xs text-ink-2">
          Historical volatility, tail risk (95% VaR), drawdown profile, and pairwise correlation matrix.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="border border-bearish/40 bg-bearish/10 px-4 py-2.5 text-xs text-bearish"
        >
          {error}
        </div>
      )}

      {loading && !risk ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 divide-x divide-rule border border-rule bg-paper-2 xl:grid-cols-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="space-y-2 p-4">
                <div className="h-3 w-20 animate-pulse bg-paper-3" />
                <div className="h-6 w-16 animate-pulse bg-paper-3" />
              </div>
            ))}
          </div>
          <div className="h-56 animate-pulse border border-rule bg-paper-2" />
        </div>
      ) : risk ? (
        <>
          <section
            aria-label="Portfolio Risk Metrics"
            className="grid grid-cols-2 divide-y divide-rule border border-rule bg-paper-2 md:grid-cols-3 xl:grid-cols-6 xl:divide-x xl:divide-y-0"
          >
            <div className="px-4 py-3.5" data-testid="metric-volatility">
              <div className="text-xs font-medium text-muted">
                Ann. Volatility
              </div>
              <div className="mt-1 font-mono-num text-xl font-medium text-ink">
                {formatNumber(risk.annualizedVolatility, 2)}%
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-ink-2">252-day σ</div>
            </div>

            <div className="border-l border-rule px-4 py-3.5 xl:border-l-0" data-testid="metric-sharpe">
              <div className="text-xs font-medium text-muted">
                Sharpe Ratio
              </div>
              <div
                className={cn(
                  'mt-1 font-mono-num text-xl font-medium',
                  risk.sharpeRatio >= 1
                    ? 'text-bullish'
                    : risk.sharpeRatio >= 0
                      ? 'text-ink'
                      : 'text-bearish'
                )}
              >
                {formatNumber(risk.sharpeRatio, 2)}
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-ink-2">Rf = 4.0%</div>
            </div>

            <div className="px-4 py-3.5 md:border-l md:border-rule xl:border-l-0" data-testid="metric-sortino">
              <div className="text-xs font-medium text-muted">
                Sortino Ratio
              </div>
              <div
                className={cn(
                  'mt-1 font-mono-num text-xl font-medium',
                  risk.sortinoRatio >= 1.2
                    ? 'text-bullish'
                    : risk.sortinoRatio >= 0
                      ? 'text-ink'
                      : 'text-bearish'
                )}
              >
                {formatNumber(risk.sortinoRatio, 2)}
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-ink-2">Downside adjusted</div>
            </div>

            <div className="px-4 py-3.5 max-md:border-l max-md:border-rule xl:border-l-0" data-testid="metric-drawdown">
              <div className="text-xs font-medium text-muted">
                Max Drawdown
              </div>
              <div className="mt-1 font-mono-num text-xl font-medium text-bearish">
                -{formatNumber(Math.abs(risk.maxDrawdown), 2)}%
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-ink-2">Peak-to-trough</div>
            </div>

            <div className="px-4 py-3.5 md:border-l md:border-rule xl:border-l-0" data-testid="metric-var95">
              <div className="text-xs font-medium text-muted">
                95% 1D VaR
              </div>
              <div className="mt-1 font-mono-num text-xl font-medium text-warning">
                -{formatNumber(Math.abs(risk.var95), 2)}%
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-ink-2">5th percentile tail</div>
            </div>

            <div className="border-l border-rule px-4 py-3.5 xl:border-l-0" data-testid="metric-beta">
              <div className="text-xs font-medium text-muted">
                Beta vs SPY
              </div>
              <div className="mt-1 font-mono-num text-xl font-medium text-ink">
                {formatNumber(risk.betaVsSpy, 2)}
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-ink-2">
                Ann. Return: {formatNumber(risk.annualizedReturn, 1)}%
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section
              className="flex flex-col justify-between border border-rule bg-paper-2 lg:col-span-4"
              aria-labelledby="div-score-heading"
            >
              <div>
                <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
                  <h2 id="div-score-heading" className="text-xs font-medium text-ink">
                    Diversification &amp; HHI
                  </h2>
                  <span
                    className={cn(
                      'border px-1.5 py-0.5 font-mono-num text-[11px] font-medium',
                      divTier.badgeClass
                    )}
                  >
                    {divTier.label}
                  </span>
                </div>

                <div className="px-4 py-4">
                  <div className="flex items-baseline justify-between">
                    <div className="flex items-baseline gap-1.5">
                      <span
                        className="font-mono-num text-3xl font-medium text-ink"
                        data-testid="diversification-score"
                      >
                        {Math.round(divScore)}
                      </span>
                      <span className="font-mono-num text-xs text-muted">/ 100</span>
                    </div>
                    <span className="font-mono-num text-[11px] text-ink-2">
                      100 × (1 − HHI)
                    </span>
                  </div>

                  <div className="mt-3">
                    <div className="relative h-2 w-full overflow-hidden border border-rule bg-paper-3">
                      <div
                        className={cn('h-full transition-opacity duration-200', divTier.barClass)}
                        style={{ width: `${divScore}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex justify-between font-mono-num text-[11px] text-muted">
                      <span>0</span>
                      <span>40</span>
                      <span>70</span>
                      <span>100</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-rule-2 border-t border-rule text-xs">
                <div className="flex items-center justify-between px-4 py-2">
                  <span className="text-ink-2">Herfindahl Index (HHI)</span>
                  <span className="font-mono-num font-medium text-ink">
                    {risk.hhi !== undefined ? formatNumber(risk.hhi, 3) : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2">
                  <span className="text-ink-2">Effective Positions (1/HHI)</span>
                  <span className="font-mono-num font-medium text-ink">
                    {risk.hhi && risk.hhi > 0 ? formatNumber(1 / risk.hhi, 1) : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2">
                  <span className="text-ink-2">Largest Position Weight</span>
                  <span className="font-mono-num font-medium text-ink">
                    {maxPositionWeight !== undefined ? `${formatNumber(maxPositionWeight, 1)}%` : '—'}
                  </span>
                </div>
                <div className="bg-paper-3 px-4 py-2 text-[11px] text-ink-2">
                  {divTier.note}
                </div>
              </div>
            </section>

            <section
              className="overflow-hidden border border-rule bg-paper-2 lg:col-span-8"
              aria-labelledby="risk-weights-heading"
            >
              <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
                <h2 id="risk-weights-heading" className="text-xs font-medium text-ink">
                  Holding Risk Contribution
                </h2>
                <span className="font-mono-num text-xs text-ink-2">
                  {risk.holdingWeights.length} positions
                </span>
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-labelledby="risk-weights-heading"
                className="rf-table-wrapper rf-responsive-table"
              >
                <table>
                  <thead>
                    <tr className="border-b border-rule bg-paper-3 text-left text-xs font-medium text-muted">
                      <th scope="col" className="px-4 py-2.5">Ticker</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Capital Weight</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Ann. Vol</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Beta</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Risk Contribution</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule-2 text-xs">
                    {risk.holdingWeights.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-muted">
                          No open holdings to decompose.
                        </td>
                      </tr>
                    ) : (
                      risk.holdingWeights.map((item) => (
                        <tr key={item.ticker} className="transition-colors hover:bg-paper-3/60">
                          <td data-label="Ticker" className="px-4 py-2.5 font-mono-num font-medium text-ink">
                            {item.ticker}
                          </td>
                          <td data-label="Capital Weight" className="px-4 py-2.5 text-right font-mono-num text-ink">
                            {formatNumber(item.weight, 1)}%
                          </td>
                          <td data-label="Ann. Vol" className="px-4 py-2.5 text-right font-mono-num text-ink-2">
                            {formatNumber(item.annualizedVolatility, 2)}%
                          </td>
                          <td data-label="Beta" className="px-4 py-2.5 text-right font-mono-num text-ink">
                            {formatNumber(item.beta, 2)}
                          </td>
                          <td data-label="Risk Contribution" className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              <div className="hidden h-1.5 w-20 overflow-hidden bg-paper-3 sm:block">
                                <div
                                  className="h-full bg-accent"
                                  style={{ width: `${Math.min(100, Math.max(0, item.riskContribution))}%` }}
                                />
                              </div>
                              <span className="w-12 text-right font-mono-num font-medium text-ink">
                                {formatNumber(item.riskContribution, 1)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <section
            className="overflow-hidden border border-rule bg-paper-2"
            aria-labelledby="corr-matrix-heading"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-2.5">
              <div>
                <h2 id="corr-matrix-heading" className="text-xs font-medium text-ink">
                  Pairwise Correlation Matrix
                </h2>
                <p className="mt-0.5 text-[11px] text-ink-2">
                  Daily return Pearson correlation across holdings (-1.00 inverse to +1.00 co-moving).
                </p>
              </div>
              <div className="flex items-center gap-1.5 font-mono-num text-[11px]">
                <span className="border border-accent-2/30 bg-accent-2/15 px-2 py-0.5 text-accent-2">
                  &le; -0.20 Hedge
                </span>
                <span className="border border-rule bg-paper-3 px-2 py-0.5 text-ink-2">
                  Neutral
                </span>
                <span className="border border-accent/35 bg-accent/20 px-2 py-0.5 text-accent">
                  &ge; 0.75 Co-moving
                </span>
              </div>
            </div>

            {risk.correlationMatrix.tickers.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-muted">
                Add at least one holding to render the correlation matrix.
              </p>
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="corr-matrix-heading"
                className="overflow-x-auto p-4"
              >
                <table className="w-full border-separate border-spacing-1 text-center font-mono-num text-xs">
                  <thead>
                    <tr>
                      <th scope="col" className="p-1.5 text-left text-xs font-medium text-muted">
                        Asset
                      </th>
                      {risk.correlationMatrix.tickers.map((t) => (
                        <th key={t} scope="col" className="p-1.5 text-xs font-medium text-ink">
                          {t}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {risk.correlationMatrix.tickers.map((rowTicker, i) => (
                      <tr key={rowTicker}>
                        <th scope="row" className="p-1.5 text-left text-xs font-medium text-ink">
                          {rowTicker}
                        </th>
                        {risk.correlationMatrix.matrix[i]?.map((val, j) => (
                          <td
                            key={`${rowTicker}-${risk.correlationMatrix.tickers[j]}`}
                            className={cn(
                              'border px-2.5 py-1.5 font-medium tabular-nums',
                              getCorrelationCellStyle(val, i === j)
                            )}
                          >
                            {val.toFixed(2)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
