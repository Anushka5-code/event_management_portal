import { Router, type Request, type Response, type NextFunction } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { BadRequest } from '../../common/errors';
import { TeamRegistrationService as S } from './teams.service';

const handle = (fn: (req: Request) => Promise<unknown>) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json((await fn(req)) ?? { ok: true });
    } catch (err) {
      next(err);
    }
  };

export const teamRegistrationRouter = Router();
teamRegistrationRouter.use(authenticate);

teamRegistrationRouter.get('/mine', handle((req) => S.mine(req.user!.id)));

teamRegistrationRouter.post('/events/:eventId', handle(async (req) => {
  const name = String(req.body.name ?? '').trim();
  const emails: unknown = req.body.emails;
  if (name.length < 2 || name.length > 50 || !Array.isArray(emails) || emails.length > 20) {
    throw new BadRequest('Give a team name (2 to 50 characters) and member emails');
  }
  return S.create(req.user!.id, req.params.eventId, name,
    Array.from(new Set(emails.map((e) => String(e).trim().toLowerCase()).filter(Boolean))));
}));

teamRegistrationRouter.post('/:teamId/respond', handle((req) =>
  S.respond(req.user!.id, req.params.teamId, req.body.accept === true)));

teamRegistrationRouter.delete('/:teamId', handle((req) =>
  S.cancel(req.user!.id, req.params.teamId)));