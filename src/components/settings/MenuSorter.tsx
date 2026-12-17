'use client';

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, ListOrdered } from 'lucide-react';
import { MENU_KEYS, type MenuKey } from '@/lib/schemas';
import { useClinicSession } from '@/hooks/useClinicSession';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/ToastProvider';

const MENU_LABEL: Record<MenuKey, string> = {
  dashboard: 'Dashboard',
  appointment: 'Appointment Dokter',
  transaction: 'Transaksi, Pembayaran & Invoice',
  staff_fees: 'Fee & Penggajian Karyawan',
  reports: 'Laporan Klinik',
  master: 'Master Data Klinik',
  users: 'User & RBAC',
  settings: 'Pengaturan',
};

export function MenuSorter() {
  const { session, refreshSession } = useClinicSession();
  const { pushToast } = useToast();
  const profile = session.profile;

  const initialOrder = React.useMemo(() => {
    const base = profile?.menu_order ?? [...MENU_KEYS];
    const missing = MENU_KEYS.filter((k) => !base.includes(k));
    return [...base, ...missing];
  }, [profile]);

  const [order, setOrder] = useState<MenuKey[]>(initialOrder);
  const [saving, setSaving] = useState(false);

  if (!profile) return null;

  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= order.length) return;
    const next = [...order];
    const itemA = next[index];
    const itemB = next[target];
    if (!itemA || !itemB) return;
    next[index] = itemB;
    next[target] = itemA;
    setOrder(next);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await getClinicRepository().updateMenuOrder(profile.id, order);
      await refreshSession();
      pushToast('Urutan menu navigasi berhasil disimpan.', 'success');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menyimpan urutan menu.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-surface border border-hairline rounded-2xl overflow-hidden max-w-xl">
      <div className="px-6 py-4 border-b border-hairline flex items-center gap-2">
        <ListOrdered className="h-4 w-4 text-accent" />
        <h2 className="font-display text-xl font-semibold">
          Urutan Menu Navigasi
        </h2>
      </div>

      <div className="p-6 space-y-4">
        <p className="text-xs text-ink-secondary">
          Atur urutan menu sidebar sesuai alur kerja Anda. Perubahan langsung tersinkronisasi.
        </p>

        <div className="divide-y divide-hairline border border-hairline rounded-xl overflow-hidden">
          {order.map((key, idx) => (
            <div
              key={key}
              className="px-4 py-3 flex items-center justify-between bg-canvas/50"
            >
              <div className="flex items-center gap-3">
                <span className="text-xs font-mono text-ink-muted w-5">
                  {idx + 1}.
                </span>
                <span className="text-sm font-medium">{MENU_LABEL[key]}</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => move(idx, -1)}
                  aria-label={`Naikkan ${MENU_LABEL[key]}`}
                  className="p-1.5 rounded-lg border border-hairline hover:bg-subtle disabled:opacity-35"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === order.length - 1}
                  onClick={() => move(idx, 1)}
                  aria-label={`Turunkan ${MENU_LABEL[key]}`}
                  className="p-1.5 rounded-lg border border-hairline hover:bg-subtle disabled:opacity-35"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="px-6 py-3.5 border-t border-hairline bg-subtle/25 flex justify-end">
        <Button loading={saving} onClick={handleSave}>
          Simpan Urutan Menu
        </Button>
      </div>
    </div>
  );
}
