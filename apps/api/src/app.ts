import express, { Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import logger from './common/logger.js';
import { NotFound } from './common/errors.js';
import { errorHandler } from './common/middleware/errorHandler.js';
import { authRateLimiter } from './common/middleware/rateLimit.js';

const app = express();

// 1. Security headers
app.use(helmet());

// 2. CORS — allow only the configured FRONTEND_URL with credentials
app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
  }),
);

// 3. Cookie parser (refresh/logout read the `rt` cookie)
app.use(cookieParser());

// 4. JSON body parsing
app.use(express.json());

// 5. Structured HTTP request logging with redaction
app.use(pinoHttp({ logger }));

// 6. Routes
//    Auth routes carry their own rate limiter applied at the router level.
//    Placeholder imports are commented out until each module is implemented.
//    Uncomment and wire in modules as they are added.

// import { authRouter } from './modules/auth/auth.routes.js';
// import { meRouter } from './modules/users/me.routes.js';
// import { adminRouter } from './modules/admin/admin.routes.js';

// app.use('/auth', authRateLimiter, authRouter);
// app.use('/me', meRouter);
// app.use('/admin', adminRouter);

// Export the rate limiter so route files can apply it when they are wired in.
export { authRateLimiter };

// 7. 404 handler — catches any request that reached no route
app.use((_req: Request, _res: Response, next) => {
  next(new NotFound('Route not found'));
});

// 8. Global error handler (must be last)
app.use(errorHandler);

export default app;
