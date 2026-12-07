import net from 'node:net';
import Redis from 'ioredis';
import winston from 'winston';

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [new winston.transports.Console()],
});

const redisUrl = (process.env.REDIS_URL || '').trim();

let redis: Redis | null = null;
let redisReady = false;

function probeTcp(host: string, port: number, timeoutMs = 300): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
    socket.connect(port, host);
  });
}

async function initRedis() {
  if (!redisUrl) {
    logger.info('[Cache] REDIS_URL not set — using in-memory cache');
    return;
  }

  let host = '127.0.0.1';
  let port = 6379;
  try {
    const parsed = new URL(redisUrl);
    host = parsed.hostname || '127.0.0.1';
    port = Number(parsed.port || 6379);
  } catch {
    logger.info('[Cache] Invalid REDIS_URL — using in-memory cache');
    return;
  }

  const reachable = await probeTcp(host, port, 300);
  if (!reachable) {
    logger.info('[Cache] Redis daemon not listening — using in-memory cache');
    return;
  }

  try {
    const client = new Redis(redisUrl, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      retryStrategy: (times) => (times > 2 ? null : Math.min(times * 200, 1000)),
    });
    client.on('error', () => {
      redisReady = false;
    });
    client.on('ready', () => {
      redisReady = true;
      logger.info('Connected to Redis');
    });
    await client.connect();
    redis = client;
  } catch {
    redisReady = false;
    redis = null;
    logger.info('[Cache] Redis unavailable — using in-memory cache');
  }
}

void initRedis();

export const getRedis = () => (redis && redisReady ? redis : null);
export const redisClient = redis;

// In-memory fallback cache for when Redis is unavailable
const memoryCache = new Map<string, { value: string; expiresAt: number }>();

export const cacheGet = async (key: string): Promise<string | null> => {
  if (redis && redisReady) {
    try {
      return await redis.get(key);
    } catch {
      // fall through to memoryCache
    }
  }
  const cached = memoryCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  memoryCache.delete(key);
  return null;
};

export const cacheSet = async (
  key: string,
  value: unknown,
  ttlSeconds = 300
): Promise<void> => {
  const serialized = JSON.stringify(value);
  if (redis && redisReady) {
    try {
      await redis.setex(key, ttlSeconds, serialized);
      return;
    } catch {
      // fall through to memoryCache
    }
  }
  memoryCache.set(key, {
    value: serialized,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
};

export const cacheDel = async (key: string): Promise<void> => {
  if (redis && redisReady) {
    try {
      await redis.del(key);
      return;
    } catch {
      // fall through to memoryCache
    }
  }
  memoryCache.delete(key);
};
