import { createApp } from './app';
import { config } from './config';
import { closeDatabase, getPgPool, initDatabase } from './db';
import { runMigrations } from './db/migrate';
import { seedDatabase } from './db/seed';
import { cache } from './services/cache';

async function bootstrap() {
  const repo = await initDatabase();
  if (repo.kind === 'postgres') {
    const pool = getPgPool();
    await runMigrations(pool ?? undefined);
  }
  await seedDatabase(repo);
  await cache.connect();

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(
      `[redfox-backend] Listening on http://localhost:${config.port} (db=${repo.kind}, redis=${
        cache.isRedisConnected() ? 'connected' : 'memory_fallback'
      })`
    );
  });

  const shutdown = async () => {
    server.close(async () => {
      await cache.close();
      await closeDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[redfox-backend] Fatal startup error:', err);
  process.exit(1);
});
