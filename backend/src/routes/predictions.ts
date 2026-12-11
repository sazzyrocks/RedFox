import { Router } from 'express';
import { z } from 'zod';
import { getRepository } from '../db';
import type {
  ModelName,
  PredictionStatus,
  PredictionWithEvaluation,
} from '../db/repository';
import { type AuthenticatedRequest, requireAuth } from '../middleware/auth';
import {
  evaluatePendingPredictions,
  generatePrediction,
  getPredictionMetrics,
} from '../services/predictionTracker';

const router = Router();
router.use(requireAuth);

const generateSchema = z.object({
  ticker: z
    .string()
    .trim()
    .min(1, 'Ticker is required')
    .max(12)
    .transform((s) => s.toUpperCase()),
  horizonDays: z.coerce
    .number()
    .int()
    .refine((n) => n === 1 || n === 5 || n === 20, 'horizonDays must be 1, 5, or 20'),
  model: z.enum(['ensemble', 'xgboost', 'sklearn', 'pytorch']).default('ensemble'),
});

function serializePrediction(p: PredictionWithEvaluation | Awaited<ReturnType<typeof generatePrediction>>) {
  const evaluation =
    'evaluation' in p && p.evaluation
      ? {
          id: p.evaluation.id,
          predictionId: p.evaluation.predictionId,
          actualClose: p.evaluation.actualClose,
          actualDirection: p.evaluation.actualDirection,
          directionCorrect: p.evaluation.directionCorrect,
          absoluteError: p.evaluation.absoluteError,
          percentageError: p.evaluation.percentageError,
          withinRange: p.evaluation.withinRange,
          evaluatedAt: p.evaluation.evaluatedAt.toISOString(),
        }
      : null;

  return {
    id: p.id,
    userId: p.userId,
    ticker: p.ticker,
    model: p.model,
    horizonDays: p.horizonDays,
    mode: p.mode,
    direction: p.direction,
    confidence: p.confidence,
    basePrice: p.basePrice,
    predictedLow: p.predictedLow,
    predictedMedian: p.predictedMedian,
    predictedHigh: p.predictedHigh,
    featureDrivers: p.featureDrivers,
    outOfSampleAccuracy: p.outOfSampleAccuracy,
    status: p.status,
    targetDate: p.targetDate.toISOString(),
    createdAt: p.createdAt.toISOString(),
    evaluation,
  };
}

router.post('/generate', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = generateSchema.parse(req.body);
    const repo = getRepository();
    const prediction = await generatePrediction(repo, req.user!.id, {
      ticker: body.ticker,
      horizonDays: body.horizonDays,
      model: body.model,
    });
    res.status(201).json({
      prediction: serializePrediction(prediction),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const repo = getRepository();
    const ticker =
      typeof req.query.ticker === 'string' && req.query.ticker.trim()
        ? req.query.ticker.trim().toUpperCase()
        : undefined;
    const model =
      typeof req.query.model === 'string' &&
      ['ensemble', 'xgboost', 'sklearn', 'pytorch'].includes(req.query.model)
        ? (req.query.model as ModelName)
        : undefined;
    const status =
      typeof req.query.status === 'string' &&
      ['PENDING', 'EVALUATED'].includes(req.query.status.toUpperCase())
        ? (req.query.status.toUpperCase() as PredictionStatus)
        : undefined;

    const list = await repo.listPredictions({
      userId: req.user!.id,
      ticker,
      model,
      status,
    });

    res.json({
      predictions: list.map(serializePrediction),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/metrics', async (req: AuthenticatedRequest, res, next) => {
  try {
    const repo = getRepository();
    const metrics = await getPredictionMetrics(repo, req.user!.id);
    res.json(metrics);
  } catch (err) {
    next(err);
  }
});

router.post('/evaluate', async (req: AuthenticatedRequest, res, next) => {
  try {
    const repo = getRepository();
    const result = await evaluatePendingPredictions(repo, {
      userId: req.user!.id,
    });
    const predictions = await repo.listPredictions({ userId: req.user!.id });
    res.json({
      evaluatedCount: result.evaluatedCount,
      evaluations: result.evaluations,
      predictions: predictions.map(serializePrediction),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
