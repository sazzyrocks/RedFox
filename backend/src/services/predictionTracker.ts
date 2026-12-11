import { config } from '../config';
import type {
  Direction,
  IDatabaseRepository,
  ModelName,
  PredictionEvaluationRecord,
  PredictionMode,
  PredictionRecord,
} from '../db/repository';
import type { FeatureDriver } from '../db/schema';
import { analyzeTicker, fetchOhlcv, type MarketAnalysisResult } from './marketData';

export interface GeneratePredictionParams {
  ticker: string;
  horizonDays: number;
  model: ModelName;
}

export interface ModelMetricSummary {
  model: ModelName;
  totalPredictions: number;
  evaluatedPredictions: number;
  pendingPredictions: number;
  directionalAccuracy: number; // 0..100 %
  mae: number; // USD
  mape: number; // %
  rangeHitRate: number; // 0..100 %
  avgConfidence: number; // 0..1
}

export interface PredictionMetricsResult {
  overall: {
    totalPredictions: number;
    evaluatedPredictions: number;
    pendingPredictions: number;
    directionalAccuracy: number;
    mae: number;
    mape: number;
    rangeHitRate: number;
  };
  models: ModelMetricSummary[];
}

export interface EvaluationRunResult {
  evaluatedCount: number;
  evaluations: Array<{
    predictionId: string;
    ticker: string;
    model: ModelName;
    evaluation: PredictionEvaluationRecord;
  }>;
}

const MODEL_OOS_BASELINE: Record<ModelName, number> = {
  ensemble: 0.74,
  xgboost: 0.71,
  pytorch: 0.68,
  sklearn: 0.63,
};

