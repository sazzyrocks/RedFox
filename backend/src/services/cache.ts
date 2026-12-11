import Redis from 'ioredis';
import { config } from '../config';

interface MemoryCacheEntry {
  value: string;
  expiresAt: number;
}

class CacheService {
  private redis: Redis | null = null;
  private redisReady = false;
  private readonly memoryStore = new Map<string, MemoryCacheEntry>();

  constructor() {
    if (config.nodeEnv !== 'test' && config.redisUrl) {
      try {
        this.redis = new Redis(config.redisUrl, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
          connectTimeout: 1500,
          retryStrategy: () => null,
        });

        this.redis.on('ready', () => {
          this.redisReady = true;
        });
        this.redis.on('error', () => {
          this.redisReady = false;
        });
        this.redis.on('close', () => {
          this.redisReady = false;
        });
      } catch {
        this.redis = null;
        this.redisReady = false;
      }
    }
  }

  async connect(): Promise<void> {
    if (!this.redis) return;
    try {
      await this.redis.connect();
      await this.redis.ping();
      this.redisReady = true;
    } catch {
      this.redisReady = false;
    }
  }

  isRedisConnected(): boolean {
    return this.redisReady;
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (this.redis && this.redisReady) {
      try {
        const raw = await this.redis.get(key);
        if (raw) {
          return JSON.parse(raw) as T;
        }
      } catch {
        this.redisReady = false;
      }
    }

    const entry = this.memoryStore.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.memoryStore.delete(key);
      return null;
    }
    return JSON.parse(entry.value) as T;
  }

  async setJson<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const serialized = JSON.stringify(value);
    this.memoryStore.set(key, {
      value: serialized,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });

    if (this.redis && this.redisReady) {
      try {
        await this.redis.set(key, serialized, 'EX', ttlSeconds);
      } catch {
        this.redisReady = false;
      }
    }
  }

  async del(key: string): Promise<void> {
    this.memoryStore.delete(key);
    if (this.redis && this.redisReady) {
      try {
        await this.redis.del(key);
      } catch {
        this.redisReady = false;
      }
    }
  }

  clearMemory(): void {
    this.memoryStore.clear();
  }

  async close(): Promise<void> {
    if (this.redis) {
      await this.redis.quit().catch(() => {
        this.redis?.disconnect();
      });
      this.redis = null;
      this.redisReady = false;
    }
  }
}

export const cache = new CacheService();
