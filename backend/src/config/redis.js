const Redis = require('ioredis');
const logger = require('./logger');

let redisClient = null;

async function connectRedis() {
  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

  redisClient = new Redis(redisUrl, {
    maxRetriesPerRequest: 3,
    retryStrategy(times) {
      if (times > 3) {
        logger.error('Redis connection failed after 3 retries');
        return null;
      }
      return Math.min(times * 200, 1000);
    },
    reconnectOnError(err) {
      logger.warn('Redis reconnecting on error:', err.message);
      return true;
    },
  });

  redisClient.on('connect', () => logger.info('Redis connected'));
  redisClient.on('error', (err) => logger.error('Redis error:', err.message));
  redisClient.on('close', () => logger.warn('Redis connection closed'));

  // Test connection
  await redisClient.ping();
  logger.info('Redis ping successful');

  return redisClient;
}

function getRedisClient() {
  if (!redisClient) throw new Error('Redis not initialized');
  return redisClient;
}

module.exports = { connectRedis, getRedisClient };
