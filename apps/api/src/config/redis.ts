import Redis from "ioredis";
import { env } from "./env.js";

class InMemoryCacheFallback {
  private store = new Map<string, { value: string; expiresAt: number | null }>();

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, _exMode?: string, ttlSeconds?: number): Promise<"OK"> {
    this.store.set(key, {
      value,
      expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null,
    });
    return "OK";
  }

  async del(key: string): Promise<number> {
    return this.store.delete(key) ? 1 : 0;
  }

  async ping(): Promise<string> {
    return "PONG-MEM";
  }
}

const memoryFallback = new InMemoryCacheFallback();
let redisClient: Redis | null = null;
let redisHealthy = false;

export function initRedis(): void {
  if (env.NODE_ENV === "test") {
    return;
  }
  try {
    redisClient = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
    });
    redisClient.on("ready", () => {
      redisHealthy = true;
    });
    redisClient.on("error", () => {
      redisHealthy = false;
    });
    void redisClient.connect().catch(() => {
      redisHealthy = false;
    });
  } catch {
    redisHealthy = false;
  }
}

export const cache = {
  async get(key: string): Promise<string | null> {
    if (redisClient && redisHealthy) {
      try {
        return await redisClient.get(key);
      } catch {
        return memoryFallback.get(key);
      }
    }
    return memoryFallback.get(key);
  },
  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (redisClient && redisHealthy) {
      try {
        if (ttlSeconds) {
          await redisClient.set(key, value, "EX", ttlSeconds);
        } else {
          await redisClient.set(key, value);
        }
        return;
      } catch {
        // Fallback below
      }
    }
    await memoryFallback.set(key, value, "EX", ttlSeconds);
  },
  async del(key: string): Promise<void> {
    if (redisClient && redisHealthy) {
      try {
        await redisClient.del(key);
        return;
      } catch {
        // Fallback below
      }
    }
    await memoryFallback.del(key);
  },
  async health(): Promise<string> {
    if (redisClient && redisHealthy) {
      try {
        return await redisClient.ping();
      } catch {
        return "FALLBACK";
      }
    }
    return memoryFallback.ping();
  },
};
