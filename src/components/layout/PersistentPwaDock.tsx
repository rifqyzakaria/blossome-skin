'use client';

import React, { useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useClinicSession } from '@/hooks/useClinicSession';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import {
  buildNavCatalog,
  buildOrderedNavItems,
  ROLE_LABELS,
} from '@/lib/utils/navigation';
import { useToast } from '@/components/ui/ToastProvider';
import { PwaBottomDock } from './PwaBottomDock';

export function PersistentPwaDock() {
  const pathname = usePathname();
  const router = useRouter();
  const { session, can, logout, refreshSession } = useClinicSession();
  const { pushToast } = useToast();

  const role = session.profile?.role;
  const navCatalog = useMemo(() => buildNavCatalog(role, can), [role, can]);
  const orderedNavItems = useMemo(
    () => buildOrderedNavItems(session.profile, navCatalog, can),
    [session.profile, navCatalog, can],
  );

  if (pathname === '/login' || pathname === '/' || !session.profile) {
    return null;
  }

  const profile = session.profile;
  const isDark = profile.theme_config.mode === 'dark';

  const handleToggleMode = async () => {
    try {
      const repo = getClinicRepository();
      await repo.updateThemeConfig(profile.id, {
        ...profile.theme_config,
        mode: isDark ? 'light' : 'dark',
      });
      await refreshSession();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal mengubah tema.',
        'error',
      );
    }
  };

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <PwaBottomDock
      items={orderedNavItems}
      pathname={pathname}
      isDark={isDark}
      profileName={profile.full_name}
      roleLabel={ROLE_LABELS[profile.role]}
      onToggleMode={() => void handleToggleMode()}
      onLogout={() => void handleLogout()}
    />
  );
}
