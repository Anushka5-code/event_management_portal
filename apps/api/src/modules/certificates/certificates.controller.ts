import { Request, Response, NextFunction } from 'express';
import { CertificatesService } from './certificates.service';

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

export const CertificatesController = {
  generate: handle(async (req, res) => {
    res.json(await CertificatesService.generate(uid(req), req.params.id, req.body?.winnerEmails));
  }),
  listForEvent: handle(async (req, res) => {
    res.json(await CertificatesService.listForEvent(uid(req), req.params.id));
  }),
  revoke: handle(async (req, res) => {
    res.json(await CertificatesService.revoke(uid(req), req.params.id, req.body.reason));
  }),
  reissue: handle(async (req, res) => {
    res.json(await CertificatesService.reissue(uid(req), req.params.id));
  }),
  mine: handle(async (req, res) => {
    res.json(await CertificatesService.mine(uid(req)));
  }),
  download: handle(async (req, res) => {
    const { buffer, filename } = await CertificatesService.download(uid(req), req.params.id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }),
  verify: handle(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await CertificatesService.verify(req.params.code));
  }),
  getBackground: handle(async (req, res) => {
    res.json(await CertificatesService.getBackground(uid(req), req.params.id));
  }),
  setBackground: handle(async (req, res) => {
    await CertificatesService.setBackground(uid(req), req.params.id, req.body.image);
    res.status(204).end();
  }),
};