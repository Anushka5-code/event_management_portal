import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { validate } from '../../common/middleware/validate';
import { UpdateProfileSchema } from '@college-portal/shared';
import { MeController } from './me.controller';

export const meRouter = Router();

meRouter.get('/', authenticate, MeController.getMe);
meRouter.patch('/', authenticate, validate(UpdateProfileSchema), MeController.updateMe);
