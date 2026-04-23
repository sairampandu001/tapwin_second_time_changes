const Redis = require('ioredis');
const logger = require('./logger');

let redisClient = null;
let redisSubscriber = null;

const createRedisClient = () => {
  const client = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT || '6379'),
    password: process.env.REDIS_PASSWORD || undefined,
    db: parseInt(process.env.REDIS_DB || '0'),
    retryStrategy: (times) => {
      if (times > 10) {
        logger.error('Redis connection failed after 10 retries, giving up');
        return null;
      }
      return Math.min(times * 200, 3000);
    },
    lazyConnect: true,
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    connectTimeout: 10000,
  });

  client.on('connect', () => logger.info('Redis connected'));
  client.on('error', (err) => logger.error('Redis error:', err.message));
  client.on('reconnecting', () => logger.warn('Redis reconnecting...'));

  return client;
};

const getRedis = () => {
  if (!redisClient) {
    redisClient = createRedisClient();
  }
  return redisClient;
};

const getSubscriber = () => {
  if (!redisSubscriber) {
    redisSubscriber = createRedisClient();
  }
  return redisSubscriber;
};

// ── Cache helpers ────────────────────────────────────────────────────
const cache = {
  async get(key) {
    try {
      const val = await getRedis().get(key);
      return val ? JSON.parse(val) : null;
    } catch (e) {
      logger.warn(`Cache GET failed for ${key}:`, e.message);
      return null;
    }
  },

  async set(key, value, ttlSeconds = 60) {
    try {
      await getRedis().setex(key, ttlSeconds, JSON.stringify(value));
    } catch (e) {
      logger.warn(`Cache SET failed for ${key}:`, e.message);
    }
  },

  async del(key) {
    try {
      await getRedis().del(key);
    } catch (e) {
      logger.warn(`Cache DEL failed for ${key}:`, e.message);
    }
  },

  async delPattern(pattern) {
    try {
      const keys = await getRedis().keys(pattern);
      if (keys.length > 0) {
        await getRedis().del(...keys);
      }
    } catch (e) {
      logger.warn(`Cache DEL pattern failed for ${pattern}:`, e.message);
    }
  },

  // Leaderboard helpers using Redis sorted sets
  async setLeaderboardScore(gameId, userId, score, timeTaken) {
    // Composite score: (score * 1e9) - timeTaken (higher score, less time = higher rank)
    const composite = score * 1_000_000_000 - timeTaken;
    await getRedis().zadd(`leaderboard:${gameId}`, composite, userId);
    await getRedis().expire(`leaderboard:${gameId}`, 86400); // 24h TTL
  },

  async getLeaderboard(gameId, limit = 100) {
    try {
      // ZREVRANGE returns highest composite score first
      const members = await getRedis().zrevrange(`leaderboard:${gameId}`, 0, limit - 1, 'WITHSCORES');
      const result = [];
      for (let i = 0; i < members.length; i += 2) {
        result.push({
          userId: members[i],
          compositeScore: parseFloat(members[i + 1]),
          rank: Math.floor(i / 2) + 1,
        });
      }
      return result;
    } catch {
      return [];
    }
  },

  // Rate limit with Redis (more precise than express-rate-limit)
  async checkRateLimit(key, limit, windowSeconds) {
    try {
      const redis = getRedis();
      const current = await redis.incr(key);
      if (current === 1) {
        await redis.expire(key, windowSeconds);
      }
      return { allowed: current <= limit, current, limit };
    } catch {
      return { allowed: true, current: 0, limit }; // fail open
    }
  },

  // Session / refresh token storage
  async storeRefreshToken(userId, token, ttlSeconds = 60 * 60 * 24 * 7) {
    await getRedis().setex(`refresh:${token}`, ttlSeconds, userId);
  },

  async verifyRefreshToken(token) {
    const userId = await getRedis().get(`refresh:${token}`);
    return userId;
  },

  async revokeRefreshToken(token) {
    await getRedis().del(`refresh:${token}`);
  },

  async revokeAllUserTokens(userId) {
    // Store revocation timestamp; tokens issued before this are invalid
    await getRedis().setex(`revoke:${userId}`, 60 * 60 * 24 * 30, Date.now().toString());
  },

  async isTokenRevoked(userId, issuedAt) {
    try {
      const revokedAt = await getRedis().get(`revoke:${userId}`);
      if (!revokedAt) return false;
      return issuedAt * 1000 < parseInt(revokedAt);
    } catch {
      return false;
    }
  },

  // Idempotency keys for payments
  async setIdempotencyKey(key, value, ttlSeconds = 86400) {
    const existing = await getRedis().get(`idempotent:${key}`);
    if (existing) return { exists: true, value: JSON.parse(existing) };
    await getRedis().setex(`idempotent:${key}`, ttlSeconds, JSON.stringify(value));
    return { exists: false };
  },
};

module.exports = { getRedis, getSubscriber, cache };
