import { Router } from 'express';
import { config } from '../config';
import { getRepository } from '../db';
import { cache } from '../services/cache';

const router = Router();

router.get('/', (_req, res) => {
  const repo = getRepository();
  res.json({
    status: 'ok',
    service: 'redfox-backend',
    db: repo.kind,
    redis: cache.isRedisConnected() ? 'connected' : 'memory_fallback',
    mlService: config.mlServiceUrl ? 'configured' : 'technical_baseline_stub',
    timestamp: new Date().toISOString(),
  });
});

export default router;
