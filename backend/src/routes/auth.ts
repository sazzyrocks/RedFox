import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getRepository } from '../db';
import { DEMO_EMAIL, seedDatabase } from '../db/seed';
import {
  type AuthenticatedRequest,
  requireAuth,
  signAuthToken,
} from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';

const router = Router();

const registerSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(2, 'Name must be at least 2 characters').max(80),
});

const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

function sanitizeUser(user: {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt?: Date;
}) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isDemo: user.email === DEMO_EMAIL || user.role === 'demo',
    createdAt: user.createdAt?.toISOString(),
  };
}

router.post('/register', async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    const repo = getRepository();
    const existing = await repo.findUserByEmail(body.email);
    if (existing) {
      throw new HttpError(409, 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await repo.createUser({
      email: body.email,
      passwordHash,
      name: body.name,
      role: 'user',
    });

    await repo.createPortfolio(user.id, 'RedFox Portfolio', 'USD');

    const token = signAuthToken({
      sub: user.id,
      email: user.email,
      role: user.role,
    });

    res.status(201).json({
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const repo = getRepository();
    const user = await repo.findUserByEmail(body.email);
    if (!user) {
      throw new HttpError(401, 'Invalid email or password');
    }

    const valid = await bcrypt.compare(body.password, user.passwordHash);
    if (!valid) {
      throw new HttpError(401, 'Invalid email or password');
    }

    const token = signAuthToken({
      sub: user.id,
      email: user.email,
      role: user.role,
    });

    res.json({
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/demo', async (_req, res, next) => {
  try {
    const repo = getRepository();
    let demoUser = await repo.findUserByEmail(DEMO_EMAIL);
    if (!demoUser) {
      await seedDatabase(repo);
      demoUser = await repo.findUserByEmail(DEMO_EMAIL);
    }
    if (!demoUser) {
      throw new HttpError(500, 'Failed to initialize demo account');
    }

    const token = signAuthToken({
      sub: demoUser.id,
      email: demoUser.email,
      role: demoUser.role,
    });

    res.json({
      token,
      user: sanitizeUser(demoUser),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  res.json({
    user: sanitizeUser(user),
  });
});

export default router;
