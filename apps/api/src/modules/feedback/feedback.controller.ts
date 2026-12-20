import { Request, Response, NextFunction } from 'express';
import { FeedbackService } from './feedback.service';

function handle(fn: (req: Request, res: Response) => Promise<void>) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };
}

export const FeedbackController = {
  submit: handle(async (req, res) => {
    res.status(201).json(await FeedbackService.submit(req.user!.id, req.params.id, req.body));
  }),
  list: handle(async (req, res) => {
    res.json(await FeedbackService.list(req.user!.id, req.params.id));
  }),
};