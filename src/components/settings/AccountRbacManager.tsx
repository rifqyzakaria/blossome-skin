'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Lock, Pencil, Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import {
  AccountInputSchema,
  MODULE_KEYS,
  type ModuleKey,
  type RbacPermission,
  type UserProfile,
  type UserRole,
} from '@/lib/schemas';
import { useClinicSession } from '@/hooks/useClinicSession';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { cn } from '@/lib/utils/cn';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable } from '@/components/ui/DataTable';
import { Field, SelectInput, TextareaInput, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

interface AccountRbacManagerProps {
  accounts: UserProfile[];
  permissions: RbacPermission[];
  activeSection?: 'accounts' | 'rbac' | 'all';
  onSelectSection?: (section: 'accounts' | 'rbac') => void;
  onChanged: () => Promise<void>;
}

const ROLE_LABELS: Record<UserRole, string> = {
  superuser: 'Superuser',
  admin: 'Admin',
  doctor: 'Dokter',
  nurse: 'Perawat',
  marketing: 'Marketing',
  patient: 'Pasien',
};

const EDITABLE_RBAC_ROLES: UserRole[] = [
  'admin',
  'doctor',
  'nurse',
  'marketing',
  'patient',
];

const MODULE_LABELS: Record<ModuleKey, string> = {
  dashboard: 'Dashboard',
  appointment: 'Appointment Dokter',
  transaction: 'Transaksi & Invoice',
  staff_fees: 'Fee & Penggajian Karyawan',
  reports: 'Laporan Klinik',
  doctors: 'Master Dokter',
  admins: 'Master Admin',
  nurses: 'Master Perawat',
  marketers: 'Master Marketing',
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

export function AccountRbacManager({
  accounts,
  permissions,
  activeSection = 'all',
  onSelectSection,
  onChanged,
}: AccountRbacManagerProps) {
  const { session, refreshSession } = useClinicSession();
  const { pushToast } = useToast();
  const requesterRole = session.profile?.role ?? 'patient';
  const currentUserId = session.profile?.id;
  const isSuperuser = requesterRole === 'superuser';
  const canManageAccounts = isSuperuser || requesterRole === 'admin';

  const rbacSectionRef = useRef<HTMLDivElement>(null);

  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');

  // Account modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [role, setRole] = useState<UserRole>('admin');
  const [password, setPassword] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [confirmSave, setConfirmSave] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);

  // RBAC state
  const [selectedRbacRole, setSelectedRbacRole] = useState<UserRole>(
    isSuperuser ? 'admin' : 'doctor',
  );
  const [pendingToggle, setPendingToggle] = useState<{
    perm: RbacPermission;
    field: 'can_create' | 'can_read' | 'can_update' | 'can_delete';
    nextValue: boolean;
  } | null>(null);

  const [busy, setBusy] = useState(false);

  const stats = useMemo(() => {
    const total = accounts.length;
    const active = accounts.filter((a) => a.is_active).length;
    const staff = accounts.filter(
      (a) =>
        a.role === 'admin' ||
        a.role === 'doctor' ||
        a.role === 'nurse' ||
        a.role === 'marketing',
    ).length;
    const patients = accounts.filter((a) => a.role === 'patient').length;
    return { total, active, staff, patients };
  }, [accounts]);

  const filteredAccounts = useMemo(
    () =>
      roleFilter === 'ALL'
        ? accounts
        : accounts.filter((a) => a.role === roleFilter),
    [accounts, roleFilter],
  );

  const roleModuleAccessCount = useMemo(() => {
    const countMap = new Map<UserRole, number>();
    for (const r of EDITABLE_RBAC_ROLES) {
      countMap.set(
        r,
        permissions.filter((p) => p.role === r && p.can_read).length,
      );
    }
    countMap.set('superuser', MODULE_KEYS.length);
    return countMap;
  }, [permissions]);

  const openForm = (acc?: UserProfile) => {
    setEditing(acc ?? null);
    setFullName(acc?.full_name ?? '');
    setUsername(acc?.username ?? '');
    setEmail(acc?.email ?? '');
    setPhone(acc?.phone ?? '');
    setAddress(acc?.address ?? '');
    setRole(acc?.role ?? 'admin');
    setPassword('');
    setIsActive(acc?.is_active ?? true);
    setModalOpen(true);
  };

  const handleSaveAccount = async () => {
    const trimmedPassword = password.trim();
    if (!editing && !trimmedPassword) {
      pushToast('Password wajib diisi untuk akun baru (minimal 8 karakter).', 'error');
      setConfirmSave(false);
      return;
    }

    const parsed = AccountInputSchema.safeParse({
      full_name: fullName.trim(),
      username: username.trim().toLowerCase(),
      email: email.trim(),
      phone: phone.trim(),
      address: address.trim(),
      role,
      is_active: isActive,
      password: trimmedPassword || undefined,
    });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message ?? 'Data akun tidak valid.', 'error');
      setConfirmSave(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveUserAccount(
        requesterRole,
        parsed.data,
        editing?.id,
      );
      pushToast(
        editing ? 'Akun pengguna berhasil diperbarui.' : 'Akun baru berhasil dibuat.',
        'success',
      );
      setConfirmSave(false);
      setModalOpen(false);
      await onChanged();
      if (editing?.id === currentUserId) {
        await refreshSession();
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan akun.', 'error');
      setConfirmSave(false);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await getClinicRepository().deleteUserAccount(
        requesterRole,
        deleteTarget.id,
        currentUserId,
      );
      pushToast('Akun pengguna berhasil dihapus.', 'success');
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menghapus akun.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const focusRoleRbac = (targetRole: UserRole) => {
    if (targetRole === 'superuser') {
      pushToast('Superuser memiliki akses penuh ke seluruh modul sistem.', 'info');
      return;
    }
    setSelectedRbacRole(targetRole);
    if (activeSection === 'accounts' && onSelectSection) {
      onSelectSection('rbac');
    } else {
      rbacSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const rolePerms = useMemo(
    () =>
      MODULE_KEYS.map((mod) => {
        const found = permissions.find(
          (p) => p.role === selectedRbacRole && p.module_key === mod,
        );
        return (
          found ?? {
            id: `${selectedRbacRole}-${mod}`,
            role: selectedRbacRole,
            module_key: mod,
            can_create: false,
            can_read: false,
            can_update: false,
            can_delete: false,
          }
        );
      }),
    [permissions, selectedRbacRole],
  );

  const canEditSelectedRbacRole =
    isSuperuser ||
    (requesterRole === 'admin' &&
      (selectedRbacRole === 'doctor' ||
        selectedRbacRole === 'nurse' ||
        selectedRbacRole === 'marketing' ||
        selectedRbacRole === 'patient'));

  const confirmRbacUpdate = async () => {
    if (!pendingToggle) return;
    setBusy(true);
    try {
      const updated: RbacPermission = {
        ...pendingToggle.perm,
        [pendingToggle.field]: pendingToggle.nextValue,
      };
      await getClinicRepository().updateRbacPermission(requesterRole, updated);
      pushToast(
        `Izin ${MODULE_LABELS[updated.module_key]} untuk ${ROLE_LABELS[selectedRbacRole]} diperbarui.`,
        'success',
      );
      setPendingToggle(null);
      await onChanged();
      await refreshSession();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memperbarui RBAC.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const filterRoles: Array<'ALL' | UserRole> = isSuperuser
    ? ['ALL', 'admin', 'doctor', 'nurse', 'marketing', 'patient', 'superuser']
    : ['ALL', 'admin', 'doctor', 'nurse', 'marketing', 'patient'];

  const assignableRoles: UserRole[] = isSuperuser
    ? ['admin', 'doctor', 'nurse', 'marketing', 'patient', 'superuser']
    : ['admin', 'doctor', 'nurse', 'marketing', 'patient'];

  const showAccounts = activeSection === 'all' || activeSection === 'accounts';
  const showRbac = activeSection === 'all' || activeSection === 'rbac';

  return (
    <div className="space-y-8">
      {showAccounts && (
        <>
          {/* Quiet KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Total Akun
              </p>
              <p className="font-display text-3xl font-semibold text-ink-primary tabular-nums mt-1">
                {stats.total}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Akun Aktif
              </p>
              <p className="font-display text-3xl font-semibold text-ink-primary tabular-nums mt-1">
                {stats.active}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Staf Klinik
              </p>
              <p className="font-display text-3xl font-semibold text-ink-primary tabular-nums mt-1">
                {stats.staff}
              </p>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl p-4">
              <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                Akun Pasien
              </p>
              <p className="font-display text-3xl font-semibold text-ink-primary tabular-nums mt-1">
                {stats.patients}
              </p>
            </div>
          </div>

          {/* Section 1: CRUD Akun Pengguna */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Users className="h-4 w-4 text-accent" strokeWidth={1.75} />
                <h2 className="font-display text-xl font-semibold text-ink-primary">
                  Daftar Akun User
                </h2>
              </div>

              <div className="inline-flex flex-wrap rounded-xl bg-surface border border-hairline p-1 gap-0.5">
                {filterRoles.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150',
                      roleFilter === r
                        ? 'bg-accent text-accent-ink'
                        : 'text-ink-secondary hover:text-ink-primary',
                    )}
                  >
                    {r === 'ALL' ? 'Semua' : ROLE_LABELS[r]}
                  </button>
                ))}
              </div>
            </div>

            <DataTable
              data={filteredAccounts}
              keyExtractor={(u) => u.id}
              searchPlaceholder="Cari nama, username, email, no. HP, atau role..."
              searchMatcher={(u, q) =>
                u.full_name.toLowerCase().includes(q) ||
                (u.username ?? '').toLowerCase().includes(q) ||
                u.email.toLowerCase().includes(q) ||
                (u.phone ?? '').toLowerCase().includes(q) ||
                (u.address ?? '').toLowerCase().includes(q) ||
                ROLE_LABELS[u.role].toLowerCase().includes(q)
              }
              toolbarExtra={
                canManageAccounts ? (
                  <Button size="sm" onClick={() => openForm()}>
                    <Plus className="h-3.5 w-3.5" />
                    <span>Tambah User</span>
                  </Button>
                ) : null
              }
              columns={[
                {
                  key: 'user',
                  header: 'Nama, Username & Kontak',
                  render: (u) => (
                    <div>
                      <p className="font-semibold text-ink-primary">
                        {u.full_name}
                        {u.id === currentUserId && (
                          <span className="ml-2 text-[10px] font-medium text-accent">
                            (Anda)
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {u.username ? `@${u.username} • ` : ''}
                        {u.email}
                        {u.phone ? ` • ${u.phone}` : ''}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'address',
                  header: 'Alamat',
                  render: (u) => (
                    <span className="text-xs text-ink-secondary line-clamp-2 max-w-[240px]">
                      {u.address || '-'}
                    </span>
                  ),
                },
                {
                  key: 'role',
                  header: 'Peran & Modul',
                  render: (u) => (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={u.role === 'superuser' ? 'accent' : 'neutral'}>
                        {ROLE_LABELS[u.role]}
                      </Badge>
                      <span className="text-[11px] text-ink-muted tabular-nums">
                        {roleModuleAccessCount.get(u.role) ?? 0} modul
                      </span>
                    </div>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (u) => (
                    <Badge tone={u.is_active ? 'success' : 'danger'}>
                      {u.is_active ? 'Aktif' : 'Nonaktif'}
                    </Badge>
                  ),
                },
                {
                  key: 'actions',
                  header: 'Aksi',
                  align: 'right',
                  render: (u) => {
                    const locked = !isSuperuser && (u.role === 'superuser' || u.is_hidden);
                    return (
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Atur RBAC Role Ini"
                          onClick={() => focusRoleRbac(u.role)}
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-accent" />
                        </Button>
                        {canManageAccounts && !locked && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              aria-label={`Edit ${u.full_name}`}
                              onClick={() => openForm(u)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={u.id === currentUserId}
                              aria-label={`Hapus ${u.full_name}`}
                              onClick={() => setDeleteTarget(u)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                            </Button>
                          </>
                        )}
                      </div>
                    );
                  },
                },
              ]}
            />
          </div>
        </>
      )}

      {showRbac && (
        <div ref={rbacSectionRef} className="space-y-4 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 text-accent" strokeWidth={1.75} />
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-xl font-semibold text-ink-primary">
                    Matriks Hak Akses RBAC
                  </h2>
                  {!canEditSelectedRbacRole && (
                    <Badge tone="neutral">
                      <Lock className="h-3 w-3" />
                      <span>Hanya Superuser</span>
                    </Badge>
                  )}
                </div>
              </div>

            <div className="inline-flex flex-wrap rounded-xl bg-surface border border-hairline p-1">
              {EDITABLE_RBAC_ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSelectedRbacRole(r)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150',
                    selectedRbacRole === r
                      ? 'bg-accent text-accent-ink'
                      : 'text-ink-secondary hover:text-ink-primary',
                  )}
                >
                  {ROLE_LABELS[r]}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-surface border border-hairline rounded-2xl overflow-x-auto luxury-scroll">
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
                          disabled={!canEditSelectedRbacRole}
                          checked={perm[field]}
                          onChange={(e) =>
                            setPendingToggle({
                              perm,
                              field,
                              nextValue: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-hairline text-accent focus:ring-accent cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Akun User' : 'Tambah Akun User'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => setConfirmSave(true)}>Simpan Akun</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Nama Lengkap" htmlFor="acc-name" required>
              <TextInput
                id="acc-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="dr. Aurelia Putri"
              />
            </Field>
            <Field label="Username" htmlFor="acc-username" required>
              <TextInput
                id="acc-username"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                placeholder="aurelia.putri"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Alamat Email" htmlFor="acc-email" required>
              <TextInput
                id="acc-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@blossome.clinic"
              />
            </Field>
            <Field label="No. HP / WhatsApp" htmlFor="acc-phone">
              <TextInput
                id="acc-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812xxxxxxxx"
              />
            </Field>
          </div>

          <Field label="Alamat Lengkap" htmlFor="acc-address" required>
            <TextareaInput
              id="acc-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Jl. Dharmawangsa Raya No. 18, Jakarta Selatan"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field label="Peran (Role)" htmlFor="acc-role" required>
              <SelectInput
                id="acc-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
              >
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </SelectInput>
            </Field>

            <Field
              label={editing ? 'Password Baru (Opsional)' : 'Password Awal'}
              htmlFor="acc-password"
              required={!editing}
              hint="Min. 8 karakter, 1 huruf besar & 1 angka"
            >
              <TextInput
                id="acc-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={editing ? 'Kosongkan jika tidak diubah' : 'BlossomeUser2026!'}
              />
            </Field>
          </div>

          <div className="rounded-xl bg-subtle/60 border border-hairline px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
            <span className="text-ink-secondary">
              Hak akses aktif untuk peran{' '}
              <strong className="text-ink-primary">{ROLE_LABELS[role]}</strong>:
            </span>
            <Badge tone="accent">
              {roleModuleAccessCount.get(role) ?? 0} / {MODULE_KEYS.length} modul
            </Badge>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-hairline text-accent focus:ring-accent"
            />
            <span>Akun Aktif (dapat login ke sistem)</span>
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSave}
        title={editing ? 'Simpan Perubahan Akun?' : 'Buat Akun User Baru?'}
        summary={[
          { label: 'Nama', value: fullName || '-' },
          { label: 'Username', value: username || '-' },
          { label: 'Email', value: email || '-' },
          { label: 'No. HP', value: phone || '-' },
          { label: 'Peran', value: ROLE_LABELS[role] },
          { label: 'Status', value: isActive ? 'Aktif' : 'Nonaktif' },
        ]}
        loading={busy}
        onConfirm={handleSaveAccount}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Akun User?"
        description={`Akun ${deleteTarget?.full_name ?? ''} (${deleteTarget?.email ?? ''}) akan dihapus permanen.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDeleteAccount}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingToggle)}
        title="Ubah Izin RBAC?"
        summary={
          pendingToggle
            ? [
                { label: 'Role', value: ROLE_LABELS[selectedRbacRole] },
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
        onConfirm={confirmRbacUpdate}
        onCancel={() => setPendingToggle(null)}
      />
    </div>
  );
}
