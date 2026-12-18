'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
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
  connectionError: string | null;
  reconnecting: boolean;
  can: (moduleKey: ModuleKey, action: RbacAction) => boolean;
  refreshSession: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<ClinicSessionState>;
  logout: () => Promise<void>;
}

const SESSION_HINT_KEY = 'blossome_session_hint_v1';
const RETRY_DELAYS_MS = [2000, 4000, 8000] as const;

interface SessionHintPayload {
  session: ClinicSessionState;
  permissions: RbacPermission[];
  savedAt: number;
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

function readSessionHint(): SessionHintPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionHintPayload;
    if (!parsed?.session?.profile?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeSessionHint(session: ClinicSessionState, permissions: RbacPermission[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session.profile) {
      window.sessionStorage.removeItem(SESSION_HINT_KEY);
      return;
    }
    const payload: SessionHintPayload = {
      session,
      permissions,
      savedAt: Date.now(),
    };
    window.sessionStorage.setItem(SESSION_HINT_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota/privacy failures
  }
}

function clearSessionHint(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // Ignore storage errors
  }
}

const ClinicSessionContext = createContext<ClinicSessionContextValue | null>(null);

export function ClinicSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, setSession] = useState<ClinicSessionState>(emptySession);
  const [permissions, setPermissions] = useState<RbacPermission[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState<boolean>(false);

  const sessionRef = useRef<ClinicSessionState>(emptySession);
  sessionRef.current = session;
  const retryAttemptRef = useRef<number>(0);
  const retryTimerRef = useRef<number | null>(null);
  const lastSyncRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const loadAll = useCallback(
    async (options?: { isRetry?: boolean; silent?: boolean }) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      if (options?.isRetry) {
        setReconnecting(true);
      }

      const repo = getClinicRepository();
      try {
        const current = await repo.getCurrentSession();
        lastSyncRef.current = Date.now();
        retryAttemptRef.current = 0;
        clearRetryTimer();
        setConnectionError(null);
        setReconnecting(false);

        if (current.profile) {
          const rbac = await repo.listRbacPermissions();
          setSession(current);
          setPermissions(rbac);
          writeSessionHint(current, rbac);
        } else {
          setSession({ ...emptySession, mode: current.mode });
          setPermissions([]);
          clearSessionHint();
        }
      } catch (err) {
        const msg =
          err instanceof Error && err.message.trim().length > 0
            ? err.message
            : 'Koneksi ke server sedang terganggu.';
        setConnectionError(msg);
        setReconnecting(false);

        // Keep already-hydrated session alive during transient server restart/outage
        if (!sessionRef.current.profile) {
          const attempt = retryAttemptRef.current;
          if (attempt < RETRY_DELAYS_MS.length) {
            const delay = RETRY_DELAYS_MS[attempt] ?? 4000;
            retryAttemptRef.current = attempt + 1;
            clearRetryTimer();
            retryTimerRef.current = window.setTimeout(() => {
              retryTimerRef.current = null;
              void loadAll({ isRetry: true });
            }, delay);
          }
        }
      } finally {
        inFlightRef.current = false;
        if (!options?.silent) {
          setLoading(false);
        }
      }
    },
    [clearRetryTimer],
  );

  useEffect(() => {
    const hint = readSessionHint();
    if (hint) {
      setSession(hint.session);
      setPermissions(hint.permissions);
      sessionRef.current = hint.session;
      setLoading(false);
      void loadAll({ silent: true });
    } else {
      void loadAll();
    }

    const handleOnline = () => {
      retryAttemptRef.current = 0;
      void loadAll({ isRetry: true });
    };

    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastSyncRef.current > 10_000) {
        void loadAll({ silent: true });
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearRetryTimer();
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [loadAll, clearRetryTimer]);

  useRealtimeTable(['settings'], () => {
    void loadAll({ silent: true });
  });

  useThemeConfig(session.profile?.theme_config);

  const { can } = useRbac(session.profile?.role, permissions);

  const login = useCallback(
    async (identifier: string, password: string) => {
      const repo = getClinicRepository();
      const next = await repo.login(identifier, password);
      const rbac = await repo.listRbacPermissions();
      clearRetryTimer();
      retryAttemptRef.current = 0;
      lastSyncRef.current = Date.now();
      setConnectionError(null);
      setReconnecting(false);
      setSession(next);
      setPermissions(rbac);
      writeSessionHint(next, rbac);
      return next;
    },
    [clearRetryTimer],
  );

  const logout = useCallback(async () => {
    const repo = getClinicRepository();
    clearRetryTimer();
    retryAttemptRef.current = 0;
    try {
      await repo.logout();
    } finally {
      clearSessionHint();
      setConnectionError(null);
      setReconnecting(false);
      setSession({ ...emptySession, mode: repo.getMode() });
      setPermissions([]);
    }
  }, [clearRetryTimer]);

  const refreshSession = useCallback(async () => {
    retryAttemptRef.current = 0;
    await loadAll({ isRetry: true });
  }, [loadAll]);

  const value = useMemo<ClinicSessionContextValue>(
    () => ({
      session,
      permissions,
      loading,
      connectionError,
      reconnecting,
      can,
      refreshSession,
      login,
      logout,
    }),
    [session, permissions, loading, connectionError, reconnecting, can, refreshSession, login, logout],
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
