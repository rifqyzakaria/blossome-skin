'use client';

import { useCallback, useMemo } from 'react';
import type { ModuleKey, RbacPermission, UserRole } from '@/lib/schemas';

export type RbacAction = 'create' | 'read' | 'update' | 'delete';

export function useRbac(
  role: UserRole | undefined,
  permissions: readonly RbacPermission[],
) {
  const roleMap = useMemo(() => {
    const map = new Map<ModuleKey, RbacPermission>();
    if (!role || role === 'superuser') return map;
    for (const entry of permissions) {
      if (entry.role === role) {
        map.set(entry.module_key, entry);
      }
    }
    return map;
  }, [role, permissions]);

  const can = useCallback(
    (moduleKey: ModuleKey, action: RbacAction): boolean => {
      if (!role) return false;
      if (role === 'superuser') return true;
      const entry = roleMap.get(moduleKey);
      if (!entry) return false;
      switch (action) {
        case 'create':
          return entry.can_create;
        case 'read':
          return entry.can_read;
        case 'update':
          return entry.can_update;
        case 'delete':
          return entry.can_delete;
      }
    },
    [role, roleMap],
  );

  return { can };
}
