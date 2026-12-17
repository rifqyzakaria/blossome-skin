'use client';

import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import {
  MODULE_KEYS,
  type ModuleKey,
  type RbacPermission,
  type UserRole,
} from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/ToastProvider';

interface RbacMatrixProps {
  permissions: RbacPermission[];
  onChanged: () => Promise<void>;
}

const EDITABLE_ROLES: UserRole[] = ['admin', 'doctor', 'patient'];

const MODULE_LABELS: Record<ModuleKey, string> = {
  dashboard: 'Dashboard',
  appointment: 'Appointment Dokter',
  transaction: 'Transaksi & Invoice',
  staff_fees: 'Fee & Penggajian Karyawan',
  reports: 'Laporan Klinik',
  doctors: 'Master Dokter',
  admins: 'Master Admin',
  nurses: 'Master Perawat',
  patients: 'Master Pasien',
  treatments: 'Master Treatment',
  products: 'Master Produk',
  bhp: 'Master BHP',
  additional_fees: 'Biaya Tambahan',
  pricing_cost: 'Harga Modal & Margin (HPP)',
  users: 'Manajemen User',
  settings: 'Pengaturan',
  rbac: 'Matriks RBAC',
};

export function RbacMatrix({ permissions, onChanged }: RbacMatrixProps) {
  const { pushToast } = useToast();
  const [selectedRole, setSelectedRole] = useState<UserRole>('admin');
  const [pendingToggle, setPendingToggle] = useState<{
    perm: RbacPermission;
    field: 'can_create' | 'can_read' | 'can_update' | 'can_delete';
    nextValue: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const rolePerms = MODULE_KEYS.map((mod) => {
    const found = permissions.find(
      (p) => p.role === selectedRole && p.module_key === mod,
    );
    return (
      found ?? {
        id: `${selectedRole}-${mod}`,
        role: selectedRole,
        module_key: mod,
        can_create: false,
        can_read: false,
        can_update: false,
        can_delete: false,
      }
    );
  });

  const confirmUpdate = async () => {
    if (!pendingToggle) return;
    setBusy(true);
    try {
      const updated: RbacPermission = {
        ...pendingToggle.perm,
        [pendingToggle.field]: pendingToggle.nextValue,
      };
      await getClinicRepository().updateRbacPermission('superuser', updated);
      pushToast(
        `Izin ${MODULE_LABELS[updated.module_key]} untuk ${selectedRole} diperbarui.`,
        'success',
      );
      setPendingToggle(null);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal update RBAC.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent" />
          <div>
            <h2 className="font-display text-xl font-semibold">
              Matriks Hak Akses &amp; RBAC (Superuser Only)
            </h2>
            <p className="text-xs text-ink-muted">
              Atur izin Create, Read, Update, Delete per role dan modul secara dinamis
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-xl bg-surface border border-hairline p-1">
          {EDITABLE_ROLES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setSelectedRole(r)}
              className={
                selectedRole === r
                  ? 'px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-accent text-accent-ink'
                  : 'px-3.5 py-1.5 rounded-lg text-xs text-ink-secondary hover:text-ink-primary'
              }
            >
              {r === 'admin' ? 'Admin' : r === 'doctor' ? 'Dokter' : 'Pasien'}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-hairline bg-subtle/40 text-[11px] uppercase tracking-wider text-ink-muted">
              <th className="px-4 py-3">Modul</th>
              <th className="px-4 py-3 text-center">Create</th>
              <th className="px-4 py-3 text-center">Read</th>
              <th className="px-4 py-3 text-center">Update</th>
              <th className="px-4 py-3 text-center">Delete</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline text-sm">
            {rolePerms.map((perm) => (
              <tr key={perm.module_key} className="hover:bg-subtle/30">
                <td className="px-4 py-3 font-medium">
                  {MODULE_LABELS[perm.module_key]}{' '}
                  <Badge tone="neutral" className="ml-1.5">
                    {perm.module_key}
                  </Badge>
                </td>
                {(
                  ['can_create', 'can_read', 'can_update', 'can_delete'] as const
                ).map((field) => (
                  <td key={field} className="px-4 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={perm[field]}
                      onChange={(e) =>
                        setPendingToggle({
                          perm,
                          field,
                          nextValue: e.target.checked,
                        })
                      }
                      className="h-4 w-4 rounded border-hairline text-accent focus:ring-accent cursor-pointer"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(pendingToggle)}
        title="Ubah Izin RBAC?"
        description="Perubahan matriks hak akses langsung memengaruhi akses menu dan aksi pengguna."
        summary={
          pendingToggle
            ? [
                { label: 'Role', value: selectedRole.toUpperCase() },
                {
                  label: 'Modul',
                  value: MODULE_LABELS[pendingToggle.perm.module_key],
                },
                {
                  label: 'Izin',
                  value: `${pendingToggle.field} → ${pendingToggle.nextValue ? 'IZINKAN' : 'CABUT'}`,
                },
              ]
            : undefined
        }
        loading={busy}
        onConfirm={confirmUpdate}
        onCancel={() => setPendingToggle(null)}
      />
    </div>
  );
}
