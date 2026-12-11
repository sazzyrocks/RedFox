import dotenv from 'dotenv';

dotenv.config();

export const config = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  databaseUrl:
    process.env.DATABASE_URL ?? 'postgresql://redfox:redfox@localhost:5432/redfox',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  jwtSecret: process.env.JWT_SECRET ?? 'redfox-dev-jwt-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  mlServiceUrl: process.env.ML_SERVICE_URL?.trim() || '',
  marketDataProvider: process.env.MARKET_DATA_PROVIDER ?? 'yfinance',
  useMemoryDb:
    process.env.USE_MEMORY_DB === 'true' || process.env.NODE_ENV === 'test',
  allowDbFallback:
    process.env.ALLOW_DB_FALLBACK !== 'false',
};
