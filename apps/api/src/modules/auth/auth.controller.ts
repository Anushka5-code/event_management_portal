import { Request, Response, NextFunction } from 'express';
import { AuthService } from './auth.service';
import { env } from '../../config/env';

export class AuthController {
  static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthService.register(req.body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }

  static async verifyEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthService.verifyEmail(req.body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  static async resendVerification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthService.resendVerification(req.body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { accessToken, rawRefreshToken } = await AuthService.login(req.body);

      const maxAge = env.REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000;

      res.cookie('rt', rawRefreshToken, {
        httpOnly: true,
        secure: env.NODE_ENV !== 'development',
        sameSite: 'lax',
        path: '/auth',
        maxAge,
      });

      res.status(200).json({ accessToken });
    } catch (err) {
      next(err);
    }
  }

  static async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawToken: string | undefined = req.cookies?.rt;

      if (!rawToken) {
        res.clearCookie('rt', {
          httpOnly: true,
          secure: env.NODE_ENV !== 'development',
          sameSite: 'lax',
          path: '/auth',
        });
        res.status(401).json({ error: 'Unauthorized', code: 'UNAUTHORIZED' });
        return;
      }

      const { accessToken, newRawToken } = await AuthService.refresh(rawToken);

      const maxAge = env.REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000;

      res.cookie('rt', newRawToken, {
        httpOnly: true,
        secure: env.NODE_ENV !== 'development',
        sameSite: 'lax',
        path: '/auth',
        maxAge,
      });

      res.status(200).json({ accessToken });
    } catch (err) {
      next(err);
    }
  }

  static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawToken: string | undefined = req.cookies?.rt;

      res.clearCookie('rt', {
        httpOnly: true,
        secure: env.NODE_ENV !== 'development',
        sameSite: 'lax',
        path: '/auth',
      });

      if (rawToken) {
        await AuthService.logout(rawToken);
      }

      res.status(200).json({ message: 'Logged out' });
    } catch (err) {
      next(err);
    }
  }

  static async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await AuthService.forgotPassword(req.body.email);
      res.status(200).json({ message: 'If that email is registered, a reset link has been sent.' });
    } catch (err) {
      next(err);
    }
  }

  static async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await AuthService.resetPassword(req.body.token, req.body.newPassword);
      res.status(200).json({ message: 'Password reset successfully.' });
    } catch (err) {
      next(err);
    }
  }
}
