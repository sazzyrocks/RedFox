import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TickerProvider } from '../context/TickerContext';
import { PredictionsPage } from '../pages/PredictionsPage';
import { api } from '../lib/api';

describe('PredictionsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('generates prediction and displays range bar, stub mode badge, feature drivers, and analytical disclaimer', async () => {
    const user = userEvent.setup();

    vi.spyOn(api.market, 'analysis').mockResolvedValue({
      ticker: 'NVDA',
      name: 'NVIDIA Corporation',
      period: '3mo',
      quote: {
        ticker: 'NVDA',
        name: 'NVIDIA Corporation',
        price: 138.4,
        previousClose: 136.0,
        change: 2.4,
        changePercent: 1.76,
        open: 136.5,
        high: 139.1,
        low: 135.8,
        volume: 42000000,
      },
      candles: [
        { time: '2026-12-08', open: 134, high: 137, low: 133, close: 136, volume: 35000000 },
        { time: '2026-12-09', open: 136, high: 139.1, low: 135.8, close: 138.4, volume: 42000000 },
      ],
      indicators: [],
      latestIndicators: {
        rsi14: 61.5,
        macd: 1.42,
        macdSignal: 1.08,
        macdHistogram: 0.34,
        sma20: 133.2,
        sma50: 127.8,
        sma200: 112.4,
        ema12: 135.5,
        ema26: 132.1,
        bbUpper: 141.2,
        bbMiddle: 133.2,
        bbLower: 125.2,
        atr14: 3.6,
      },
      trend: { regime: 'BULLISH', score: 62, signals: ['Price above SMA 20/50/200'] },
    });

    vi.spyOn(api.predictions, 'list').mockResolvedValue({ predictions: [] });

    const generateSpy = vi.spyOn(api.predictions, 'generate').mockResolvedValue({
      prediction: {
        id: 'pred-1',
        userId: 'u-1',
        ticker: 'NVDA',
        model: 'xgboost',
        horizonDays: 20,
        mode: 'technical_baseline_stub',
        direction: 'BULLISH',
        confidence: 0.78,
        basePrice: 138.4,
        predictedLow: 133.1,
        predictedMedian: 146.25,
        predictedHigh: 158.9,
        featureDrivers: [
          { feature: 'RSI(14) Momentum', impact: 0.42, value: '61.5', direction: 'BULLISH' },
          { feature: 'MACD Histogram', impact: 0.31, value: '+0.34', direction: 'BULLISH' },
        ],
        outOfSampleAccuracy: 0.71,
        status: 'PENDING',
        targetDate: '2026-12-30T16:00:00.000Z',
        createdAt: '2026-12-10T16:00:00.000Z',
        evaluation: null,
      },
    });

    render(
      <TickerProvider>
        <PredictionsPage />
      </TickerProvider>
    );

    await user.click(screen.getByRole('button', { name: '20D' }));
    await user.click(
      screen.getByRole('button', { name: /XGBoost.*Gradient Boosted Trees/i })
    );
    await user.click(screen.getByRole('button', { name: /Generate Prediction/i }));

    await waitFor(() => {
      expect(generateSpy).toHaveBeenCalledWith(
        {
          ticker: 'NVDA',
          horizonDays: 20,
          model: 'xgboost',
        },
        expect.anything()
      );
    });

    expect(screen.getByTestId('stub-mode-badge')).toHaveTextContent(
      /Technical Baseline Stub Mode/i
    );
    expect(screen.getByTestId('direction-badge')).toHaveTextContent('BULLISH');
    expect(screen.getByText('78.0%')).toBeInTheDocument();
    expect(screen.getByText('71.0%')).toBeInTheDocument();
    expect(screen.getByText('$133.10')).toBeInTheDocument();
    expect(screen.getByText('$146.25')).toBeInTheDocument();
    expect(screen.getByText('$158.90')).toBeInTheDocument();
    expect(screen.getByText('RSI(14) Momentum')).toBeInTheDocument();
    expect(screen.getByText(/Analytical predictions only — not financial advice/i)).toBeInTheDocument();
  });
});
