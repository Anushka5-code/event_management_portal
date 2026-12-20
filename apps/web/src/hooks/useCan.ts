import { useCallback } from 'react';
import { can } from '@college-portal/shared';
import { useAuth } from './useAuth';

// Types are taken from can() itself, so they always match the shared package.
type PermissionUser = NonNullable<Parameters<typeof can>[0]>;
type Action = Parameters<typeof can>[1];
type Resource = Parameters<typeof can>[2];

/**
 * Returns a function: canDo(action, resource?) -> boolean.
 * Uses the same can() as the API. A null user (not logged in) is allowed by can().
 */
export function useCan() {
  const { user } = useAuth();

  return useCallback(
    (action: Action, resource?: Resource): boolean => {
      const permissionUser: PermissionUser | null = user
        ? {
            id: user.id,
            roles: user.roles as unknown as PermissionUser['roles'],
            canCreateEvents: user.canCreateEvents,
          }
        : null;

      return can(permissionUser, action, resource as Resource);
    },
    [user],
  );
}