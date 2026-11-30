import { z } from 'zod';

export const GrantRevokeRoleSchema = z.object({
  action: z.enum(['grant', 'revoke']),
  // STUDENT is intentionally excluded — attempts to grant/revoke STUDENT return 400
  role: z.enum(['FACULTY', 'ADMIN']),
});

export const PatchUserSchema = z.object({
  isActive: z.boolean().optional(),
  canCreateEvents: z.boolean().optional(),
});

export type GrantRevokeRoleInput = z.infer<typeof GrantRevokeRoleSchema>;
export type PatchUserInput = z.infer<typeof PatchUserSchema>;
