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
      <div className="flex flex-col gap-3 border-b border-rule pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-medium tracking-tight text-ink">
            Portfolio &amp; Trade Ledger
          </h1>
          <p className="mt-0.5 text-xs text-ink-2">
            Chronological weighted-average cost basis accounting with oversell protection.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openTradeModal()}
          className="inline-flex items-center gap-1.5 bg-accent px-3.5 py-2 text-xs font-medium text-accent-ink transition-colors hover:opacity-90 active:scale-[0.98]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Record Trade</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="border border-bearish/40 bg-bearish/10 px-4 py-2.5 text-xs text-bearish"
        >
          {error}
        </div>
      )}

      <section
        aria-label="Portfolio Key Performance Indicators"
        className="grid grid-cols-2 divide-y divide-rule border border-rule bg-paper-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0"
      >
        <div className="px-4 py-3.5" data-testid="kpi-total-value">
          <div className="text-xs font-medium text-muted">
            Total Value
          </div>
          <div className="mt-1 font-mono-num text-xl font-medium text-ink">
            {summary ? formatCurrency(summary.totalValue) : '—'}
          </div>
          <div className="mt-1 font-mono-num text-xs text-ink-2">
            {summary ? `${summary.holdingsCount} Active Holdings` : 'Loading…'}
          </div>
        </div>

        <div className="px-4 py-3.5 max-lg:border-l max-lg:border-rule" data-testid="kpi-cost-basis">
          <div className="text-xs font-medium text-muted">
            Cost Basis
          </div>
          <div className="mt-1 font-mono-num text-xl font-medium text-ink">
            {summary ? formatCurrency(summary.totalCostBasis) : '—'}
          </div>
          <div className="mt-1 font-mono-num text-xs text-ink-2">
            Weighted-average open capital
          </div>
        </div>

        <div className="px-4 py-3.5" data-testid="kpi-unrealized-pnl">
          <div className="text-xs font-medium text-muted">
            Unrealized P&amp;L
          </div>
          <div
            className={cn(
              'mt-1 flex items-center gap-1 font-mono-num text-xl font-medium',
              (summary?.unrealizedPnl ?? 0) >= 0 ? 'text-bullish' : 'text-bearish'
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
              (summary?.unrealizedPnlPercent ?? 0) >= 0 ? 'text-bullish/90' : 'text-bearish/90'
            )}
          >
            {summary ? formatPercent(summary.unrealizedPnlPercent) : '—'}
          </div>
        </div>

        <div className="px-4 py-3.5 max-lg:border-l max-lg:border-rule" data-testid="kpi-realized-pnl">
          <div className="text-xs font-medium text-muted">
            Realized P&amp;L
          </div>
          <div
            className={cn(
              'mt-1 flex items-center gap-1 font-mono-num text-xl font-medium',
              (summary?.realizedPnl ?? 0) >= 0 ? 'text-bullish' : 'text-bearish'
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
          <div className="mt-1 font-mono-num text-xs text-ink-2">
            Closed &amp; trimmed lots
          </div>
        </div>
      </section>

      <section
        className="overflow-hidden border border-rule bg-paper-2"
        aria-labelledby="holdings-heading"
      >
        <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
          <h2 id="holdings-heading" className="text-xs font-medium text-ink">
            Open Positions
          </h2>
          <span className="font-mono-num text-xs text-ink-2">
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
              <tr className="border-b border-rule bg-paper-3 text-left text-xs font-medium text-muted">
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
            <tbody className="divide-y divide-rule-2 text-xs">
              {loading && !summary ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={8} className="px-4 py-3">
                      <div className="h-4 w-full animate-pulse bg-paper-3" />
                    </td>
                  </tr>
                ))
              ) : !summary || summary.holdings.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted">
                    No open holdings. Select &ldquo;Record Trade&rdquo; to enter your first position.
                  </td>
                </tr>
              ) : (
                summary.holdings.map((h) => {
                  const pos = h.unrealizedPnl >= 0;
                  return (
                    <tr key={h.ticker} className="transition-colors hover:bg-paper-3/60">
                      <td data-label="Ticker" className="px-4 py-2.5 font-mono-num font-medium text-ink">
                        <button
                          type="button"
                          onClick={() => setSelectedTicker(h.ticker)}
                          className="text-left text-ink transition-colors hover:text-accent"
                        >
                          {h.ticker}
                        </button>
                      </td>
                      <td data-label="Shares" className="px-4 py-2.5 text-right font-mono-num text-ink">
                        {formatNumber(h.quantity, 2)}
                      </td>
                      <td data-label="Avg Cost" className="px-4 py-2.5 text-right font-mono-num text-ink-2">
                        {formatCurrency(h.avgCostBasis)}
                      </td>
                      <td data-label="Mark Price" className="px-4 py-2.5 text-right font-mono-num text-ink">
                        {formatCurrency(h.currentPrice)}
                      </td>
                      <td data-label="Market Value" className="px-4 py-2.5 text-right font-mono-num font-medium text-ink">
                        {formatCurrency(h.marketValue)}
                      </td>
                      <td
                        data-label="Unrealized P&L"
                        className={cn(
                          'px-4 py-2.5 text-right font-mono-num font-medium',
                          pos ? 'text-bullish' : 'text-bearish'
                        )}
                      >
                        {formatSignedCurrency(h.unrealizedPnl)} ({formatPercent(h.unrealizedPnlPercent)})
                      </td>
                      <td data-label="Weight" className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <div className="hidden h-1 w-14 overflow-hidden bg-paper-3 sm:block">
                            <div
                              className="h-full bg-accent"
                              style={{ width: `${Math.min(100, Math.max(0, h.weight))}%` }}
                            />
                          </div>
                          <span className="w-11 text-right font-mono-num text-ink-2">
                            {formatNumber(h.weight, 1)}%
                          </span>
                        </div>
                      </td>
                      <td data-label="Order" className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openTradeModal(h.ticker, 'BUY')}
                            className="border border-rule bg-paper px-2 py-0.5 font-mono-num text-[11px] font-medium text-ink-2 transition-colors hover:border-bullish/50 hover:text-bullish"
                          >
                            Buy
                          </button>
                          <button
                            type="button"
                            onClick={() => openTradeModal(h.ticker, 'SELL')}
                            className="border border-rule bg-paper px-2 py-0.5 font-mono-num text-[11px] font-medium text-ink-2 transition-colors hover:border-bearish/50 hover:text-bearish"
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

      <section
        className="overflow-hidden border border-rule bg-paper-2"
        aria-labelledby="ledger-heading"
      >
        <div className="flex items-center justify-between border-b border-rule px-4 py-2.5">
          <h2 id="ledger-heading" className="text-xs font-medium text-ink">
            Trade Ledger
          </h2>
          <span className="font-mono-num text-xs text-ink-2">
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
              <tr className="border-b border-rule bg-paper-3 text-left text-xs font-medium text-muted">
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
            <tbody className="divide-y divide-rule-2 text-xs">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted">
                    No recorded transactions yet.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr key={tx.id} className="transition-colors hover:bg-paper-3/60">
                    <td data-label="Executed" className="px-4 py-2.5 font-mono-num text-ink-2">
                      {formatDateShort(tx.executedAt)}
                    </td>
                    <td data-label="Ticker" className="px-4 py-2.5 font-mono-num font-medium text-ink">
                      {tx.ticker}
                    </td>
                    <td data-label="Side" className="px-4 py-2.5">
                      <span
                        className={cn(
                          'inline-flex border px-1.5 py-0.5 font-mono-num text-[11px] font-medium',
                          tx.side === 'BUY'
                            ? 'border-bullish/30 bg-bullish/10 text-bullish'
                            : 'border-bearish/30 bg-bearish/10 text-bearish'
                        )}
                      >
                        {tx.side}
                      </span>
                    </td>
                    <td data-label="Qty" className="px-4 py-2.5 text-right font-mono-num text-ink">
                      {formatNumber(tx.quantity, 2)}
                    </td>
                    <td data-label="Price" className="px-4 py-2.5 text-right font-mono-num text-ink">
                      {formatCurrency(tx.price)}
                    </td>
                    <td data-label="Fees" className="px-4 py-2.5 text-right font-mono-num text-ink-2">
                      {formatCurrency(tx.fees)}
                    </td>
                    <td data-label="Notes" className="max-w-[180px] truncate px-4 py-2.5 text-ink-2">
                      {tx.notes || '—'}
                    </td>
                    <td data-label="Action" className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        aria-label={`Delete ${tx.side} ${tx.ticker} transaction`}
                        onClick={() => handleDeleteTransaction(tx.id)}
                        disabled={deletingId === tx.id}
                        className="inline-flex items-center gap-1 border border-rule bg-paper px-2 py-1 text-[11px] text-ink-2 transition-colors hover:border-bearish/50 hover:text-bearish disabled:opacity-55"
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

      <dialog
        ref={dialogRef}
        aria-labelledby="trade-modal-title"
        {...({ closedby: 'any' } as Record<string, string>)}
        className="rf-dialog"
      >
        <div className="flex items-center justify-between border-b border-rule px-5 py-3.5">
          <h2 id="trade-modal-title" className="text-sm font-medium text-ink">
            Record Portfolio Trade
          </h2>
          <button
            type="button"
            onClick={closeTradeModal}
            aria-label="Close trade entry dialog"
            className="p-1 text-ink-2 transition-colors hover:bg-paper-3 hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmitTrade} className="space-y-4 p-5">
          {tradeError && (
            <div
              role="alert"
              className="border border-bearish/40 bg-bearish/10 px-3 py-2 text-xs text-bearish"
            >
              {tradeError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="trade-ticker" className="mb-1.5 block text-xs font-medium text-ink-2">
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
                className="h-9 w-full border border-rule bg-paper px-3 font-mono-num text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <fieldset>
              <legend className="mb-1.5 block text-xs font-medium text-ink-2">Side</legend>
              <div className="grid grid-cols-2 divide-x divide-rule border border-rule">
                {(['BUY', 'SELL'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    aria-pressed={tradeSide === side}
                    onClick={() => setTradeSide(side)}
                    className={cn(
                      'h-9 font-mono-num text-xs font-medium transition-colors',
                      tradeSide === side
                        ? side === 'BUY'
                          ? 'bg-bullish/15 text-bullish'
                          : 'bg-bearish/15 text-bearish'
                        : 'bg-paper text-ink-2 hover:bg-paper-3'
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
              <label htmlFor="trade-qty" className="mb-1.5 block text-xs font-medium text-ink-2">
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
                className="h-9 w-full border border-rule bg-paper px-3 font-mono-num text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="trade-price" className="mb-1.5 block text-xs font-medium text-ink-2">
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
                className="h-9 w-full border border-rule bg-paper px-3 font-mono-num text-sm text-ink placeholder-muted focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="trade-fees" className="mb-1.5 block text-xs font-medium text-ink-2">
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
                className="h-9 w-full border border-rule bg-paper px-3 font-mono-num text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="trade-date" className="mb-1.5 block text-xs font-medium text-ink-2">
                Execution Date
              </label>
              <input
                id="trade-date"
                name="executedAt"
                type="date"
                required
                value={tradeDate}
                onChange={(e) => setTradeDate(e.target.value)}
                className="h-9 w-full border border-rule bg-paper px-3 font-mono-num text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="trade-notes" className="mb-1.5 block text-xs font-medium text-ink-2">
                Notes (optional)
              </label>
              <input
                id="trade-notes"
                name="notes"
                type="text"
                value={tradeNotes}
                onChange={(e) => setTradeNotes(e.target.value)}
                placeholder="Core allocation rebalance"
                className="h-9 w-full border border-rule bg-paper px-3 text-sm text-ink placeholder-muted focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-rule pt-4">
            <button
              type="button"
              onClick={closeTradeModal}
              className="border border-rule bg-paper px-3.5 py-2 text-xs font-medium text-ink-2 transition-colors hover:bg-paper-3 hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingTrade || (!modalOpen && false)}
              className="bg-accent px-4 py-2 text-xs font-medium text-accent-ink transition-colors hover:opacity-90 active:scale-[0.98] disabled:opacity-55"
            >
              {submittingTrade ? 'Submitting…' : `Submit ${tradeSide} Order`}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
