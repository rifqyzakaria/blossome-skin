'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell, type AppShellSubNavItem } from '@/components/layout/AppShell';
import { ProfileAndPassword } from '@/components/settings/ProfileAndPassword';
import { useClinicSession } from '@/hooks/useClinicSession';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import type { AuditLogEntry, UserProfile } from '@/lib/schemas';
import { useToast } from '@/components/ui/ToastProvider';

function SettingsSkeleton() {
  return (
    <div className="bg-surface border border-hairline rounded-2xl p-6 space-y-3 animate-pulse">
      <div className="h-5 w-40 bg-subtle rounded-lg" />
      <div className="h-40 bg-subtle/60 rounded-xl" />
    </div>
  );
}

const ThemeSettings = dynamic(
  () => import('@/components/settings/ThemeSettings').then((m) => m.ThemeSettings),
  { ssr: false, loading: () => <SettingsSkeleton /> },
);
const MenuSorter = dynamic(
  () => import('@/components/settings/MenuSorter').then((m) => m.MenuSorter),
  { ssr: false, loading: () => <SettingsSkeleton /> },
);
const AuditLogViewer = dynamic(
  () => import('@/components/settings/AuditLogViewer').then((m) => m.AuditLogViewer),
  { ssr: false, loading: () => <SettingsSkeleton /> },
);

type SettingsTab = 'security' | 'theme' | 'menu' | 'audit';

function SettingsWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { session } = useClinicSession();
  const { pushToast } = useToast();
  const role = session.profile?.role;
  const isSuperuser = role === 'superuser';

  const paramTab = searchParams.get('tab');
  const [tab, setTab] = useState<SettingsTab>(
    paramTab === 'theme' || paramTab === 'menu' || (paramTab === 'audit' && isSuperuser)
      ? paramTab
      : 'security',
  );
  const [visibleUsers, setVisibleUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const loadedTabsRef = useRef<Set<SettingsTab>>(new Set());

  useEffect(() => {
    if (
      paramTab === 'security' ||
      paramTab === 'theme' ||
      paramTab === 'menu' ||
      (paramTab === 'audit' && isSuperuser)
    ) {
      setTab(paramTab);
    }
  }, [paramTab, isSuperuser]);

  const selectTab = useCallback(
    (next: SettingsTab) => {
      setTab(next);
      router.replace(`/settings?tab=${next}`);
    },
    [router],
  );

  const loadTab = useCallback(
    async (targetTab: SettingsTab, force = false) => {
      if (!session.profile) return;
      if (!force && loadedTabsRef.current.has(targetTab)) return;

      const repo = getClinicRepository();
      const userRole = session.profile.role;

      try {
        if (targetTab === 'security' && userRole === 'superuser') {
          setVisibleUsers(await repo.listVisibleUsers(userRole));
        } else if (targetTab === 'audit' && userRole === 'superuser') {
          setAuditLogs(await repo.listAuditLogs('superuser'));
        }
        loadedTabsRef.current.add(targetTab);
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Gagal memuat pengaturan.',
          'error',
        );
      }
    },
    [session.profile, pushToast],
  );

  useEffect(() => {
    void loadTab(tab);
  }, [tab, loadTab]);

  const refreshActiveTab = useCallback(async () => {
    loadedTabsRef.current.delete(tab);
    await loadTab(tab, true);
  }, [tab, loadTab]);

  const subNav = useMemo<AppShellSubNavItem[]>(() => {
    const items: AppShellSubNavItem[] = [
      {
        key: 'security',
        label: 'Profil & Password',
        active: tab === 'security',
        onClick: () => selectTab('security'),
      },
      {
        key: 'theme',
        label: 'Tema & Mode Layar',
        active: tab === 'theme',
        onClick: () => selectTab('theme'),
      },
      {
        key: 'menu',
        label: 'Urutan Menu',
        active: tab === 'menu',
        onClick: () => selectTab('menu'),
      },
    ];
    if (isSuperuser) {
      items.push({
        key: 'audit',
        label: 'Audit Log',
        count: auditLogs.length > 0 ? auditLogs.length : undefined,
        active: tab === 'audit',
        onClick: () => selectTab('audit'),
      });
    }
    return items;
  }, [tab, isSuperuser, auditLogs.length, selectTab]);

  return (
    <AppShell
      title="Pengaturan"
      subtitle="Keamanan password, tampilan, urutan menu & audit"
      subNav={subNav}
      activeSubKey={tab}
    >
      {tab === 'security' && (
        <ProfileAndPassword visibleUsers={visibleUsers} onChanged={refreshActiveTab} />
      )}
      {tab === 'theme' && <ThemeSettings />}
      {tab === 'menu' && <MenuSorter />}
      {tab === 'audit' && isSuperuser && <AuditLogViewer logs={auditLogs} />}
    </AppShell>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas flex items-center justify-center text-xs text-ink-muted">
          Memuat pengaturan...
        </div>
      }
    >
      <SettingsWorkspace />
    </Suspense>
  );
}
