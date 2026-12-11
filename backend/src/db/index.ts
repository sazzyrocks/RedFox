import { Pool } from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { config } from '../config';
import * as schema from './schema';
import {
  type IDatabaseRepository,
  MemoryRepository,
  PgRepository,
} from './repository';

let pool: Pool | null = null;
let pgDb: NodePgDatabase<typeof schema> | null = null;
let activeRepo: IDatabaseRepository | null = null;
const memoryRepo = new MemoryRepository();

export function createPool(connectionString = config.databaseUrl): Pool {
  return new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 3000,
  });
}

export async function initDatabase(options?: {
  forceMemory?: boolean;
}): Promise<IDatabaseRepository> {
  if (options?.forceMemory || config.useMemoryDb) {
    activeRepo = memoryRepo;
    return activeRepo;
  }

  try {
    if (!pool) {
      pool = createPool();
      pool.on('error', (err) => {
        console.error('[db] Unexpected Postgres pool error:', err.message);
      });
    }
    await pool.query('SELECT 1');
    pgDb = drizzle(pool, { schema });
    activeRepo = new PgRepository(pgDb);
    return activeRepo;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (config.allowDbFallback) {
      console.warn(
        `[db] PostgreSQL unreachable (${message}); falling back to in-memory repository.`
      );
      if (pool) {
        await pool.end().catch(() => {});
        pool = null;
      }
      pgDb = null;
      activeRepo = memoryRepo;
      return activeRepo;
    }
    throw err;
  }
}

export function getRepository(): IDatabaseRepository {
  if (!activeRepo) {
    activeRepo = memoryRepo;
  }
  return activeRepo;
}

export function getMemoryRepository(): MemoryRepository {
  return memoryRepo;
}

export function getPgPool(): Pool | null {
  return pool;
}

export function getPgDrizzle(): NodePgDatabase<typeof schema> | null {
  return pgDb;
}

export async function closeDatabase(): Promise<void> {
  if (pool) {
    await pool.end().catch(() => {});
    pool = null;
  }
  pgDb = null;
  activeRepo = null;
}
