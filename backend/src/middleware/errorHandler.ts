import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { OversellError } from '../services/portfolioMath';

export class HttpError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: err.issues[0]?.message ?? 'Validation error',
      details: err.issues,
    });
    return;
  }

  if (err instanceof OversellError) {
    res.status(400).json({
      error: err.message,
      ticker: err.ticker,
      requestedQuantity: err.requestedQuantity,
      availableQuantity: err.availableQuantity,
    });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  const message =
    err instanceof Error ? err.message : 'Internal server error';
  console.error('[api] Unhandled error:', err);
  res.status(500).json({ error: message });
}
