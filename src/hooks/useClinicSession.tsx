'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ModuleKey, RbacPermission } from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import type { ClinicSessionState } from '@/types/database';
import { useRbac, type RbacAction } from './useRbac';
import { useThemeConfig } from './useThemeConfig';
import { useRealtimeTable } from './useRealtimeTable';

interface ClinicSessionContextValue {
  session: ClinicSessionState;
  permissions: RbacPermission[];
  loading: boolean;
  can: (moduleKey: ModuleKey, action: RbacAction) => boolean;
  refreshSession: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<ClinicSessionState>;
  logout: () => Promise<void>;
}

const emptySession: ClinicSessionState = {
  profile: null,
  doctorDetail: null,
  nurseDetail: null,
  marketingDetail: null,
  patientDetail: null,
  adminDetail: null,
  mode: 'demo',
};

const ClinicSessionContext = createContext<ClinicSessionContextValue | null>(null);

export function ClinicSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, setSession] = useState<ClinicSessionState>(emptySession);
  const [permissions, setPermissions] = useState<RbacPermission[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const loadAll = useCallback(async () => {
    const repo = getClinicRepository();
    try {
      const current = await repo.getCurrentSession();
      setSession(current);
      if (current.profile) {
        const rbac = await repo.listRbacPermissions();
        setPermissions(rbac);
      } else {
        setPermissions([]);
      }
    } catch {
      setSession({ ...emptySession, mode: repo.getMode() });
      setPermissions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useRealtimeTable(['settings'], () => {
    void loadAll();
  });

  useThemeConfig(session.profile?.theme_config);

  const { can } = useRbac(session.profile?.role, permissions);

  const login = useCallback(
    async (identifier: string, password: string) => {
      const repo = getClinicRepository();
      const next = await repo.login(identifier, password);
      const rbac = await repo.listRbacPermissions();
      setSession(next);
      setPermissions(rbac);
      return next;
    },
    [],
  );

  const logout = useCallback(async () => {
    const repo = getClinicRepository();
    await repo.logout();
    setSession({ ...emptySession, mode: repo.getMode() });
    setPermissions([]);
  }, []);

  const value = useMemo<ClinicSessionContextValue>(
    () => ({
      session,
      permissions,
      loading,
      can,
      refreshSession: loadAll,
      login,
      logout,
    }),
    [session, permissions, loading, can, loadAll, login, logout],
  );

  return (
    <ClinicSessionContext.Provider value={value}>
      {children}
    </ClinicSessionContext.Provider>
  );
}

export function useClinicSession(): ClinicSessionContextValue {
  const ctx = useContext(ClinicSessionContext);
  if (!ctx) {
    throw new Error('useClinicSession must be used inside ClinicSessionProvider');
  }
  return ctx;
}
