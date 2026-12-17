'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell, type AppShellSubNavItem } from '@/components/layout/AppShell';
import { AccountRbacManager } from '@/components/settings/AccountRbacManager';
import { useClinicSession } from '@/hooks/useClinicSession';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import type { RbacPermission, UserProfile } from '@/lib/schemas';
import { useToast } from '@/components/ui/ToastProvider';

type UserTab = 'accounts' | 'rbac';

function UsersWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session, can } = useClinicSession();
  const { pushToast } = useToast();

  const role = session.profile?.role;
  const canAccess =
    role === 'superuser' ||
    role === 'admin' ||
    can('users', 'read') ||
    can('rbac', 'read');

  const paramTab = searchParams.get('tab');
  const [tab, setTab] = useState<UserTab>(paramTab === 'rbac' ? 'rbac' : 'accounts');
  const [accounts, setAccounts] = useState<UserProfile[]>([]);
  const [permissions, setPermissions] = useState<RbacPermission[]>([]);

  useEffect(() => {
    if (paramTab === 'accounts' || paramTab === 'rbac') {
      setTab(paramTab);
    }
  }, [paramTab]);

  const selectTab = useCallback(
    (next: UserTab) => {
      setTab(next);
      router.replace(`/users?tab=${next}`);
    },
    [router],
  );

  const loadData = useCallback(async () => {
    if (!session.profile || !canAccess) return;
    const repo = getClinicRepository();
    try {
      const [users, rbac] = await Promise.all([
        repo.listVisibleUsers(session.profile.role),
        repo.listRbacPermissions(),
      ]);
      setAccounts(users);
      setPermissions(rbac);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal memuat data user & RBAC.',
        'error',
      );
    }
  }, [session.profile, canAccess, pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeTable(['settings', 'master'], () => {
    void loadData();
  });

  const subNav = useMemo<AppShellSubNavItem[]>(
    () => [
      {
        key: 'accounts',
        label: 'Daftar Akun User',
        count: accounts.length > 0 ? accounts.length : undefined,
        active: tab === 'accounts',
        onClick: () => selectTab('accounts'),
      },
      {
        key: 'rbac',
        label: 'Hak Akses RBAC',
        active: tab === 'rbac',
        onClick: () => selectTab('rbac'),
      },
    ],
    [accounts.length, tab, selectTab],
  );

  return (
    <AppShell
      title="User"
      subtitle="Manajemen akun pengguna klinik dan matriks RBAC"
      subNav={subNav}
      activeSubKey={tab}
    >
      {canAccess ? (
        <AccountRbacManager
          accounts={accounts}
          permissions={permissions}
          activeSection={tab}
          onSelectSection={selectTab}
          onChanged={loadData}
        />
      ) : (
        <div className="bg-surface border border-hairline rounded-2xl p-8 text-center text-sm text-ink-muted">
          Anda tidak memiliki izin mengakses modul manajemen User.
        </div>
      )}
    </AppShell>
  );
}

export default function UsersPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas flex items-center justify-center text-xs text-ink-muted">
          Memuat modul user...
        </div>
      }
    >
      <UsersWorkspace />
    </Suspense>
  );
}
