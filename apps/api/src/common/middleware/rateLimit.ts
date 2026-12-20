import rateLimit from 'express-rate-limit';

/**
 * Rate limiter for authentication routes (/auth/*).
 * 20 requests per minute per IP.
 * Switched off only when NODE_ENV is "test", because the integration tests
 * send many requests in a few seconds. It stays ON in development and production.
 */
export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: 'Too many requests, please try again later.', code: 'RATE_LIMITED' },
});