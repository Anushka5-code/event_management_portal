import { Router } from 'express';
import { FeedbackSchema } from '@college-portal/shared';
import { authenticate } from '../../common/middleware/authenticate';
import { validate } from '../../common/middleware/validate';
import { FeedbackController as C } from './feedback.controller';

// Mounted at /events
export const eventFeedbackRouter = Router();
eventFeedbackRouter.use(authenticate);
eventFeedbackRouter.post('/:id/feedback', validate(FeedbackSchema), C.submit);
eventFeedbackRouter.get('/:id/feedback', C.list);