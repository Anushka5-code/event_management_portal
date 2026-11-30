import rateLimit from 'express-rate-limit';

/**
 * Rate limiter for authentication routes (/auth/*).
 * Defaults: 20 requests per minute per IP.
 * Override via AUTH_RATE_LIMIT_MAX and AUTH_RATE_LIMIT_WINDOW_MS env vars if needed.
 */
export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.', code: 'RATE_LIMITED' },
});
