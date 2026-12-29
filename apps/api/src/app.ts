import express, { Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { env } from './config/env';
import logger from './common/logger';
import { NotFound } from './common/errors';
import { errorHandler } from './common/middleware/errorHandler';
import { authRateLimiter } from './common/middleware/rateLimit';
import { authRouter } from './modules/auth/auth.routes';
import { meRouter } from './modules/users/me.routes';
import { adminRouter } from './modules/admin/admin.routes';
import { adminReadRouter } from './modules/admin/admin.read';
import { eventsRouter, approvalsRouter } from './modules/events/events.routes';
import { registrationsRouter, myRegistrationsRouter } from './modules/registrations/registrations.routes';
import { attendanceRouter } from './modules/attendance/attendance.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import {
  eventCertificatesRouter,
  certificatesRouter,
  myCertificatesRouter,
  verifyRouter,
} from './modules/certificates/certificates.routes';
import { eventFeedbackRouter } from './modules/feedback/feedback.routes';
import { teamRegistrationRouter } from './modules/teams/teams.routes';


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
app.use(express.json({ limit: '1mb' }));

// 5. Structured HTTP request logging with redaction
app.use(pinoHttp({ logger }));

// 6. Routes
//    Auth routes carry their own rate limiter applied at the router level.

app.use('/auth', authRateLimiter, authRouter);
app.use('/me/registrations', myRegistrationsRouter);
app.use('/me/certificates', myCertificatesRouter);
app.use('/me/notifications', notificationsRouter);
app.use('/team-registrations', teamRegistrationRouter);
app.use('/me', meRouter);
app.use('/admin', adminRouter);
app.use('/admin', adminReadRouter);
app.use('/events', eventsRouter);
app.use('/events', registrationsRouter);
app.use('/events', attendanceRouter);
app.use('/events', eventCertificatesRouter);
app.use('/events', eventFeedbackRouter);
app.use('/certificates', certificatesRouter);
app.use('/verify', verifyRouter);
app.use('/approvals', approvalsRouter);

// Export the rate limiter so route files can apply it when they are wired in.
export { authRateLimiter };

// 7. 404 handler — catches any request that reached no route
app.use((_req: Request, _res: Response, next) => {
  next(new NotFound('Route not found'));
});

// 8. Global error handler (must be last)
app.use(errorHandler);

export default app;
