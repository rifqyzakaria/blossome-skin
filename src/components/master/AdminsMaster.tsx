'use client';

import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { AdminInputSchema, type AdminDetail } from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable } from '@/components/ui/DataTable';
import { Field, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

interface AdminsMasterProps {
  admins: AdminDetail[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onChanged: () => Promise<void>;
}

export function AdminsMaster({
  admins,
  canCreate,
  canUpdate,
  canDelete,
  onChanged,
}: AdminsMasterProps) {
  const { pushToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminDetail | null>(null);
  const [fullName, setFullName] = useState('');
  const [position, setPosition] = useState('');
  const [shift, setShift] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [confirmSave, setConfirmSave] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminDetail | null>(null);
  const [busy, setBusy] = useState(false);

  const openForm = (adm?: AdminDetail) => {
    setEditing(adm ?? null);
    setFullName(adm?.full_name ?? '');
    setPosition(adm?.position ?? '');
    setShift(adm?.shift ?? 'Pagi (08:30 - 16:30 WIB)');
    setPhone(adm?.phone ?? '');
    setEmail(adm?.email ?? '');
    setIsActive(adm?.is_active ?? true);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const parsed = AdminInputSchema.safeParse({
      full_name: fullName.trim(),
      position: position.trim(),
      shift: shift.trim(),
      phone: phone.trim(),
      email: email.trim(),
      is_active: isActive,
    });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message ?? 'Data admin tidak valid.', 'error');
      setConfirmSave(false);
      return;
    }
    setBusy(true);
    try {
      await getClinicRepository().saveAdmin(parsed.data, editing?.id);
      pushToast(
        editing ? 'Biodata admin diperbarui.' : 'Admin baru ditambahkan.',
        'success',
      );
      setConfirmSave(false);
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan admin.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await getClinicRepository().deleteAdmin(deleteTarget.id);
      pushToast('Data admin dihapus.', 'success');
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menghapus admin.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <DataTable
        data={admins}
        keyExtractor={(a) => a.id}
        searchPlaceholder="Cari nama admin atau jabatan..."
        searchMatcher={(a, q) =>
          a.full_name.toLowerCase().includes(q) ||
          a.position.toLowerCase().includes(q)
        }
        toolbarExtra={
          canCreate ? (
            <Button size="sm" onClick={() => openForm()}>
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Admin</span>
            </Button>
          ) : null
        }
        columns={[
          {
            key: 'name',
            header: 'Nama Admin',
            render: (a) => (
              <div>
                <p className="font-semibold">{a.full_name}</p>
                <p className="text-[11px] text-ink-muted">{a.position}</p>
              </div>
            ),
          },
          {
            key: 'shift',
            header: 'Shift Kerja',
            render: (a) => <span className="text-xs">{a.shift}</span>,
          },
          {
            key: 'contact',
            header: 'Kontak',
            render: (a) => (
              <div className="text-xs">
                <p>{a.phone}</p>
                <p className="text-ink-muted">{a.email}</p>
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (a) => (
              <Badge tone={a.is_active ? 'success' : 'danger'}>
                {a.is_active ? 'Aktif' : 'Nonaktif'}
              </Badge>
            ),
          },
          {
            key: 'actions',
            header: 'Aksi',
            align: 'right',
            render: (a) => (
              <div className="inline-flex items-center gap-1.5">
                {canUpdate && (
                  <Button size="sm" variant="secondary" onClick={() => openForm(a)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
                {canDelete && (
                  <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(a)}>
                    <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Biodata Admin' : 'Tambah Admin Baru'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => setConfirmSave(true)}>Simpan Biodata</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nama Lengkap" required>
            <TextInput value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Field label="Jabatan" required>
            <TextInput value={position} onChange={(e) => setPosition(e.target.value)} />
          </Field>
          <Field label="Shift Kerja" required>
            <TextInput value={shift} onChange={(e) => setShift(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Telepon" required>
              <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <Field label="Email" required>
              <TextInput
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
          </div>
          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span>Status Aktif</span>
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSave}
        title={editing ? 'Simpan Perubahan Admin?' : 'Tambah Admin Baru?'}
        description="Perubahan profil staf manajemen klinik akan disimpan."
        loading={busy}
        onConfirm={handleSave}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Data Admin?"
        description={`Admin ${deleteTarget?.full_name ?? ''} akan dihapus.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
