import { Request, Response, NextFunction } from 'express';
import { NotificationService } from './notifications.service';

function handle(fn: (req: Request, res: Response) => Promise<void>) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };
}

export const NotificationController = {
  list: handle(async (req, res) => {
    res.json(await NotificationService.list(req.user!.id));
  }),
  markRead: handle(async (req, res) => {
    await NotificationService.markRead(req.user!.id, req.params.id);
    res.status(204).end();
  }),
  markAllRead: handle(async (req, res) => {
    await NotificationService.markAllRead(req.user!.id);
    res.status(204).end();
  }),
};