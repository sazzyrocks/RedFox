import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { cn } from '../lib/cn';
import {
  formatCurrency,
  formatDateShort,
  formatNumber,
  formatPercent,
  formatSignedCurrency,
} from '../lib/format';
import { useSelectedTicker } from '../context/TickerContext';
import type { PortfolioSummary, TradeSide, Transaction } from '../types/api';

export function PortfolioPage() {
  const { setSelectedTicker } = useSelectedTicker();

  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Modal state via native <dialog>
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [tradeTicker, setTradeTicker] = useState('AAPL');
  const [tradeSide, setTradeSide] = useState<TradeSide>('BUY');
  const [tradeQuantity, setTradeQuantity] = useState('10');
  const [tradePrice, setTradePrice] = useState('');
  const [tradeFees, setTradeFees] = useState('0');
  const [tradeDate, setTradeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [tradeNotes, setTradeNotes] = useState('');
  const [submittingTrade, setSubmittingTrade] = useState(false);
  const [tradeError, setTradeError] = useState<string | null>(null);

  const loadPortfolio = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, txRes] = await Promise.all([
        api.portfolio.summary(),
        api.portfolio.transactions(),
      ]);
      setSummary(sumRes);
      setTransactions(txRes.transactions ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load portfolio');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPortfolio();
  }, [loadPortfolio]);

  // Light-dismiss fallback for browsers without <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => setModalOpen(false);
    dialog.addEventListener('close', handleClose);

    let cleanupBackdrop: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const onClick = (event: MouseEvent) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const inside =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (!inside) dialog.close();
      };
      dialog.addEventListener('click', onClick);
      cleanupBackdrop = () => dialog.removeEventListener('click', onClick);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupBackdrop?.();
    };
  }, []);

  const openTradeModal = (presetTicker?: string, presetSide: TradeSide = 'BUY') => {
    if (presetTicker) setTradeTicker(presetTicker);
    setTradeSide(presetSide);
    setTradeError(null);
    setModalOpen(true);
    dialogRef.current?.showModal();
  };

  const closeTradeModal = () => {
    dialogRef.current?.close();
    setModalOpen(false);
  };

  const handleSubmitTrade = async (e: FormEvent) => {
    e.preventDefault();
    setTradeError(null);
    setSubmittingTrade(true);
    try {
      await api.portfolio.createTransaction({
        ticker: tradeTicker.trim().toUpperCase(),
        side: tradeSide,
        quantity: Number(tradeQuantity),
        price: Number(tradePrice),
        fees: Number(tradeFees || 0),
        executedAt: new Date(`${tradeDate}T16:00:00Z`).toISOString(),
        notes: tradeNotes.trim() || undefined,
      });
      closeTradeModal();
      setTradePrice('');
      setTradeNotes('');
      await loadPortfolio();
    } catch (err) {
      if (err instanceof ApiError) {
        setTradeError(err.message);
      } else {
        setTradeError(err instanceof Error ? err.message : 'Unable to record transaction');
      }
    } finally {
      setSubmittingTrade(false);
    }
  };

  const handleDeleteTransaction = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      await api.portfolio.deleteTransaction(id);
      await loadPortfolio();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete transaction');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-[#1D2836] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#E8EFF7]">
            Portfolio &amp; Trade Ledger
          </h1>
          <p className="mt-0.5 text-xs text-[#A5B3C4]">
            Chronological weighted-average cost basis accounting with oversell protection.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openTradeModal()}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#4CC3F7] px-3.5 py-2 text-xs font-semibold text-[#04121C] transition-colors hover:bg-[#6FD2F9] active:scale-[0.98]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Record Trade</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-[#F87171]/40 bg-[#F87171]/10 px-4 py-2.5 text-xs text-[#FCA5A5]"
        >
          {error}
        </div>
      )}

      {/* Unified 4-Column Hairline KPI Bar */}
      <section
        aria-label="Portfolio Key Performance Indicators"
        className="grid grid-cols-2 divide-y divide-[#1D2836] rounded-md border border-[#1D2836] bg-[#0E151E] lg:grid-cols-4 lg:divide-x lg:divide-y-0"
      >
        <div className="px-4 py-3.5" data-testid="kpi-total-value">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#7E8FA3]">
            Total Value
          </div>
          <div className="mt-1 font-mono-num text-xl font-semibold text-[#E8EFF7]">
            {summary ? formatCurrency(summary.totalValue) : '—'}
          </div>
          <div className="mt-1 font-mono-num text-xs text-[#A5B3C4]">
            {summary ? `${summary.holdingsCount} Active Holdings` : 'Loading...'}
          </div>
        </div>

        <div className="px-4 py-3.5 max-lg:border-l max-lg:border-[#1D2836]" data-testid="kpi-cost-basis">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#7E8FA3]">
            Cost Basis
          </div>
          <div className="mt-1 font-mono-num text-xl font-semibold text-[#E8EFF7]">
            {summary ? formatCurrency(summary.totalCostBasis) : '—'}
          </div>
          <div className="mt-1 font-mono-num text-xs text-[#A5B3C4]">
            Weighted-average open capital
          </div>
        </div>

        <div className="px-4 py-3.5" data-testid="kpi-unrealized-pnl">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#7E8FA3]">
            Unrealized P&amp;L
          </div>
          <div
            className={cn(
              'mt-1 flex items-center gap-1 font-mono-num text-xl font-semibold',
              (summary?.unrealizedPnl ?? 0) >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
            )}
          >
            {summary ? (
              <>
                {summary.unrealizedPnl >= 0 ? (
                  <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ArrowDownRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{formatSignedCurrency(summary.unrealizedPnl)}</span>
              </>
            ) : (
              '—'
            )}
          </div>
          <div
            className={cn(
              'mt-1 font-mono-num text-xs',
              (summary?.unrealizedPnlPercent ?? 0) >= 0 ? 'text-[#34D399]/90' : 'text-[#F87171]/90'
            )}
          >
            {summary ? formatPercent(summary.unrealizedPnlPercent) : '—'}
          </div>
        </div>

        <div className="px-4 py-3.5 max-lg:border-l max-lg:border-[#1D2836]" data-testid="kpi-realized-pnl">
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#7E8FA3]">
            Realized P&amp;L
          </div>
          <div
            className={cn(
              'mt-1 flex items-center gap-1 font-mono-num text-xl font-semibold',
              (summary?.realizedPnl ?? 0) >= 0 ? 'text-[#34D399]' : 'text-[#F87171]'
            )}
          >
            {summary ? (
              <>
                {summary.realizedPnl >= 0 ? (
                  <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ArrowDownRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{formatSignedCurrency(summary.realizedPnl)}</span>
              </>
            ) : (
              '—'
            )}
          </div>
          <div className="mt-1 font-mono-num text-xs text-[#A5B3C4]">
            Closed &amp; trimmed lots
          </div>
        </div>
      </section>

      {/* Holdings Table */}
      <section
        className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]"
        aria-labelledby="holdings-heading"
      >
        <div className="flex items-center justify-between border-b border-[#1D2836] px-4 py-2.5">
          <h2 id="holdings-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E8EFF7]">
            Open Positions
          </h2>
          <span className="font-mono-num text-xs text-[#A5B3C4]">
            {summary?.holdings.length ?? 0} tickers
          </span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="holdings-heading"
          className="rf-table-wrapper rf-responsive-table"
        >
          <table>
            <thead>
              <tr className="border-b border-[#1D2836] bg-[#0A1018] text-left text-xs font-medium uppercase tracking-wider text-[#7E8FA3]">
                <th scope="col" className="px-4 py-2.5">Ticker</th>
                <th scope="col" className="px-4 py-2.5 text-right">Shares</th>
                <th scope="col" className="px-4 py-2.5 text-right">Avg Cost</th>
                <th scope="col" className="px-4 py-2.5 text-right">Mark Price</th>
                <th scope="col" className="px-4 py-2.5 text-right">Market Value</th>
                <th scope="col" className="px-4 py-2.5 text-right">Unrealized P&amp;L</th>
                <th scope="col" className="px-4 py-2.5 text-right">Weight</th>
                <th scope="col" className="px-4 py-2.5 text-right">Order</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2836] text-xs">
              {loading && !summary ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={8} className="px-4 py-3">
                      <div className="h-4 w-full animate-pulse rounded bg-[#141D28]" />
                    </td>
                  </tr>
                ))
              ) : !summary || summary.holdings.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#A5B3C4]">
                    No open holdings. Select &ldquo;Record Trade&rdquo; to enter your first position.
                  </td>
                </tr>
              ) : (
                summary.holdings.map((h) => {
                  const pos = h.unrealizedPnl >= 0;
                  return (
                    <tr key={h.ticker} className="transition-colors hover:bg-[#141D28]/70">
                      <td data-label="Ticker" className="px-4 py-2.5 font-mono-num font-semibold text-[#E8EFF7]">
                        <button
                          type="button"
                          onClick={() => setSelectedTicker(h.ticker)}
                          className="text-left text-[#E8EFF7] transition-colors hover:text-[#4CC3F7]"
                        >
                          {h.ticker}
                        </button>
                      </td>
                      <td data-label="Shares" className="px-4 py-2.5 text-right font-mono-num text-[#E8EFF7]">
                        {formatNumber(h.quantity, 2)}
                      </td>
                      <td data-label="Avg Cost" className="px-4 py-2.5 text-right font-mono-num text-[#A5B3C4]">
                        {formatCurrency(h.avgCostBasis)}
                      </td>
                      <td data-label="Mark Price" className="px-4 py-2.5 text-right font-mono-num text-[#E8EFF7]">
                        {formatCurrency(h.currentPrice)}
                      </td>
                      <td data-label="Market Value" className="px-4 py-2.5 text-right font-mono-num font-semibold text-[#E8EFF7]">
                        {formatCurrency(h.marketValue)}
                      </td>
                      <td
                        data-label="Unrealized P&L"
                        className={cn(
                          'px-4 py-2.5 text-right font-mono-num font-medium',
                          pos ? 'text-[#34D399]' : 'text-[#F87171]'
                        )}
                      >
                        {formatSignedCurrency(h.unrealizedPnl)} ({formatPercent(h.unrealizedPnlPercent)})
                      </td>
                      <td data-label="Weight" className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <div className="hidden h-1 w-14 overflow-hidden rounded-sm bg-[#1D2836] sm:block">
                            <div
                              className="h-full bg-[#4CC3F7]"
                              style={{ width: `${Math.min(100, Math.max(0, h.weight))}%` }}
                            />
                          </div>
                          <span className="w-11 text-right font-mono-num text-[#A5B3C4]">
                            {formatNumber(h.weight, 1)}%
                          </span>
                        </div>
                      </td>
                      <td data-label="Order" className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openTradeModal(h.ticker, 'BUY')}
                            className="rounded border border-[#1D2836] bg-[#080D14] px-2 py-0.5 font-mono-num text-[11px] font-medium text-[#A5B3C4] transition-colors hover:border-[#34D399]/50 hover:text-[#34D399]"
                          >
                            Buy
                          </button>
                          <button
                            type="button"
                            onClick={() => openTradeModal(h.ticker, 'SELL')}
                            className="rounded border border-[#1D2836] bg-[#080D14] px-2 py-0.5 font-mono-num text-[11px] font-medium text-[#A5B3C4] transition-colors hover:border-[#F87171]/50 hover:text-[#F87171]"
                          >
                            Sell
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Trade Ledger Table */}
      <section
        className="overflow-hidden rounded-md border border-[#1D2836] bg-[#0E151E]"
        aria-labelledby="ledger-heading"
      >
        <div className="flex items-center justify-between border-b border-[#1D2836] px-4 py-2.5">
          <h2 id="ledger-heading" className="text-xs font-semibold uppercase tracking-wider text-[#E8EFF7]">
            Trade Ledger
          </h2>
          <span className="font-mono-num text-xs text-[#A5B3C4]">
            {transactions.length} executions
          </span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="ledger-heading"
          className="rf-table-wrapper rf-responsive-table max-h-[420px]"
        >
          <table>
            <thead>
              <tr className="border-b border-[#1D2836] bg-[#0A1018] text-left text-xs font-medium uppercase tracking-wider text-[#7E8FA3]">
                <th scope="col" className="px-4 py-2.5">Executed</th>
                <th scope="col" className="px-4 py-2.5">Ticker</th>
                <th scope="col" className="px-4 py-2.5">Side</th>
                <th scope="col" className="px-4 py-2.5 text-right">Qty</th>
                <th scope="col" className="px-4 py-2.5 text-right">Price</th>
                <th scope="col" className="px-4 py-2.5 text-right">Fees</th>
                <th scope="col" className="px-4 py-2.5">Notes</th>
                <th scope="col" className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1D2836] text-xs">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#A5B3C4]">
                    No recorded transactions yet.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr key={tx.id} className="transition-colors hover:bg-[#141D28]/70">
                    <td data-label="Executed" className="px-4 py-2.5 font-mono-num text-[#A5B3C4]">
                      {formatDateShort(tx.executedAt)}
                    </td>
                    <td data-label="Ticker" className="px-4 py-2.5 font-mono-num font-semibold text-[#E8EFF7]">
                      {tx.ticker}
                    </td>
                    <td data-label="Side" className="px-4 py-2.5">
                      <span
                        className={cn(
                          'inline-flex rounded border px-1.5 py-0.5 font-mono-num text-[11px] font-semibold',
                          tx.side === 'BUY'
                            ? 'border-[#34D399]/30 bg-[#34D399]/10 text-[#34D399]'
                            : 'border-[#F87171]/30 bg-[#F87171]/10 text-[#F87171]'
                        )}
                      >
                        {tx.side}
                      </span>
                    </td>
                    <td data-label="Qty" className="px-4 py-2.5 text-right font-mono-num text-[#E8EFF7]">
                      {formatNumber(tx.quantity, 2)}
                    </td>
                    <td data-label="Price" className="px-4 py-2.5 text-right font-mono-num text-[#E8EFF7]">
                      {formatCurrency(tx.price)}
                    </td>
                    <td data-label="Fees" className="px-4 py-2.5 text-right font-mono-num text-[#A5B3C4]">
                      {formatCurrency(tx.fees)}
                    </td>
                    <td data-label="Notes" className="max-w-[180px] truncate px-4 py-2.5 text-[#A5B3C4]">
                      {tx.notes || '—'}
                    </td>
                    <td data-label="Action" className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        aria-label={`Delete ${tx.side} ${tx.ticker} transaction`}
                        onClick={() => handleDeleteTransaction(tx.id)}
                        disabled={deletingId === tx.id}
                        className="inline-flex items-center gap-1 rounded border border-[#1D2836] bg-[#080D14] px-2 py-1 text-[11px] text-[#A5B3C4] transition-colors hover:border-[#F87171]/50 hover:text-[#F87171] disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Native Modal Dialog for Buy/Sell Trade Entry */}
      <dialog
        ref={dialogRef}
        aria-labelledby="trade-modal-title"
        {...({ closedby: 'any' } as Record<string, string>)}
        className="rf-dialog !rounded-md !border !border-[#1D2836] !bg-[#0E151E] !shadow-none"
      >
        <div className="flex items-center justify-between border-b border-[#1D2836] px-5 py-3.5">
          <h2 id="trade-modal-title" className="text-sm font-semibold text-[#E8EFF7]">
            Record Portfolio Trade
          </h2>
          <button
            type="button"
            onClick={closeTradeModal}
            aria-label="Close trade entry dialog"
            className="rounded-md p-1 text-[#A5B3C4] transition-colors hover:bg-[#141D28] hover:text-[#E8EFF7]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmitTrade} className="space-y-4 p-5">
          {tradeError && (
            <div
              role="alert"
              className="rounded-md border border-[#F87171]/40 bg-[#F87171]/10 px-3 py-2 text-xs text-[#FCA5A5]"
            >
              {tradeError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="trade-ticker" className="mb-1.5 block text-xs font-medium text-[#A5B3C4]">
                Ticker
              </label>
              <input
                id="trade-ticker"
                name="ticker"
                type="text"
                required
                value={tradeTicker}
                onChange={(e) => setTradeTicker(e.target.value.toUpperCase())}
                spellCheck={false}
                autoCapitalize="characters"
                className="h-9 w-full rounded-md border border-[#1D2836] bg-[#080D14] px-3 font-mono-num text-sm uppercase text-[#E8EFF7] focus:border-[#4CC3F7] focus:outline-none"
              />
            </div>

            <fieldset>
              <legend className="mb-1.5 block text-xs font-medium text-[#A5B3C4]">Side</legend>
              <div className="grid grid-cols-2 divide-x divide-[#1D2836] overflow-hidden rounded-md border border-[#1D2836]">
                {(['BUY', 'SELL'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    aria-pressed={tradeSide === side}
                    onClick={() => setTradeSide(side)}
                    className={cn(
                      'h-9 font-mono-num text-xs font-semibold transition-colors',
                      tradeSide === side
                        ? side === 'BUY'
                          ? 'bg-[#34D399]/15 text-[#34D399]'
                          : 'bg-[#F87171]/15 text-[#F87171]'
                        : 'bg-[#080D14] text-[#A5B3C4] hover:bg-[#141D28]'
                    )}
                  >
                    {side}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="trade-qty" className="mb-1.5 block text-xs font-medium text-[#A5B3C4]">
                Quantity
              </label>
              <input
                id="trade-qty"
                name="quantity"
                type="number"
                step="any"
                min="0.0001"
                required
                value={tradeQuantity}
                onChange={(e) => setTradeQuantity(e.target.value)}
                className="h-9 w-full rounded-md border border-[#1D2836] bg-[#080D14] px-3 font-mono-num text-sm text-[#E8EFF7] focus:border-[#4CC3F7] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="trade-price" className="mb-1.5 block text-xs font-medium text-[#A5B3C4]">
                Exec Price ($)
              </label>
              <input
                id="trade-price"
                name="price"
                type="number"
                step="any"
                min="0.01"
                required
                value={tradePrice}
                onChange={(e) => setTradePrice(e.target.value)}
                placeholder="225.00"
                className="h-9 w-full rounded-md border border-[#1D2836] bg-[#080D14] px-3 font-mono-num text-sm text-[#E8EFF7] focus:border-[#4CC3F7] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="trade-fees" className="mb-1.5 block text-xs font-medium text-[#A5B3C4]">
                Fees ($)
              </label>
              <input
                id="trade-fees"
                name="fees"
                type="number"
                step="any"
                min="0"
                value={tradeFees}
                onChange={(e) => setTradeFees(e.target.value)}
                className="h-9 w-full rounded-md border border-[#1D2836] bg-[#080D14] px-3 font-mono-num text-sm text-[#E8EFF7] focus:border-[#4CC3F7] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="trade-date" className="mb-1.5 block text-xs font-medium text-[#A5B3C4]">
                Execution Date
              </label>
              <input
                id="trade-date"
                name="executedAt"
                type="date"
                required
                value={tradeDate}
                onChange={(e) => setTradeDate(e.target.value)}
                className="h-9 w-full rounded-md border border-[#1D2836] bg-[#080D14] px-3 font-mono-num text-sm text-[#E8EFF7] focus:border-[#4CC3F7] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="trade-notes" className="mb-1.5 block text-xs font-medium text-[#A5B3C4]">
                Notes (optional)
              </label>
              <input
                id="trade-notes"
                name="notes"
                type="text"
                value={tradeNotes}
                onChange={(e) => setTradeNotes(e.target.value)}
                placeholder="Core allocation rebalance"
                className="h-9 w-full rounded-md border border-[#1D2836] bg-[#080D14] px-3 text-sm text-[#E8EFF7] placeholder-[#7E8FA3] focus:border-[#4CC3F7] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#1D2836] pt-4">
            <button
              type="button"
              onClick={closeTradeModal}
              className="rounded-md border border-[#1D2836] bg-[#080D14] px-3.5 py-2 text-xs font-medium text-[#A5B3C4] transition-colors hover:bg-[#141D28] hover:text-[#E8EFF7]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingTrade || (!modalOpen && false)}
              className="rounded-md bg-[#4CC3F7] px-4 py-2 text-xs font-semibold text-[#04121C] transition-colors hover:bg-[#6FD2F9] active:scale-[0.98] disabled:opacity-60"
            >
              {submittingTrade ? 'Submitting...' : `Submit ${tradeSide} Order`}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
