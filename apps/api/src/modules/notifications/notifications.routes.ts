import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { NotificationController as C } from './notifications.controller';

// Mounted at /me/notifications
export const notificationsRouter = Router();
notificationsRouter.use(authenticate);
notificationsRouter.get('/', C.list);
notificationsRouter.post('/read-all', C.markAllRead);
notificationsRouter.post('/:id/read', C.markRead);