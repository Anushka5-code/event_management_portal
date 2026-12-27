import { Router } from 'express';
import { validate } from '../../common/middleware/validate';
import {
  RegisterSchema,
  VerifyEmailSchema,
  ResendVerificationSchema,
  LoginSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema,
} from '@college-portal/shared';
import { AuthController } from './auth.controller';
import { requireSameOrigin } from '../../common/middleware/requireSameOrigin';
import { prisma } from '../../common/prisma';
export const authRouter = Router();

authRouter.post('/register', validate(RegisterSchema), AuthController.register);
authRouter.post('/verify-email', validate(VerifyEmailSchema), AuthController.verifyEmail);
authRouter.post(
  '/resend-verification',
  validate(ResendVerificationSchema),
  AuthController.resendVerification,
);
authRouter.post('/login', validate(LoginSchema), AuthController.login);
authRouter.post('/refresh', requireSameOrigin, AuthController.refresh);
authRouter.post('/logout', requireSameOrigin, AuthController.logout);
authRouter.post('/forgot-password', validate(ForgotPasswordSchema), AuthController.forgotPassword);
authRouter.post('/reset-password', validate(ResetPasswordSchema), AuthController.resetPassword);
// Public, because the signup form needs the list.
authRouter.get('/departments', async (_req, res, next) => {
  try {
    res.json(await prisma.department.findMany({ orderBy: { name: 'asc' } }));
  } catch (err) {
    next(err);
  }
});