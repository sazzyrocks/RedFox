import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { getMemoryRepository, initDatabase } from '../src/db';
import { DEMO_EMAIL, DEMO_PASSWORD, seedDatabase } from '../src/db/seed';
import { cache } from '../src/services/cache';

describe('RedFox REST API integration tests', () => {
  const app = createApp();

  beforeAll(async () => {
    await initDatabase({ forceMemory: true });
  });

  beforeEach(async () => {
    cache.clearMemory();
    const mem = getMemoryRepository();
    mem.reset();
    await seedDatabase(mem);
  });

  it('GET /api/health returns service status without live Postgres/Redis', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.db).toBe('memory');
    expect(res.body.mlService).toBe('technical_baseline_stub');
  });

  it('handles auth demo, login, register, and /me', async () => {
    const unauth = await request(app).get('/api/auth/me');
    expect(unauth.status).toBe(401);

    const demoRes = await request(app).post('/api/auth/demo');
    expect(demoRes.status).toBe(200);
    expect(demoRes.body.token).toBeTruthy();
    expect(demoRes.body.user.email).toBe(DEMO_EMAIL);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${demoRes.body.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe(DEMO_EMAIL);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.token).toBeTruthy();

    const badLogin = await request(app).post('/api/auth/login').send({
      email: DEMO_EMAIL,
      password: 'wrong-password',
    });
    expect(badLogin.status).toBe(401);

    const regRes = await request(app).post('/api/auth/register').send({
      email: 'newuser@redfox.ai',
      password: 'StrongPassword!123',
      name: 'New Trader',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.user.email).toBe('newuser@redfox.ai');

    const dupRes = await request(app).post('/api/auth/register').send({
      email: 'newuser@redfox.ai',
      password: 'StrongPassword!123',
      name: 'New Trader',
    });
    expect(dupRes.status).toBe(409);
  });

  it('serves market search, overview, quote, and analysis', async () => {
    const searchRes = await request(app).get('/api/market/search?q=nv');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.results.some((r: { ticker: string }) => r.ticker === 'NVDA')).toBe(true);

    const overviewRes = await request(app).get('/api/market/overview');
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.quotes).toHaveLength(6);

    const quoteRes = await request(app).get('/api/market/quote/AAPL');
    expect(quoteRes.status).toBe(200);
    expect(quoteRes.body.ticker).toBe('AAPL');
    expect(quoteRes.body.price).toBeGreaterThan(0);

    const analysisRes = await request(app).get('/api/market/analysis/NVDA?period=6mo');
    expect(analysisRes.status).toBe(200);
    expect(analysisRes.body.ticker).toBe('NVDA');
    expect(analysisRes.body.candles).toHaveLength(126);
    expect(analysisRes.body.trend.regime).toBeTruthy();
  });

  it('serves portfolio summary, transactions CRUD with oversell guard, and risk analytics', async () => {
    const demoRes = await request(app).post('/api/auth/demo');
    const authHeader = `Bearer ${demoRes.body.token}`;

    const summaryRes = await request(app)
      .get('/api/portfolio/summary')
      .set('Authorization', authHeader);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.holdingsCount).toBe(6);
    expect(summaryRes.body.totalValue).toBeGreaterThan(0);
    expect(summaryRes.body.realizedPnl).not.toBe(0);

    const oversellRes = await request(app)
      .post('/api/portfolio/transactions')
      .set('Authorization', authHeader)
      .send({
        ticker: 'AAPL',
        side: 'SELL',
        quantity: 99999,
        price: 220,
      });
    expect(oversellRes.status).toBe(400);
    expect(oversellRes.body.error).toMatch(/Cannot sell/i);

    const buyRes = await request(app)
      .post('/api/portfolio/transactions')
      .set('Authorization', authHeader)
      .send({
        ticker: 'TSLA',
        side: 'BUY',
        quantity: 4,
        price: 250,
        fees: 1,
        notes: 'Test trade',
      });
    expect(buyRes.status).toBe(201);
    const createdId = buyRes.body.transaction.id;

    const delRes = await request(app)
      .delete(`/api/portfolio/transactions/${createdId}`)
      .set('Authorization', authHeader);
    expect(delRes.status).toBe(200);
    expect(delRes.body.deleted).toBe(true);

    const riskRes = await request(app)
      .get('/api/portfolio/risk')
      .set('Authorization', authHeader);
    expect(riskRes.status).toBe(200);
    expect(riskRes.body.correlationMatrix.tickers).toHaveLength(6);
    expect(riskRes.body.diversificationScore).toBeGreaterThan(0);
  });

  it('supports prediction generation, listing, evaluation, metrics, and watchlist CRUD', async () => {
    const demoRes = await request(app).post('/api/auth/demo');
    const authHeader = `Bearer ${demoRes.body.token}`;

    const genRes = await request(app)
      .post('/api/predictions/generate')
      .set('Authorization', authHeader)
      .send({
        ticker: 'AAPL',
        horizonDays: 5,
        model: 'ensemble',
      });
    expect(genRes.status).toBe(201);
    expect(genRes.body.prediction.mode).toBe('technical_baseline_stub');

    const evalRes = await request(app)
      .post('/api/predictions/evaluate')
      .set('Authorization', authHeader);
    expect(evalRes.status).toBe(200);
    expect(evalRes.body.evaluatedCount).toBeGreaterThanOrEqual(2);

    const metricsRes = await request(app)
      .get('/api/predictions/metrics')
      .set('Authorization', authHeader);
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.body.models).toHaveLength(4);
    expect(metricsRes.body.overall.evaluatedPredictions).toBeGreaterThanOrEqual(10);

    const wlRes = await request(app)
      .get('/api/watchlist')
      .set('Authorization', authHeader);
    expect(wlRes.status).toBe(200);
    expect(wlRes.body.items.length).toBeGreaterThanOrEqual(5);

    const addWl = await request(app)
      .post('/api/watchlist')
      .set('Authorization', authHeader)
      .send({ ticker: 'AMD' });
    expect(addWl.status).toBe(201);
    expect(addWl.body.item.ticker).toBe('AMD');

    const delWl = await request(app)
      .delete('/api/watchlist/AMD')
      .set('Authorization', authHeader);
    expect(delWl.status).toBe(200);
    expect(delWl.body.removed).toBe(true);
  });
});
