import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RiskPage } from '../pages/RiskPage';
import { api } from '../lib/api';

describe('RiskPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('displays institutional risk metrics, diversification gauge, risk weights, and correlation matrix', async () => {
    vi.spyOn(api.portfolio, 'risk').mockResolvedValue({
      annualizedReturn: 18.4,
      annualizedVolatility: 21.65,
      sharpeRatio: 1.34,
      sortinoRatio: 1.92,
      maxDrawdown: 14.8,
      var95: 2.35,
      betaVsSpy: 1.18,
      diversificationScore: 76,
      hhi: 0.24,
      holdingWeights: [
        {
          ticker: 'NVDA',
          weight: 45.0,
          annualizedVolatility: 42.1,
          beta: 1.65,
          riskContribution: 61.2,
        },
        {
          ticker: 'SPY',
          weight: 55.0,
          annualizedVolatility: 14.2,
          beta: 1.0,
          riskContribution: 38.8,
        },
      ],
      correlationMatrix: {
        tickers: ['NVDA', 'SPY'],
        matrix: [
          [1.0, 0.72],
          [0.72, 1.0],
        ],
      },
    });

    render(<RiskPage />);

    await waitFor(() => {
      expect(screen.getByTestId('metric-volatility')).toHaveTextContent('21.65%');
    });

    expect(screen.getByTestId('metric-sharpe')).toHaveTextContent('1.34');
    expect(screen.getByTestId('metric-sortino')).toHaveTextContent('1.92');
    expect(screen.getByTestId('metric-drawdown')).toHaveTextContent('-14.80%');
    expect(screen.getByTestId('metric-var95')).toHaveTextContent('-2.35%');
    expect(screen.getByTestId('metric-beta')).toHaveTextContent('1.18');
    expect(screen.getByTestId('diversification-score')).toHaveTextContent('76');

    expect(screen.getByText('61.2%')).toBeInTheDocument();
    expect(screen.getByText('38.8%')).toBeInTheDocument();
    expect(screen.getAllByText('0.72').length).toBe(2);
    expect(screen.getAllByText('1.00').length).toBeGreaterThanOrEqual(2);
  });
});
