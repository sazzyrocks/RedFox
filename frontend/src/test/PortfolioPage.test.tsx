import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TickerProvider } from '../context/TickerContext';
import { PortfolioPage } from '../pages/PortfolioPage';
import { api } from '../lib/api';

describe('PortfolioPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders KPI strip with formatted currency & signed P&L and handles trade entry + delete', async () => {
    const user = userEvent.setup();

    vi.spyOn(api.portfolio, 'summary').mockResolvedValue({
      portfolioId: 'p-1',
      name: 'RedFox Core Portfolio',
      currency: 'USD',
      totalValue: 124580.5,
      totalCostBasis: 102000.0,
      unrealizedPnl: 22580.5,
      unrealizedPnlPercent: 22.14,
      realizedPnl: 4125.75,
      totalPnl: 26706.25,
      dayChange: 950.2,
      dayChangePercent: 0.77,
      holdingsCount: 2,
      holdings: [
        {
          ticker: 'NVDA',
          quantity: 400,
          avgCostBasis: 95.0,
          costBasis: 38000.0,
          currentPrice: 138.4,
          marketValue: 55360.0,
          unrealizedPnl: 17360.0,
          unrealizedPnlPercent: 45.68,
          realizedPnl: 1200.0,
          weight: 44.4,
        },
        {
          ticker: 'JPM',
          quantity: 100,
          avgCostBasis: 230.0,
          costBasis: 23000.0,
          currentPrice: 224.5,
          marketValue: 22450.0,
          unrealizedPnl: -550.0,
          unrealizedPnlPercent: -2.39,
          realizedPnl: 0,
          weight: 18.0,
        },
      ],
    });

    vi.spyOn(api.portfolio, 'transactions').mockResolvedValue({
      transactions: [
        {
          id: 'tx-1',
          portfolioId: 'p-1',
          ticker: 'NVDA',
          side: 'BUY',
          quantity: 400,
          price: 95.0,
          fees: 0,
          executedAt: '2026-06-15T16:00:00.000Z',
          notes: 'Core AI compute lot',
          createdAt: '2026-06-15T16:00:00.000Z',
        },
      ],
    });

    const createSpy = vi.spyOn(api.portfolio, 'createTransaction').mockResolvedValue({
      transaction: {
        id: 'tx-2',
        portfolioId: 'p-1',
        ticker: 'AAPL',
        side: 'BUY',
        quantity: 10,
        price: 226.8,
        fees: 0,
        executedAt: '2026-12-10T16:00:00.000Z',
        notes: 'Test add',
        createdAt: '2026-12-10T16:00:00.000Z',
      },
    });

    const deleteSpy = vi
      .spyOn(api.portfolio, 'deleteTransaction')
      .mockResolvedValue({ deleted: true });

    render(
      <TickerProvider>
        <PortfolioPage />
      </TickerProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('kpi-total-value')).toHaveTextContent('$124,580.50');
    });

    expect(screen.getByTestId('kpi-cost-basis')).toHaveTextContent('$102,000.00');
    expect(screen.getByTestId('kpi-unrealized-pnl')).toHaveTextContent('+$22,580.50');
    expect(screen.getByTestId('kpi-unrealized-pnl')).toHaveTextContent('+22.14%');
    expect(screen.getByTestId('kpi-realized-pnl')).toHaveTextContent('+$4,125.75');

    // Negative holding formatting
    expect(screen.getByText('-$550.00 (-2.39%)')).toBeInTheDocument();

    // Open Trade Modal & submit
    await user.click(screen.getByRole('button', { name: /Record Trade/i }));
    const priceInput = screen.getByLabelText(/Exec Price/i);
    await user.clear(priceInput);
    await user.type(priceInput, '226.80');
    await user.click(screen.getByRole('button', { name: /Submit BUY Order/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          ticker: 'AAPL',
          side: 'BUY',
          quantity: 10,
          price: 226.8,
        })
      );
    });

    // Delete transaction
    await user.click(screen.getByRole('button', { name: /Delete BUY NVDA transaction/i }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('tx-1');
    });
  });
});
