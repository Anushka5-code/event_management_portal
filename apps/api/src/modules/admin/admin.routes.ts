import { Router } from 'express';
import { authenticate } from '../../common/middleware/authenticate';
import { requireAdmin } from '../../common/middleware/requireAdmin';
import { validate } from '../../common/middleware/validate';
import { GrantRevokeRoleSchema, PatchUserSchema } from '@college-portal/shared';
import { AdminController } from './admin.controller';

export const adminRouter = Router();

adminRouter.post(
  '/users/:id/roles',
  authenticate,
  requireAdmin,
  validate(GrantRevokeRoleSchema),
  AdminController.manageRole,
);

adminRouter.patch(
  '/users/:id',
  authenticate,
  requireAdmin,
  validate(PatchUserSchema),
  AdminController.patchUser,
);
