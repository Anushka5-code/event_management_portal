import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { RegistrationsController as C } from './registrations.controller';

// Mounted at /events
export const registrationsRouter = Router();
registrationsRouter.use(authenticate);
registrationsRouter.post('/:id/register', C.register);
registrationsRouter.delete('/:id/register', C.cancel);
registrationsRouter.get('/:id/registrations', C.list);
registrationsRouter.get('/:id/registrations/export', C.exportCsv);
// Mounted at /me/registrations
export const myRegistrationsRouter = Router();
myRegistrationsRouter.use(authenticate);
myRegistrationsRouter.get('/', C.mine);