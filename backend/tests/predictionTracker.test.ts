import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config } from '../src/config';
import { MemoryRepository } from '../src/db/repository';
import {
  evaluatePendingPredictions,
  generatePrediction,
  getPredictionMetrics,
} from '../src/services/predictionTracker';

describe('predictionTracker', () => {
  let repo: MemoryRepository;
  let userId: string;
  const originalMlServiceUrl = config.mlServiceUrl;

  beforeEach(async () => {
    config.mlServiceUrl = '';
    repo = new MemoryRepository();
    const user = await repo.createUser({
      email: 'analyst@redfox.ai',
      passwordHash: 'hash',
      name: 'Analyst',
    });
    userId = user.id;
  });

  afterEach(() => {
    config.mlServiceUrl = originalMlServiceUrl;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('generates and persists prediction with technical_baseline_stub mode', async () => {
    const pred = await generatePrediction(repo, userId, {
      ticker: 'NVDA',
      horizonDays: 5,
      model: 'ensemble',
    });

    expect(pred.ticker).toBe('NVDA');
    expect(pred.model).toBe('ensemble');
    expect(pred.mode).toBe('technical_baseline_stub');
    expect(pred.status).toBe('PENDING');
    expect(pred.predictedLow).toBeLessThanOrEqual(pred.predictedMedian);
    expect(pred.predictedMedian).toBeLessThanOrEqual(pred.predictedHigh);
    expect(pred.confidence).toBeGreaterThanOrEqual(0.5);
    expect(pred.confidence).toBeLessThanOrEqual(1);
    expect(pred.featureDrivers.length).toBeGreaterThan(0);
  });

  it('uses mode: ml_service when ML_SERVICE_URL returns a valid ML payload and falls back on error/timeout', async () => {
    config.mlServiceUrl = 'http://ml-service.local:8000/';

    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        direction: 'BULLISH',
        confidence: 0.8345,
        predictedLow: 128.4,
        predictedMedian: 135.25,
        predictedHigh: 142.9,
        featureDrivers: [
          {
            feature: 'RSI(14)',
            impact: 0.36,
            value: '63.2',
            direction: 'BULLISH',
          },
          {
            feature: 'MACD Histogram',
            impact: 0.29,
            value: '+0.412',
            direction: 'BULLISH',
          },
        ],
        outOfSampleAccuracy: 0.7425,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const mlPred = await generatePrediction(repo, userId, {
      ticker: 'NVDA',
      horizonDays: 5,
      model: 'xgboost',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://ml-service.local:8000/api/v1/predict',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: expect.any(AbortSignal),
      })
    );
    expect(setTimeoutSpy.mock.calls.some((call) => call[1] === 25000)).toBe(true);

    expect(mlPred.mode).toBe('ml_service');
    expect(mlPred.direction).toBe('BULLISH');
    expect(mlPred.confidence).toBe(0.8345);
    expect(mlPred.predictedLow).toBe(128.4);
    expect(mlPred.predictedMedian).toBe(135.25);
    expect(mlPred.predictedHigh).toBe(142.9);
    expect(mlPred.outOfSampleAccuracy).toBe(0.7425);
    expect(mlPred.featureDrivers).toHaveLength(2);

    // Timeout / network abort falls back cleanly to technical_baseline_stub
    fetchMock.mockRejectedValueOnce(new DOMException('The operation was aborted', 'AbortError'));
    const timeoutFallback = await generatePrediction(repo, userId, {
      ticker: 'AAPL',
      horizonDays: 5,
      model: 'pytorch',
    });
    expect(timeoutFallback.mode).toBe('technical_baseline_stub');
    expect(timeoutFallback.predictedLow).toBeLessThanOrEqual(timeoutFallback.predictedMedian);
    expect(timeoutFallback.predictedMedian).toBeLessThanOrEqual(timeoutFallback.predictedHigh);

    // Non-2xx response falls back cleanly to technical_baseline_stub
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({ detail: 'Service unavailable' }),
    });
    const errorFallback = await generatePrediction(repo, userId, {
      ticker: 'MSFT',
      horizonDays: 1,
      model: 'sklearn',
    });
    expect(errorFallback.mode).toBe('technical_baseline_stub');

    // Invalid ML payload (e.g. invalid direction / missing required fields) falls back cleanly
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        direction: 'SIDEWAYS',
        confidence: 0.7,
        predictedLow: 100,
        predictedMedian: 105,
        predictedHigh: 110,
      }),
    });
    const invalidPayloadFallback = await generatePrediction(repo, userId, {
      ticker: 'SPY',
      horizonDays: 20,
      model: 'ensemble',
    });
    expect(invalidPayloadFallback.mode).toBe('technical_baseline_stub');
  });

  it('evaluates only due pending predictions and aggregates model accuracy & MAE metrics', async () => {
    const pastTarget = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const futureTarget = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await repo.createPrediction({
      userId,
      ticker: 'AAPL',
      model: 'xgboost',
      horizonDays: 5,
      mode: 'technical_baseline_stub',
      direction: 'BULLISH',
      confidence: 0.75,
      basePrice: 200,
      predictedLow: 202,
      predictedMedian: 208,
      predictedHigh: 214,
      featureDrivers: [{ feature: 'RSI(14)', impact: 0.3, value: '62', direction: 'BULLISH' }],
      outOfSampleAccuracy: 0.71,
      status: 'PENDING',
      targetDate: pastTarget,
      createdAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000),
    });

    await repo.createPrediction({
      userId,
      ticker: 'MSFT',
      model: 'xgboost',
      horizonDays: 5,
      mode: 'technical_baseline_stub',
      direction: 'BULLISH',
      confidence: 0.7,
      basePrice: 400,
      predictedLow: 404,
      predictedMedian: 412,
      predictedHigh: 420,
      featureDrivers: [{ feature: 'MACD', impact: 0.25, value: '+0.4', direction: 'BULLISH' }],
      outOfSampleAccuracy: 0.71,
      status: 'PENDING',
      targetDate: futureTarget,
      createdAt: new Date(),
    });

    const evalRun = await evaluatePendingPredictions(repo, {
      userId,
      priceResolver: async () => 210,
    });

    expect(evalRun.evaluatedCount).toBe(1);
    expect(evalRun.evaluations[0].evaluation.actualClose).toBe(210);
    expect(evalRun.evaluations[0].evaluation.directionCorrect).toBe(true);
    expect(evalRun.evaluations[0].evaluation.withinRange).toBe(true);
    expect(evalRun.evaluations[0].evaluation.absoluteError).toBe(2);

    const metrics = await getPredictionMetrics(repo, userId);
    expect(metrics.overall.totalPredictions).toBe(2);
    expect(metrics.overall.evaluatedPredictions).toBe(1);
    expect(metrics.overall.pendingPredictions).toBe(1);
    expect(metrics.overall.directionalAccuracy).toBe(100);
    expect(metrics.overall.mae).toBe(2);
    expect(metrics.overall.rangeHitRate).toBe(100);

    const xgbMetric = metrics.models.find((m) => m.model === 'xgboost')!;
    expect(xgbMetric.evaluatedPredictions).toBe(1);
    expect(xgbMetric.pendingPredictions).toBe(1);
  });
});
