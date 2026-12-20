import { Request, Response, NextFunction } from 'express';
import { AttendanceService } from './attendance.service';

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

export const AttendanceController = {
  eventToken: handle(async (req, res) => {
    res.json(await AttendanceService.eventToken(uid(req), req.params.id));
  }),
  checkin: handle(async (req, res) => {
    res.json(await AttendanceService.selfCheckin(uid(req), req.params.id, req.body.token));
  }),
  myQr: handle(async (req, res) => {
    res.json(await AttendanceService.myQr(uid(req), req.params.id));
  }),
  scan: handle(async (req, res) => {
    res.json(await AttendanceService.scan(uid(req), req.params.id, req.body.token));
  }),
  importPreview: handle(async (req, res) => {
    res.json(await AttendanceService.importPreview(uid(req), req.params.id, req.body.csv));
  }),
  importConfirm: handle(async (req, res) => {
    res.json(await AttendanceService.importConfirm(uid(req), req.params.id, req.body.csv));
  }),
  setManual: handle(async (req, res) => {
    res.json(
      await AttendanceService.setManual(uid(req), req.params.id, req.params.userId, req.body.present),
    );
  }),
  list: handle(async (req, res) => {
    res.json(await AttendanceService.list(uid(req), req.params.id));
  }),
};