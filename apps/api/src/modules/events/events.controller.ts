import { Request, Response, NextFunction } from 'express';
import { EventStatus } from '@prisma/client';
import { EventsService } from './events.service';
import { TeamService } from './team.service';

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

export const EventsController = {
  list: handle(async (req, res) => {
    const q = req.query;
    const page = Math.max(1, parseInt(String(q.page ?? '1'), 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(String(q.limit ?? '20'), 10) || 20));
    const raw = typeof q.status === 'string' ? q.status : undefined;
    const status =
      raw && (Object.values(EventStatus) as string[]).includes(raw)
        ? (raw as EventStatus)
        : undefined;
    res.json(await EventsService.list(uid(req), { status, page, limit }));
  }),
  organizing: handle(async (req, res) => {
    res.json(await EventsService.listOrganizing(uid(req)));
  }),
  get: handle(async (req, res) => {
    res.json(await EventsService.getById(uid(req), req.params.id));
  }),
  create: handle(async (req, res) => {
    res.status(201).json(await EventsService.create(uid(req), req.body));
  }),
  update: handle(async (req, res) => {
    res.json(await EventsService.update(uid(req), req.params.id, req.body));
  }),
  submit: handle(async (req, res) => {
    res.json(await EventsService.submit(uid(req), req.params.id));
  }),
  cancel: handle(async (req, res) => {
    res.json(await EventsService.cancel(uid(req), req.params.id));
  }),
  complete: handle(async (req, res) => {
    res.json(await EventsService.complete(uid(req), req.params.id));
  }),
  approve: handle(async (req, res) => {
    res.json(await EventsService.approve(uid(req), req.params.id, req.body?.remarks));
  }),
  reject: handle(async (req, res) => {
    res.json(await EventsService.reject(uid(req), req.params.id, req.body.remarks));
  }),
  assignApprover: handle(async (req, res) => {
    res.json(await EventsService.assignApprover(uid(req), req.params.id, req.body.approverEmail));
  }),
  pending: handle(async (req, res) => {
    res.json(await EventsService.pendingApprovals(uid(req)));
  }),
    approved: handle(async (req, res) => {
    res.json(await EventsService.approvedByMe(uid(req)));
  }),
  teamList: handle(async (req, res) => {
    res.json(await TeamService.list(uid(req), req.params.id));
  }),
  teamAdd: handle(async (req, res) => {
    res.status(201).json(await TeamService.add(uid(req), req.params.id, req.body));
  }),
  teamRemove: handle(async (req, res) => {
    res.json(await TeamService.remove(uid(req), req.params.id, req.params.userId));
  }),
    teamChangeRole: handle(async (req, res) => {
    res.json(
      await TeamService.changeRole(uid(req), req.params.id, req.params.userId, req.body.role),
    );
  }),
};