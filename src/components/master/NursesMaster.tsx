'use client';

import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { NurseInputSchema, type NurseDetail } from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable } from '@/components/ui/DataTable';
import { Field, TextareaInput, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

interface NursesMasterProps {
  nurses: NurseDetail[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onChanged: () => Promise<void>;
}

export function NursesMaster({
  nurses,
  canCreate,
  canUpdate,
  canDelete,
  onChanged,
}: NursesMasterProps) {
  const { pushToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<NurseDetail | null>(null);
  const [fullName, setFullName] = useState('');
  const [strNumber, setStrNumber] = useState('');
  const [shift, setShift] = useState('Pagi (08:30 - 16:30 WIB)');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [confirmSave, setConfirmSave] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<NurseDetail | null>(null);
  const [busy, setBusy] = useState(false);

  const openForm = (nurse?: NurseDetail) => {
    setEditing(nurse ?? null);
    setFullName(nurse?.full_name ?? '');
    setStrNumber(nurse?.str_number ?? '');
    setShift(nurse?.shift ?? 'Pagi (08:30 - 16:30 WIB)');
    setPhone(nurse?.phone ?? '');
    setEmail(nurse?.email ?? '');
    setAddress(nurse?.address ?? '');
    setIsActive(nurse?.is_active ?? true);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const parsed = NurseInputSchema.safeParse({
      full_name: fullName.trim(),
      str_number: strNumber.trim(),
      shift: shift.trim(),
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
      is_active: isActive,
    });
    if (!parsed.success) {
      pushToast(
        parsed.error.issues[0]?.message ?? 'Data perawat tidak valid.',
        'error',
      );
      setConfirmSave(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveNurse(parsed.data, editing?.id);
      pushToast(
        editing ? 'Data perawat diperbarui.' : 'Perawat baru ditambahkan.',
        'success',
      );
      setConfirmSave(false);
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan perawat.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await getClinicRepository().deleteNurse(deleteTarget.id);
      pushToast('Data perawat dihapus.', 'success');
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menghapus perawat.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <DataTable
        data={nurses}
        keyExtractor={(n) => n.id}
        searchPlaceholder="Cari nama perawat, No. STR, atau shift..."
        searchMatcher={(n, q) =>
          n.full_name.toLowerCase().includes(q) ||
          n.str_number.toLowerCase().includes(q) ||
          n.shift.toLowerCase().includes(q)
        }
        toolbarExtra={
          canCreate ? (
            <Button size="sm" onClick={() => openForm()}>
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Perawat</span>
            </Button>
          ) : null
        }
        columns={[
          {
            key: 'name',
            header: 'Nama Perawat',
            render: (n) => (
              <div>
                <p className="font-semibold text-ink-primary">{n.full_name}</p>
                <p className="text-[11px] text-ink-muted">STR: {n.str_number}</p>
              </div>
            ),
          },
          {
            key: 'shift',
            header: 'Shift Kerja',
            render: (n) => <span className="text-xs">{n.shift}</span>,
          },
          {
            key: 'contact',
            header: 'Kontak',
            render: (n) => (
              <div className="text-xs">
                <p>{n.phone}</p>
                <p className="text-ink-muted">{n.email || '-'}</p>
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (n) => (
              <Badge tone={n.is_active ? 'success' : 'danger'}>
                {n.is_active ? 'Aktif' : 'Nonaktif'}
              </Badge>
            ),
          },
          {
            key: 'actions',
            header: 'Aksi',
            align: 'right',
            render: (n) => (
              <div className="inline-flex items-center gap-1.5">
                {canUpdate && (
                  <Button size="sm" variant="secondary" onClick={() => openForm(n)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
                {canDelete && (
                  <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(n)}>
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
        title={editing ? 'Edit Data Perawat' : 'Tambah Perawat Baru'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => setConfirmSave(true)}>Simpan Data Perawat</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nama Lengkap Perawat (Beserta Gelar)" required>
            <TextInput
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ns. Salsabila Rahma, S.Kep"
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="No. STR Perawat" required>
              <TextInput
                value={strNumber}
                onChange={(e) => setStrNumber(e.target.value)}
                placeholder="12.02.5.2.21.4109221"
              />
            </Field>
            <Field label="Shift Kerja" required>
              <TextInput
                value={shift}
                onChange={(e) => setShift(e.target.value)}
                placeholder="Pagi (08:30 - 16:30 WIB)"
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="No. Telepon / WA" required>
              <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <Field label="Email (Opsional)">
              <TextInput
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="perawat@blossome.clinic"
              />
            </Field>
          </div>
          <Field label="Alamat Domisili">
            <TextareaInput
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              rows={2}
            />
          </Field>
          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span>Perawat Aktif</span>
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSave}
        title={editing ? 'Simpan Perubahan Data Perawat?' : 'Tambah Perawat Baru?'}
        description="Perawat aktif dapat dipilih sebagai pendamping tindakan di Transaksi serta dihitung di Fee Karyawan."
        loading={busy}
        onConfirm={handleSave}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Data Perawat?"
        description={`Data "${deleteTarget?.full_name ?? ''}" akan dihapus dari master perawat.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
