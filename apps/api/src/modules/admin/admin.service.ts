import { GlobalRole } from '@prisma/client';
import type { GrantRevokeRoleInput, PatchUserInput } from '@college-portal/shared';
import { canDetailed, Actions, GlobalRole as SharedGlobalRole } from '@college-portal/shared';
import { prisma } from '../../common/prisma';
import { BadRequest, Conflict, NotFound, Forbidden } from '../../common/errors';
import { writeAuditLog } from '../../common/audit';

export class AdminService {
  /**
   * Grant or revoke a global role for a target user.
   *
   * - Rejects STUDENT grants/revokes with 400 (enforced by schema, but guarded here too).
   * - Uses a FOR UPDATE transaction to prevent concurrent last-admin races.
   * - Throws 409 Conflict if revoking ADMIN from the last active admin.
   * - Throws 403 Forbidden if the acting user lacks permission (e.g. non-admin).
   * - Writes an AuditLog row inside the same transaction.
   */
  static async manageRole(
    actorId: string,
    targetUserId: string,
    input: GrantRevokeRoleInput,
  ): Promise<void> {
    // Guard: schema already rejects STUDENT, but be explicit here too
    if ((input.role as string) === 'STUDENT') {
      throw new BadRequest('Cannot grant or revoke the STUDENT role');
    }

    await prisma.$transaction(async (tx) => {
      // 1. Verify the target user exists
      const targetUser = await tx.user.findUnique({ where: { id: targetUserId } });
      if (!targetUser) {
        throw new NotFound('User not found');
      }

      // 2. Lock all active admins for update — prevents concurrent last-admin revokes
      const admins = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "User"
        WHERE 'ADMIN'::"GlobalRole" = ANY("roles") AND "isActive" = true
        FOR UPDATE`;

      const targetIsAdmin = admins.some((a) => a.id === targetUserId);
      const isLastAdmin = targetIsAdmin && admins.length === 1;

      // 3. Build the actor's PermissionUser shape for can()
      //    We need to fetch the actor inside the tx so we see the locked state.
      const actor = await tx.user.findUnique({ where: { id: actorId } });
      if (!actor) {
        throw new Forbidden('Actor not found');
      }

      const permissionActor = {
        id: actor.id,
        roles: actor.roles as unknown as SharedGlobalRole[],
        canCreateEvents: actor.canCreateEvents,
      };

      const resource = {
        isLastAdmin,
        role: input.role as unknown as SharedGlobalRole,
      };

      // 4. Check permission
      const action = input.action === 'grant' ? Actions.ROLE_GRANT : Actions.ROLE_REVOKE;
      const { allowed } = canDetailed(permissionActor, action, resource);

      if (!allowed) {
        // Distinguish 409 (last-admin protection) from 403 (not permitted at all)
        if (input.action === 'revoke' && input.role === 'ADMIN' && isLastAdmin) {
          throw new Conflict('Cannot remove the last active admin');
        }
        throw new Forbidden('You do not have permission to perform this action');
      }

      // 5. Compute the updated roles array
      const prismaRole = input.role as GlobalRole;
      let updatedRoles: GlobalRole[];

      if (input.action === 'grant') {
        updatedRoles = targetUser.roles.includes(prismaRole)
          ? targetUser.roles
          : [...targetUser.roles, prismaRole];
      } else {
        updatedRoles = targetUser.roles.filter((r) => r !== prismaRole);
      }

      // 6. Persist the role update
      await tx.user.update({
        where: { id: targetUserId },
        data: { roles: updatedRoles },
      });

      // 7. Write audit log in the same transaction
      const auditAction = input.action === 'grant' ? 'role:grant' : 'role:revoke';
      await writeAuditLog({
        tx,
        actorId,
        action: auditAction,
        entity: 'User',
        entityId: targetUserId,
        meta: { role: input.role },
      });
    });
  }

  /**
   * Patch a user's isActive and/or canCreateEvents flags.
   *
   * - Deactivation triggers last-admin check and revokes all refresh tokens.
   * - Writes one AuditLog row per changed field, all inside one transaction.
   * - Throws 404 if the target user does not exist.
   * - Throws 409 if deactivating the last active admin.
   */
  static async patchUser(
    actorId: string,
    targetUserId: string,
    input: PatchUserInput,
  ): Promise<{
    id: string;
    name: string;
    email: string;
    roles: GlobalRole[];
    isActive: boolean;
    canCreateEvents: boolean;
  }> {
    return prisma.$transaction(async (tx) => {
      // 1. Fetch and lock the target row
      const targets = await tx.$queryRaw<
        { id: string; isActive: boolean; canCreateEvents: boolean; roles: GlobalRole[] }[]
      >`SELECT id, "isActive", "canCreateEvents", roles FROM "User" WHERE id = ${targetUserId} FOR UPDATE`;

      if (targets.length === 0) {
        throw new NotFound('User not found');
      }

      const target = targets[0];

      // Track updates to apply and audit rows to write
      const userUpdates: Partial<{ isActive: boolean; canCreateEvents: boolean }> = {};
      const auditEntries: { action: string; meta?: Record<string, unknown> }[] = [];

      // 2. Handle isActive changes
      if (input.isActive === false && target.isActive === true) {
        // Last-admin check: lock all active admins, count in code
        const admins = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "User"
          WHERE 'ADMIN'::"GlobalRole" = ANY("roles") AND "isActive" = true
          FOR UPDATE`;

        const targetIsAdmin = target.roles.includes('ADMIN' as GlobalRole);
        const isLastAdmin = targetIsAdmin && admins.length === 1;

        if (isLastAdmin) {
          throw new Conflict('Cannot deactivate the last active admin');
        }

        userUpdates.isActive = false;
        auditEntries.push({ action: 'user:deactivate' });

        // Revoke all active refresh tokens for the target user
        await tx.refreshToken.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      } else if (input.isActive === true && target.isActive === false) {
        userUpdates.isActive = true;
        auditEntries.push({ action: 'user:activate' });
      }

      // 3. Handle canCreateEvents changes
      if (input.canCreateEvents === false && target.canCreateEvents === true) {
        userUpdates.canCreateEvents = false;
        auditEntries.push({ action: 'user:block-creator' });
      } else if (input.canCreateEvents === true && target.canCreateEvents === false) {
        userUpdates.canCreateEvents = true;
        auditEntries.push({ action: 'user:unblock-creator' });
      }

      // 4. Apply updates if any field changed
      if (Object.keys(userUpdates).length > 0) {
        await tx.user.update({
          where: { id: targetUserId },
          data: userUpdates,
        });
      }

      // 5. Write one AuditLog row per changed field
      for (const entry of auditEntries) {
        await writeAuditLog({
          tx,
          actorId,
          action: entry.action,
          entity: 'User',
          entityId: targetUserId,
          meta: entry.meta,
        });
      }

      // 6. Return the updated user
      const updatedUser = await tx.user.findUniqueOrThrow({
        where: { id: targetUserId },
        select: {
          id: true,
          name: true,
          email: true,
          roles: true,
          isActive: true,
          canCreateEvents: true,
        },
      });

      return updatedUser;
    });
  }
}
