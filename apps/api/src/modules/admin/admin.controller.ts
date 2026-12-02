import { Request, Response, NextFunction } from 'express';
import { AdminService } from './admin.service';

export class AdminController {
  static async manageRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await AdminService.manageRole(req.user!.id, req.params.id, req.body);
      res.status(200).json({ message: 'Role updated successfully' });
    } catch (err) {
      next(err);
    }
  }

  static async patchUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await AdminService.patchUser(req.user!.id, req.params.id, req.body);
      res.status(200).json(user);
    } catch (err) {
      next(err);
    }
  }
}
