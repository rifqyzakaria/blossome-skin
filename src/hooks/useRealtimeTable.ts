'use client';

import { useEffect, useRef } from 'react';
import {
  subscribeDemoRealtime,
  type ClinicTableEvent,
} from '@/lib/services/clinic-repository';
import { createBrowserSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/client';

export function useRealtimeTable(
  tables: readonly ClinicTableEvent[],
  onChange: () => void,
): void {
  const callbackRef = useRef(onChange);
  callbackRef.current = onChange;

  const key = tables.join(',');

  useEffect(() => {
    if (tables.length === 0) return;

    const tableSet = new Set<ClinicTableEvent>(tables);
    let timer: ReturnType<typeof setTimeout> | null = null;

    const scheduleFlush = () => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        callbackRef.current();
      }, 120);
    };

    if (!isSupabaseConfigured()) {
      const unsubscribe = subscribeDemoRealtime((changed) => {
        if (tableSet.has(changed) || changed === 'master') {
          scheduleFlush();
        }
      });
      return () => {
        if (timer !== null) clearTimeout(timer);
        unsubscribe();
      };
    }

    const supabase = createBrowserSupabaseClient();
    const channel = supabase.channel(`bc-realtime-${key}`);
    tables.forEach((tbl) => {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: tbl },
        scheduleFlush,
      );
    });
    channel.subscribe();

    return () => {
      if (timer !== null) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
