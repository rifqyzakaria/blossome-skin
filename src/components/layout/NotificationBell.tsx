'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck } from 'lucide-react';
import type { ClinicNotification } from '@/lib/schemas';
import { useClinicSession } from '@/hooks/useClinicSession';
import { useRealtimeTable } from '@/hooks/useRealtimeTable';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { formatDateTimeWIB } from '@/lib/utils/date';
import { cn } from '@/lib/utils/cn';

export function NotificationBell() {
  const router = useRouter();
  const { session } = useClinicSession();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ClinicNotification[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!session.profile) return;
    try {
      const list = await getClinicRepository().listNotificationsForSession(session);
      setItems(list);
    } catch {
      // Ignore transient notification fetch error
    }
  }, [session]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useRealtimeTable(['notifications', 'appointments', 'transactions'], () => {
    void loadNotifications();
  });

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (evt: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(evt.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const unreadCount = items.filter((n) => !n.is_read).length;

  const handleOpenItem = async (item: ClinicNotification) => {
    if (!item.is_read) {
      await getClinicRepository().markNotificationRead(item.id);
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)),
      );
    }
    setOpen(false);
    if (item.action_url) {
      router.push(item.action_url);
    }
  };

  const handleMarkAll = async () => {
    await getClinicRepository().markAllNotificationsRead(session);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifikasi"
        className="relative p-2 rounded-xl border border-hairline bg-canvas/80 text-ink-secondary hover:text-ink-primary luxury-transition"
      >
        <Bell className="h-4 w-4" strokeWidth={1.75} />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-accent text-accent-ink text-[10px] font-semibold tabular-nums flex items-center justify-center">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-surface border border-hairline shadow-[0_14px_40px_-10px_rgba(20,21,23,0.16)] dark:shadow-[0_16px_44px_-10px_rgba(0,0,0,0.6)] z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-hairline flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-ink-primary">Notifikasi</span>
              {unreadCount > 0 && (
                <span className="text-[10px] tabular-nums px-1.5 py-0.5 rounded-full bg-accent-soft text-accent font-medium">
                  {unreadCount} baru
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAll()}
                className="inline-flex items-center gap-1 text-[11px] text-ink-muted hover:text-accent luxury-transition"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Tandai dibaca</span>
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto luxury-scroll divide-y divide-hairline">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-ink-muted">
                Belum ada notifikasi.
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleOpenItem(item)}
                  className={cn(
                    'w-full text-left px-4 py-3 hover:bg-subtle/60 luxury-transition flex items-start gap-2.5',
                    !item.is_read && 'bg-accent-soft/25',
                  )}
                >
                  <span
                    className={cn(
                      'mt-1.5 h-2 w-2 rounded-full shrink-0',
                      item.is_read ? 'bg-transparent' : 'bg-accent',
                    )}
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs font-semibold text-ink-primary truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-ink-secondary leading-snug">
                      {item.message}
                    </p>
                    <p className="text-[10px] text-ink-muted tabular-nums pt-0.5">
                      {formatDateTimeWIB(item.created_at)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