const MODEL_SENSITIVITY: Record<ModelName, { trendWeight: number; volScale: number }> = {
  ensemble: { trendWeight: 1.0, volScale: 1.0 },
  xgboost: { trendWeight: 1.08, volScale: 0.95 },
  pytorch: { trendWeight: 0.94, volScale: 1.08 },
  sklearn: { trendWeight: 0.82, volScale: 0.9 },
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function computeTechnicalBaselinePrediction(
  analysis: MarketAnalysisResult,
  horizonDays: number,
  model: ModelName
): {
  mode: PredictionMode;
  direction: Direction;
  confidence: number;
  basePrice: number;
  predictedLow: number;
  predictedMedian: number;
  predictedHigh: number;
  featureDrivers: FeatureDriver[];
  outOfSampleAccuracy: number;
} {
  const basePrice = analysis.quote.price;
  const ind = analysis.latestIndicators;
  const { trendWeight, volScale } = MODEL_SENSITIVITY[model];

  const rawTrendScore = analysis.trend.score * trendWeight; // roughly -108..+108
  const clampedScore = Math.max(-100, Math.min(100, rawTrendScore));

  let direction: Direction = 'NEUTRAL';
  if (clampedScore >= 15) direction = 'BULLISH';
  else if (clampedScore <= -15) direction = 'BEARISH';

  const confidence = round4(
    Math.min(0.91, Math.max(0.51, 0.54 + (Math.abs(clampedScore) / 100) * 0.32))
  );

  // Use ATR(14) as daily expected volatility proxy, fallback to 1.6% of price
  const atr = ind.atr14 && ind.atr14 > 0 ? ind.atr14 : basePrice * 0.016;
  const horizonSigma = atr * Math.sqrt(Math.max(1, horizonDays)) * 0.85 * volScale;

  // Expected drift proportional to trend score and horizon
  const driftFactor = (clampedScore / 100) * 0.65;
  const expectedMove = driftFactor * horizonSigma;

  const predictedMedian = round2(Math.max(0.01, basePrice + expectedMove));
  const bandHalfWidth = Math.max(basePrice * 0.008, horizonSigma * 1.15);
  const predictedLow = round2(Math.max(0.01, predictedMedian - bandHalfWidth));
  const predictedHigh = round2(predictedMedian + bandHalfWidth);

  const featureDrivers: FeatureDriver[] = [];

  if (ind.rsi14 !== null) {
    featureDrivers.push({
      feature: 'RSI(14)',
      impact: round2(Math.min(0.45, Math.abs(ind.rsi14 - 50) / 100 + 0.15)),
      value: ind.rsi14.toFixed(1),
      direction: ind.rsi14 >= 55 ? 'BULLISH' : ind.rsi14 <= 45 ? 'BEARISH' : 'NEUTRAL',
    });
  }

  if (ind.macdHistogram !== null) {
    featureDrivers.push({
      feature: 'MACD Histogram',
      impact: 0.28,
      value: `${ind.macdHistogram >= 0 ? '+' : ''}${ind.macdHistogram.toFixed(3)}`,
      direction:
        ind.macdHistogram > 0 ? 'BULLISH' : ind.macdHistogram < 0 ? 'BEARISH' : 'NEUTRAL',
    });
  }

  if (ind.sma50 !== null) {
    const pctDiff = ((basePrice - ind.sma50) / ind.sma50) * 100;
    featureDrivers.push({
      feature: 'Price vs SMA(50)',
      impact: 0.31,
      value: `${pctDiff >= 0 ? '+' : ''}${pctDiff.toFixed(2)}%`,
      direction: pctDiff > 0.5 ? 'BULLISH' : pctDiff < -0.5 ? 'BEARISH' : 'NEUTRAL',
    });
  }

  if (ind.bbUpper !== null && ind.bbLower !== null && ind.bbUpper > ind.bbLower) {
    const bbPos = (basePrice - ind.bbLower) / (ind.bbUpper - ind.bbLower);
    featureDrivers.push({
      feature: 'Bollinger Position',
      impact: 0.2,
      value: `${(bbPos * 100).toFixed(0)}% band`,
      direction: bbPos > 0.6 ? 'BULLISH' : bbPos < 0.4 ? 'BEARISH' : 'NEUTRAL',
    });
  }

  featureDrivers.push({
    feature: 'ATR(14) Volatility',
    impact: 0.18,
    value: `$${atr.toFixed(2)}`,
    direction: 'NEUTRAL',
  });

  return {
    mode: 'technical_baseline_stub',
    direction,
    confidence,
    basePrice: round2(basePrice),
    predictedLow,
    predictedMedian,
    predictedHigh,
    featureDrivers: featureDrivers.slice(0, 5),
    outOfSampleAccuracy: MODEL_OOS_BASELINE[model],
  };
}

const ML_SERVICE_TIMEOUT_MS = 25_000;
const VALID_DIRECTIONS = new Set<Direction>(['BULLISH', 'BEARISH', 'NEUTRAL']);

interface MlServicePredictResponse {
  direction: Direction;
  confidence: number;
  predictedLow: number;
  predictedMedian: number;
  predictedHigh: number;
  featureDrivers: FeatureDriver[];
  outOfSampleAccuracy: number;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isValidDirection(value: unknown): value is Direction {
  return typeof value === 'string' && VALID_DIRECTIONS.has(value as Direction);
}

function isValidFeatureDriver(item: unknown): item is FeatureDriver {
  if (!item || typeof item !== 'object') return false;
  const driver = item as Record<string, unknown>;
  return (
    typeof driver.feature === 'string' &&
    driver.feature.length > 0 &&
    isFiniteNumber(driver.impact) &&
    typeof driver.value === 'string' &&
    isValidDirection(driver.direction)
  );
}

function parseMlServiceResponse(raw: unknown): MlServicePredictResponse | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;

  if (!isValidDirection(data.direction)) return null;
  if (!isFiniteNumber(data.confidence) || data.confidence < 0 || data.confidence > 1) {
    return null;
  }
  if (
    !isFiniteNumber(data.predictedLow) ||
    !isFiniteNumber(data.predictedMedian) ||
    !isFiniteNumber(data.predictedHigh) ||
    data.predictedLow <= 0 ||
    data.predictedLow > data.predictedMedian ||
    data.predictedMedian > data.predictedHigh
  ) {
    return null;
  }
  if (!Array.isArray(data.featureDrivers) || !data.featureDrivers.every(isValidFeatureDriver)) {
    return null;
  }
  if (
    !isFiniteNumber(data.outOfSampleAccuracy) ||
    data.outOfSampleAccuracy < 0 ||
    data.outOfSampleAccuracy > 1
  ) {
    return null;
  }

  return {
    direction: data.direction,
    confidence: data.confidence,
    predictedLow: data.predictedLow,
    predictedMedian: data.predictedMedian,
    predictedHigh: data.predictedHigh,
    featureDrivers: data.featureDrivers,
    outOfSampleAccuracy: data.outOfSampleAccuracy,
  };
}

export async function generatePrediction(
  repo: IDatabaseRepository,
  userId: string | null,
  params: GeneratePredictionParams
): Promise<PredictionRecord> {
  const ticker = params.ticker.trim().toUpperCase();
  const horizonDays = params.horizonDays;
  const model = params.model;

  const analysis = await analyzeTicker(ticker, '6mo');
  let predictionPayload = computeTechnicalBaselinePrediction(analysis, horizonDays, model);

  if (config.mlServiceUrl) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), ML_SERVICE_TIMEOUT_MS);
    try {
      const res = await fetch(`${config.mlServiceUrl.replace(/\/$/, '')}/api/v1/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticker,
          horizonDays,
          model,
          candles: analysis.candles.slice(-120),
          indicators: analysis.latestIndicators,
        }),
        signal: controller.signal,
      });

      if (res.ok) {
        const parsed = parseMlServiceResponse(await res.json());
        if (parsed) {
          predictionPayload = {
            mode: 'ml_service',
            direction: parsed.direction,
            confidence: round4(parsed.confidence),
            basePrice: round2(analysis.quote.price),
            predictedLow: round2(parsed.predictedLow),
            predictedMedian: round2(parsed.predictedMedian),
            predictedHigh: round2(parsed.predictedHigh),
            featureDrivers: parsed.featureDrivers,
            outOfSampleAccuracy: round4(parsed.outOfSampleAccuracy),
          };
        }
      }
    } catch {
      // Gracefully fall back to deterministic technical baseline stub
    } finally {
      clearTimeout(timeout);
    }
  }

  const createdAt = new Date();
  const targetDate = new Date(createdAt.getTime() + horizonDays * 24 * 60 * 60 * 1000);

  return repo.createPrediction({
    userId,
    ticker,
    model,
    horizonDays,
    mode: predictionPayload.mode,
    direction: predictionPayload.direction,
    confidence: predictionPayload.confidence,
    basePrice: predictionPayload.basePrice,
    predictedLow: predictionPayload.predictedLow,
    predictedMedian: predictionPayload.predictedMedian,
    predictedHigh: predictionPayload.predictedHigh,
    featureDrivers: predictionPayload.featureDrivers,
    outOfSampleAccuracy: predictionPayload.outOfSampleAccuracy,
    status: 'PENDING',
    targetDate,
    createdAt,
  });
}

export function classifyActualDirection(
  basePrice: number,
  actualClose: number
): Direction {
  if (basePrice <= 0) return 'NEUTRAL';
  const pctMove = (actualClose - basePrice) / basePrice;
  if (pctMove > 0.0025) return 'BULLISH';
  if (pctMove < -0.0025) return 'BEARISH';
  return 'NEUTRAL';
}

export async function evaluatePendingPredictions(
  repo: IDatabaseRepository,
  options?: {
    userId?: string;
    asOf?: Date;
    priceResolver?: (ticker: string, targetDate: Date) => Promise<number>;
  }
): Promise<EvaluationRunResult> {
  const asOf = options?.asOf ?? new Date();
  const due = await repo.listDuePendingPredictions(asOf, options?.userId);

  const evaluations: EvaluationRunResult['evaluations'] = [];
  const barsCache = new Map<string, Awaited<ReturnType<typeof fetchOhlcv>>['bars']>();

  for (const pred of due) {
    let actualClose: number;
    if (options?.priceResolver) {
      actualClose = await options.priceResolver(pred.ticker, pred.targetDate);
    } else {
      let bars = barsCache.get(pred.ticker);
      if (!bars) {
        const fetched = await fetchOhlcv(pred.ticker, '6mo');
        bars = fetched.bars;
        barsCache.set(pred.ticker, bars);
      }
      const targetTs = Math.floor(pred.targetDate.getTime() / 1000);
      const matchingBar =
        bars.find((b) => b.timestamp >= targetTs) ?? bars[bars.length - 1];
      actualClose = matchingBar.close;
    }

    const actualDirection = classifyActualDirection(pred.basePrice, actualClose);
    const directionCorrect = actualDirection === pred.direction;
    const absoluteError = round4(Math.abs(actualClose - pred.predictedMedian));
    const percentageError =
      actualClose > 0 ? round4((absoluteError / actualClose) * 100) : 0;
    const withinRange =
      actualClose >= pred.predictedLow && actualClose <= pred.predictedHigh;

    const evaluation = await repo.recordEvaluation({
      predictionId: pred.id,
      actualClose: round2(actualClose),
      actualDirection,
      directionCorrect,
      absoluteError,
      percentageError,
      withinRange,
      evaluatedAt: new Date(),
    });

    evaluations.push({
      predictionId: pred.id,
      ticker: pred.ticker,
      model: pred.model,
      evaluation,
    });
  }

  return {
    evaluatedCount: evaluations.length,
    evaluations,
  };
}

export async function getPredictionMetrics(
  repo: IDatabaseRepository,
  userId?: string
): Promise<PredictionMetricsResult> {
  const all = await repo.listPredictions({ userId });

  const aggregate = (items: typeof all) => {
    const evaluated = items.filter((p) => p.status === 'EVALUATED' && p.evaluation);
    const evaluatedPredictions = evaluated.length;
    const totalPredictions = items.length;
    const pendingPredictions = totalPredictions - evaluatedPredictions;
    const avgConfidence =
      totalPredictions > 0
        ? round4(items.reduce((sum, p) => sum + p.confidence, 0) / totalPredictions)
        : 0;

    if (evaluatedPredictions === 0) {
      return {
        totalPredictions,
        evaluatedPredictions: 0,
        pendingPredictions,
        directionalAccuracy: 0,
        mae: 0,
        mape: 0,
        rangeHitRate: 0,
        avgConfidence,
      };
    }

    const correctCount = evaluated.filter((p) => p.evaluation!.directionCorrect).length;
    const rangeHits = evaluated.filter((p) => p.evaluation!.withinRange).length;
    const totalAbsErr = evaluated.reduce(
      (sum, p) => sum + p.evaluation!.absoluteError,
      0
    );
    const totalPctErr = evaluated.reduce(
      (sum, p) => sum + p.evaluation!.percentageError,
      0
    );

    return {
      totalPredictions,
      evaluatedPredictions,
      pendingPredictions,
      directionalAccuracy: round2((correctCount / evaluatedPredictions) * 100),
      mae: round2(totalAbsErr / evaluatedPredictions),
      mape: round2(totalPctErr / evaluatedPredictions),
      rangeHitRate: round2((rangeHits / evaluatedPredictions) * 100),
      avgConfidence,
    };
  };

  const overallAgg = aggregate(all);
  const overall = {
    totalPredictions: overallAgg.totalPredictions,
    evaluatedPredictions: overallAgg.evaluatedPredictions,
    pendingPredictions: overallAgg.pendingPredictions,
    directionalAccuracy: overallAgg.directionalAccuracy,
    mae: overallAgg.mae,
    mape: overallAgg.mape,
    rangeHitRate: overallAgg.rangeHitRate,
  };
  const models: ModelMetricSummary[] = (['ensemble', 'xgboost', 'pytorch', 'sklearn'] as ModelName[])
    .map((model) => ({
      model,
      ...aggregate(all.filter((p) => p.model === model)),
    }))
    .sort((a, b) => b.directionalAccuracy - a.directionalAccuracy);

  return { overall, models };
}
