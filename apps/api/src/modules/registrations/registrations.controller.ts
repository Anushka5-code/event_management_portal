import { Request, Response, NextFunction } from 'express';
import { RegistrationsService } from './registrations.service';

function handle(fn: (req: Request, res: Response) => Promise<void>) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await fn(req, res);
    } catch (err) {
      next(err);
    }
  };
}

const uid = (req: Request) => req.user!.id;

export const RegistrationsController = {
  register: handle(async (req, res) => {
    res.status(201).json(await RegistrationsService.register(uid(req), req.params.id));
  }),
  cancel: handle(async (req, res) => {
    res.json(await RegistrationsService.cancel(uid(req), req.params.id));
  }),
    exportCsv: handle(async (req, res) => {
    const csv = await RegistrationsService.exportCsv(uid(req), req.params.id);
    res.type('text/csv').attachment('registrations.csv').send('\uFEFF' + csv);
  }),
  list: handle(async (req, res) => {
    res.json(await RegistrationsService.list(uid(req), req.params.id));
  }),
  mine: handle(async (req, res) => {
    res.json(await RegistrationsService.mine(uid(req)));
  }),
};