import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../auth/auth.service';

export class MeController {
  static async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // authenticate middleware guarantees req.user is set; reload from DB for freshness
      const profile = await AuthService.getProfile(req.user!.id);
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  }

  static async updateMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const profile = await AuthService.updateProfile(req.user!.id, req.body);
      res.status(200).json(profile);
    } catch (err) {
      next(err);
    }
  }
}
