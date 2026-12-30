import { Router } from 'express';
import {
  CreateEventSchema,
  UpdateEventSchema,
  ApproveEventSchema,
  RejectEventSchema,
  AssignApproverSchema,
  AddTeamMemberSchema,
  ChangeTeamRoleSchema,
} from '@college-portal/shared';
import { authenticate } from '../../common/middleware/authenticate';
import { validate } from '../../common/middleware/validate';
import { EventsController as C } from './events.controller';

export const eventsRouter = Router();
eventsRouter.use(authenticate);

eventsRouter.get('/', C.list);
eventsRouter.get('/organizing', C.organizing); // must stay above '/:id'
eventsRouter.post('/', validate(CreateEventSchema), C.create);
eventsRouter.get('/:id', C.get);
eventsRouter.patch('/:id', validate(UpdateEventSchema), C.update);
eventsRouter.post('/:id/submit', C.submit);
eventsRouter.post('/:id/cancel', C.cancel);
eventsRouter.post('/:id/complete', C.complete);
eventsRouter.post('/:id/approve', validate(ApproveEventSchema), C.approve);
eventsRouter.post('/:id/reject', validate(RejectEventSchema), C.reject);
eventsRouter.post('/:id/approver', validate(AssignApproverSchema), C.assignApprover);
eventsRouter.get('/:id/team', C.teamList);
eventsRouter.post('/:id/team', validate(AddTeamMemberSchema), C.teamAdd);
eventsRouter.delete('/:id/team/:userId', C.teamRemove);
eventsRouter.patch('/:id/team/:userId', validate(ChangeTeamRoleSchema), C.teamChangeRole);

export const approvalsRouter = Router();
approvalsRouter.use(authenticate);
approvalsRouter.get('/pending', C.pending);
approvalsRouter.get('/mine', C.approved);