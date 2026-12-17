'use client';

import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { DoctorInputSchema, type DoctorDetail } from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable } from '@/components/ui/DataTable';
import { Field, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

interface DoctorsMasterProps {
  doctors: DoctorDetail[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onChanged: () => Promise<void>;
}

export function DoctorsMaster({
  doctors,
  canCreate,
  canUpdate,
  canDelete,
  onChanged,
}: DoctorsMasterProps) {
  const { pushToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DoctorDetail | null>(null);
  const [fullName, setFullName] = useState('');
  const [title, setTitle] = useState('');
  const [strNumber, setStrNumber] = useState('');
  const [sipNumber, setSipNumber] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [competencies, setCompetencies] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [confirmSave, setConfirmSave] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DoctorDetail | null>(null);
  const [busy, setBusy] = useState(false);

  const openForm = (doc?: DoctorDetail) => {
    setEditing(doc ?? null);
    setFullName(doc?.full_name ?? '');
    setTitle(doc?.title ?? '');
    setStrNumber(doc?.str_number ?? '');
    setSipNumber(doc?.sip_number ?? '');
    setSpecialization(doc?.specialization ?? '');
    setCompetencies(doc?.competencies.join(', ') ?? '');
    setPhone(doc?.phone ?? '');
    setEmail(doc?.email ?? '');
    setIsActive(doc?.is_active ?? true);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const parsed = DoctorInputSchema.safeParse({
      full_name: fullName.trim(),
      title: title.trim() || null,
      str_number: strNumber.trim(),
      sip_number: sipNumber.trim(),
      specialization: specialization.trim(),
      competencies: competencies
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      phone: phone.trim(),
      email: email.trim(),
      is_active: isActive,
    });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message ?? 'Data dokter tidak valid.', 'error');
      setConfirmSave(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveDoctor(parsed.data, editing?.id);
      pushToast(
        editing ? 'Biodata dokter diperbarui.' : 'Dokter baru ditambahkan.',
        'success',
      );
      setConfirmSave(false);
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menyimpan data dokter.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await getClinicRepository().deleteDoctor(deleteTarget.id);
      pushToast('Data dokter dihapus.', 'success');
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menghapus dokter.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <DataTable
        data={doctors}
        keyExtractor={(d) => d.id}
        searchPlaceholder="Cari nama dokter, STR, atau spesialisasi..."
        searchMatcher={(d, q) =>
          d.full_name.toLowerCase().includes(q) ||
          d.str_number.toLowerCase().includes(q) ||
          d.specialization.toLowerCase().includes(q)
        }
        toolbarExtra={
          canCreate ? (
            <Button size="sm" onClick={() => openForm()}>
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Dokter</span>
            </Button>
          ) : null
        }
        columns={[
          {
            key: 'name',
            header: 'Dokter',
            render: (d) => (
              <div>
                <p className="font-semibold">{d.full_name}</p>
                <p className="text-[11px] text-ink-muted">{d.specialization}</p>
              </div>
            ),
          },
          {
            key: 'license',
            header: 'STR / SIP',
            render: (d) => (
              <div className="text-xs tabular-nums">
                <p>STR: {d.str_number}</p>
                <p className="text-ink-muted">SIP: {d.sip_number}</p>
              </div>
            ),
          },
          {
            key: 'contact',
            header: 'Kontak',
            render: (d) => (
              <div className="text-xs">
                <p>{d.phone}</p>
                <p className="text-ink-muted">{d.email}</p>
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (d) => (
              <Badge tone={d.is_active ? 'success' : 'danger'}>
                {d.is_active ? 'Aktif' : 'Nonaktif'}
              </Badge>
            ),
          },
          {
            key: 'actions',
            header: 'Aksi',
            align: 'right',
            render: (d) => (
              <div className="inline-flex items-center gap-1.5">
                {canUpdate && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => openForm(d)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
                {canDelete && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleteTarget(d)}
                  >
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
        title={editing ? 'Edit Biodata Dokter' : 'Tambah Biodata Dokter'}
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
          <Field label="Nama Lengkap & Gelar" required>
            <TextInput
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="dr. Clarissa Wijaya, Sp.D.V.E"
            />
          </Field>
          <Field label="Jabatan / Gelar Klinis">
            <TextInput
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Spesialis Dermatologi & Estetika"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="No. STR" required>
              <TextInput
                value={strNumber}
                onChange={(e) => setStrNumber(e.target.value)}
              />
            </Field>
            <Field label="No. SIP" required>
              <TextInput
                value={sipNumber}
                onChange={(e) => setSipNumber(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Spesialisasi" required>
            <TextInput
              value={specialization}
              onChange={(e) => setSpecialization(e.target.value)}
            />
          </Field>
          <Field label="Kompetensi Treatment (pisahkan koma)">
            <TextInput
              value={competencies}
              onChange={(e) => setCompetencies(e.target.value)}
              placeholder="Injection, Microneedle, Peeling"
            />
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
            <span>Dokter Aktif Praktik</span>
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSave}
        title={editing ? 'Simpan Perubahan Dokter?' : 'Tambah Dokter Baru?'}
        description="Pastikan nomor STR, SIP, dan kontak dokter sudah terverifikasi."
        loading={busy}
        onConfirm={handleSave}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Data Dokter?"
        description={`Dokter ${deleteTarget?.full_name ?? ''} akan dihapus dari master data klinik.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
