import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { cn } from '../lib/cn';
import { formatNumber } from '../lib/format';
import type { PortfolioRiskMetrics } from '../types/api';

function getCorrelationCellStyle(corr: number, isDiagonal: boolean): string {
  if (isDiagonal) return 'bg-[#141D28] text-[#7E8FA3] border-[#1D2836]';
  if (corr >= 0.75) return 'bg-[#FBBF24]/20 text-[#FDE68A] border-[#FBBF24]/30';
  if (corr >= 0.45) return 'bg-[#FBBF24]/10 text-[#E8EFF7] border-[#1D2836]';
  if (corr > -0.2) return 'bg-[#080D14] text-[#A5B3C4] border-[#1D2836]';
  return 'bg-[#2DD4BF]/15 text-[#5EEAD4] border-[#2DD4BF]/25';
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
          badgeClass: 'border-[#34D399]/30 bg-[#34D399]/10 text-[#34D399]',
          barClass: 'bg-[#34D399]',
          note: 'Well-diversified multi-asset risk budget',
        }
      : divScore >= 40
        ? {
            label: 'Moderate',
            badgeClass: 'border-[#FBBF24]/30 bg-[#FBBF24]/10 text-[#FBBF24]',
            barClass: 'bg-[#FBBF24]',
            note: 'Moderate concentration — monitor top weights',
          }
        : {
            label: 'Concentrated',
            badgeClass: 'border-[#F87171]/30 bg-[#F87171]/10 text-[#F87171]',
            barClass: 'bg-[#F87171]',
            note: 'Concentrated exposure — high idiosyncratic risk',
          };

  const maxPositionWeight = risk?.holdingWeights.reduce(
    (max, item) => Math.max(max, item.weight),
    0
  );

  return (
    <div className="space-y-5">
      <div className="border-b border-[#1D2836] pb-4">
        <h1 className="text-xl font-semibold tracking-tight text-[#E8EFF7]">
          Institutional Risk Analytics
        </h1>
        <p className="mt-0.5 text-xs text-[#A5B3C4]">
          Historical volatility, tail risk (95% VaR), drawdown profile, and pairwise correlation matrix.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-[#F87171]/40 bg-[#F87171]/10 px-4 py-2.5 text-xs text-[#FCA5A5]"
        >
          {error}
        </div>
      )}

      {loading && !risk ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 divide-x divide-[#1D2836] rounded-md border border-[#1D2836] bg-[#0E151E] xl:grid-cols-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="space-y-2 p-4">
                <div className="h-3 w-20 animate-pulse rounded bg-[#141D28]" />
                <div className="h-6 w-16 animate-pulse rounded bg-[#141D28]" />
              </div>
            ))}
          </div>
          <div className="h-56 animate-pulse rounded-md border border-[#1D2836] bg-[#0E151E]" />
        </div>
      ) : risk ? (
        <>
          {/* 6-Column Hairline-Divided Risk Telemetry Strip */}
          <section
            aria-label="Portfolio Risk Metrics"
            className="grid grid-cols-2 divide-y divide-[#1D2836] rounded-md border border-[#1D2836] bg-[#0E151E] md:grid-cols-3 xl:grid-cols-6 xl:divide-x xl:divide-y-0"
          >
            <div className="px-4 py-3.5" data-testid="metric-volatility">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#7E8FA3]">
                Ann. Volatility
              </div>
              <div className="mt-1 font-mono-num text-xl font-semibold text-[#E8EFF7]">
                {formatNumber(risk.annualizedVolatility, 2)}%
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-[#A5B3C4]">252-day σ</div>
            </div>

            <div className="border-l border-[#1D2836] px-4 py-3.5 xl:border-l-0" data-testid="metric-sharpe">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#7E8FA3]">
                Sharpe Ratio
              </div>
              <div
                className={cn(
                  'mt-1 font-mono-num text-xl font-semibold',
                  risk.sharpeRatio >= 1
                    ? 'text-[#34D399]'
                    : risk.sharpeRatio >= 0
                      ? 'text-[#E8EFF7]'
                      : 'text-[#F87171]'
                )}
              >
                {formatNumber(risk.sharpeRatio, 2)}
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-[#A5B3C4]">Rf = 4.0%</div>
            </div>

            <div className="md:border-l md:border-[#1D2836] px-4 py-3.5 xl:border-l-0" data-testid="metric-sortino">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#7E8FA3]">
                Sortino Ratio
              </div>
              <div
                className={cn(
                  'mt-1 font-mono-num text-xl font-semibold',
                  risk.sortinoRatio >= 1.2
                    ? 'text-[#34D399]'
                    : risk.sortinoRatio >= 0
                      ? 'text-[#E8EFF7]'
                      : 'text-[#F87171]'
                )}
              >
                {formatNumber(risk.sortinoRatio, 2)}
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-[#A5B3C4]">Downside adjusted</div>
            </div>

            <div className="max-md:border-l max-md:border-[#1D2836] px-4 py-3.5 xl:border-l-0" data-testid="metric-drawdown">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#7E8FA3]">
                Max Drawdown
              </div>
              <div className="mt-1 font-mono-num text-xl font-semibold text-[#F87171]">
                -{formatNumber(Math.abs(risk.maxDrawdown), 2)}%
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-[#A5B3C4]">Peak-to-trough</div>
            </div>

            <div className="md:border-l md:border-[#1D2836] px-4 py-3.5 xl:border-l-0" data-testid="metric-var95">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#7E8FA3]">
                95% 1D VaR
              </div>
              <div className="mt-1 font-mono-num text-xl font-semibold text-[#FBBF24]">
                -{formatNumber(Math.abs(risk.var95), 2)}%
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-[#A5B3C4]">5th percentile tail</div>
            </div>

            <div className="border-l border-[#1D2836] px-4 py-3.5 xl:border-l-0" data-testid="metric-beta">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#7E8FA3]">
                Beta vs SPY
              </div>
              <div className="mt-1 font-mono-num text-xl font-semibold text-[#E8EFF7]">
                {formatNumber(risk.betaVsSpy, 2)}
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-[#A5B3C4]">
                Ann. Return: {formatNumber(risk.annualizedReturn, 1)}%
              </div>
            </div>
          </section>

          {/* Architectural Diversification Gauge + Holding Risk Contribution Table */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <section
              className="flex flex-col justify-between rounded-md border border-[#1D2836] bg-[#0E151E] lg:col-span-4"
              aria-labelledby="div-score-heading"
            >
              <div>
                <div className="flex items-center justify-between border-b border-[#1D2836] px-4 py-2.5">
                  <h2 id="div-score-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E8EFF7]">
                    Diversification &amp; HHI
                  </h2>
                  <span
                    className={cn(
                      'rounded border px-1.5 py-0.5 font-mono-num text-[10px] font-semibold uppercase',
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
                        className="font-mono-num text-3xl font-semibold text-[#E8EFF7]"
                        data-testid="diversification-score"
                      >
                        {Math.round(divScore)}
                      </span>
                      <span className="font-mono-num text-xs text-[#7E8FA3]">/ 100</span>
                    </div>
                    <span className="font-mono-num text-[11px] text-[#A5B3C4]">
                      100 × (1 − HHI)
                    </span>
                  </div>

                  {/* Architectural linear bar gauge with threshold ticks */}
                  <div className="mt-3">
                    <div className="relative h-2 w-full overflow-hidden rounded-sm border border-[#1D2836] bg-[#080D14]">
                      <div
                        className={cn('h-full transition-all duration-300', divTier.barClass)}
                        style={{ width: `${divScore}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex justify-between font-mono-num text-[10px] text-[#7E8FA3]">
                      <span>0</span>
                      <span>40</span>
                      <span>70</span>
                      <span>100</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[#1D2836] border-t border-[#1D2836] text-xs">
                <div className="flex items-center justify-between px-4 py-2">
                  <span className="text-[#A5B3C4]">Herfindahl Index (HHI)</span>
                  <span className="font-mono-num font-medium text-[#E8EFF7]">
                    {risk.hhi !== undefined ? formatNumber(risk.hhi, 3) : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2">
                  <span className="text-[#A5B3C4]">Effective Positions (1/HHI)</span>
                  <span className="font-mono-num font-medium text-[#E8EFF7]">
                    {risk.hhi && risk.hhi > 0 ? formatNumber(1 / risk.hhi, 1) : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2">
                  <span className="text-[#A5B3C4]">Largest Position Weight</span>
                  <span className="font-mono-num font-medium text-[#E8EFF7]">
                    {maxPositionWeight !== undefined ? `${formatNumber(maxPositionWeight, 1)}%` : '—'}
                  </span>
                </div>
                <div className="bg-[#0A1018] px-4 py-2 text-[11px] text-[#A5B3C4]">
                  {divTier.note}
                </div>
              </div>
            </section>

            <section
              className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E] lg:col-span-8"
              aria-labelledby="risk-weights-heading"
            >
              <div className="flex items-center justify-between border-b border-[#1D2836] px-4 py-2.5">
                <h2 id="risk-weights-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E8EFF7]">
                  Holding Risk Contribution
                </h2>
                <span className="font-mono-num text-xs text-[#A5B3C4]">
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
                    <tr className="border-b border-[#1D2836] bg-[#0A1018] text-left text-xs font-medium uppercase tracking-wider text-[#7E8FA3]">
                      <th scope="col" className="px-4 py-2.5">Ticker</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Capital Weight</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Ann. Vol</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Beta</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Risk Contribution</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1D2836] text-xs">
                    {risk.holdingWeights.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-[#A5B3C4]">
                          No open holdings to decompose.
                        </td>
                      </tr>
                    ) : (
                      risk.holdingWeights.map((item) => (
                        <tr key={item.ticker} className="transition-colors hover:bg-[#141D28]/70">
                          <td data-label="Ticker" className="px-4 py-2.5 font-mono-num font-semibold text-[#E8EFF7]">
                            {item.ticker}
                          </td>
                          <td data-label="Capital Weight" className="px-4 py-2.5 text-right font-mono-num text-[#E8EFF7]">
                            {formatNumber(item.weight, 1)}%
                          </td>
                          <td data-label="Ann. Vol" className="px-4 py-2.5 text-right font-mono-num text-[#A5B3C4]">
                            {formatNumber(item.annualizedVolatility, 2)}%
                          </td>
                          <td data-label="Beta" className="px-4 py-2.5 text-right font-mono-num text-[#E8EFF7]">
                            {formatNumber(item.beta, 2)}
                          </td>
                          <td data-label="Risk Contribution" className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              <div className="hidden h-1.5 w-20 overflow-hidden rounded-sm bg-[#1D2836] sm:block">
                                <div
                                  className="h-full bg-[#4CC3F7]"
                                  style={{ width: `${Math.min(100, Math.max(0, item.riskContribution))}%` }}
                                />
                              </div>
                              <span className="w-12 text-right font-mono-num font-semibold text-[#E8EFF7]">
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

          {/* Pairwise Correlation Matrix */}
          <section
            className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]"
            aria-labelledby="corr-matrix-heading"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1D2836] px-4 py-2.5">
              <div>
                <h2 id="corr-matrix-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E8EFF7]">
                  Pairwise Correlation Matrix
                </h2>
                <p className="mt-0.5 text-[11px] text-[#A5B3C4]">
                  Daily return Pearson correlation across holdings (-1.00 inverse to +1.00 co-moving).
                </p>
              </div>
              <div className="flex items-center gap-1.5 font-mono-num text-[11px]">
                <span className="rounded border border-[#2DD4BF]/25 bg-[#2DD4BF]/15 px-2 py-0.5 text-[#5EEAD4]">
                  &le; -0.20 Hedge
                </span>
                <span className="rounded border border-[#1D2836] bg-[#080D14] px-2 py-0.5 text-[#A5B3C4]">
                  Neutral
                </span>
                <span className="rounded border border-[#FBBF24]/30 bg-[#FBBF24]/20 px-2 py-0.5 text-[#FDE68A]">
                  &ge; 0.75 Co-moving
                </span>
              </div>
            </div>

            {risk.correlationMatrix.tickers.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-[#A5B3C4]">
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
                      <th scope="col" className="p-1.5 text-left text-[11px] font-medium uppercase tracking-wider text-[#7E8FA3]">
                        Asset
                      </th>
                      {risk.correlationMatrix.tickers.map((t) => (
                        <th key={t} scope="col" className="p-1.5 text-[11px] font-semibold text-[#E8EFF7]">
                          {t}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {risk.correlationMatrix.tickers.map((rowTicker, i) => (
                      <tr key={rowTicker}>
                        <th scope="row" className="p-1.5 text-left text-[11px] font-semibold text-[#E8EFF7]">
                          {rowTicker}
                        </th>
                        {risk.correlationMatrix.matrix[i]?.map((val, j) => (
                          <td
                            key={`${rowTicker}-${risk.correlationMatrix.tickers[j]}`}
                            className={cn(
                              'rounded border px-2.5 py-1.5 font-medium tabular-nums',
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
