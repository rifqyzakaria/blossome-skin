'use client';

import React, { useState } from 'react';
import { Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import { PatientInputSchema, type MarketingDetail, type PatientDetail } from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable } from '@/components/ui/DataTable';
import { Field, SelectInput, TextareaInput, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

interface PatientsMasterProps {
  patients: PatientDetail[];
  marketers?: MarketingDetail[];
  lockedMarketingId?: string | null;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onChanged: () => Promise<void>;
}

export function PatientsMaster({
  patients,
  marketers = [],
  lockedMarketingId = null,
  canCreate,
  canUpdate,
  canDelete,
  onChanged,
}: PatientsMasterProps) {
  const { pushToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<PatientDetail | null>(null);
  const [editing, setEditing] = useState<PatientDetail | null>(null);

  const [fullName, setFullName] = useState('');
  const [birthDate, setBirthDate] = useState('1995-01-01');
  const [gender, setGender] = useState<'L' | 'P'>('P');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [allergies, setAllergies] = useState('Tidak ada');
  const [skinType, setSkinType] = useState('Normal');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [referredMarketingId, setReferredMarketingId] = useState<string>('');
  const [isActive, setIsActive] = useState(true);

  const [confirmSave, setConfirmSave] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PatientDetail | null>(null);
  const [busy, setBusy] = useState(false);

  const marketerNameMap = new Map(marketers.map((m) => [m.id, m.full_name]));

  const openForm = (pat?: PatientDetail) => {
    setEditing(pat ?? null);
    setFullName(pat?.full_name ?? '');
    setBirthDate(pat?.birth_date ?? '1995-01-01');
    setGender(pat?.gender ?? 'P');
    setPhone(pat?.phone ?? '');
    setEmail(pat?.email ?? '');
    setAddress(pat?.address ?? '');
    setAllergies(pat?.allergies ?? 'Tidak ada');
    setSkinType(pat?.skin_type ?? 'Normal');
    setClinicalNotes(pat?.clinical_notes ?? '');
    setReferredMarketingId(
      lockedMarketingId ?? pat?.referred_by_marketing_id ?? '',
    );
    setIsActive(pat?.is_active ?? true);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const parsed = PatientInputSchema.safeParse({
      full_name: fullName.trim(),
      birth_date: birthDate,
      gender,
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
      allergies: allergies.trim() || 'Tidak ada',
      skin_type: skinType.trim() || 'Normal',
      clinical_notes: clinicalNotes.trim(),
      referred_by_marketing_id:
        lockedMarketingId ?? (referredMarketingId ? referredMarketingId : null),
      is_active: isActive,
      mr_number: editing?.mr_number,
    });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message ?? 'Data pasien tidak valid.', 'error');
      setConfirmSave(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().savePatient(parsed.data, editing?.id);
      pushToast(
        editing ? 'Rekam medis pasien diperbarui.' : 'Pasien baru terdaftar.',
        'success',
      );
      setConfirmSave(false);
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan pasien.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await getClinicRepository().deletePatient(deleteTarget.id);
      pushToast('Data pasien dihapus.', 'success');
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menghapus pasien.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <DataTable
        data={patients}
        keyExtractor={(p) => p.id}
        searchPlaceholder="Cari No. RM, nama pasien, atau telepon..."
        searchMatcher={(p, q) =>
          p.mr_number.toLowerCase().includes(q) ||
          p.full_name.toLowerCase().includes(q) ||
          p.phone.toLowerCase().includes(q)
        }
        toolbarExtra={
          canCreate ? (
            <Button size="sm" onClick={() => openForm()}>
              <Plus className="h-3.5 w-3.5" />
              <span>Registrasi Pasien</span>
            </Button>
          ) : null
        }
        columns={[
          {
            key: 'mr',
            header: 'No. RM',
            render: (p) => (
              <span className="font-mono text-xs font-semibold">{p.mr_number}</span>
            ),
          },
          {
            key: 'name',
            header: 'Pasien',
            render: (p) => (
              <div>
                <p className="font-semibold">{p.full_name}</p>
                <p className="text-[11px] text-ink-muted">
                  {p.gender === 'P' ? 'Perempuan' : 'Laki-laki'} • Lahir {p.birth_date}
                </p>
              </div>
            ),
          },
          {
            key: 'skin',
            header: 'Tipe Kulit & Alergi',
            render: (p) => (
              <div className="text-xs max-w-xs">
                <p className="font-medium">{p.skin_type}</p>
                <p className="text-ink-muted truncate">Alergi: {p.allergies}</p>
              </div>
            ),
          },
          {
            key: 'phone',
            header: 'Telepon / Referral',
            render: (p) => (
              <div className="text-xs">
                <p className="tabular-nums">{p.phone}</p>
                {p.referred_by_marketing_id && (
                  <p className="text-[11px] text-accent">
                    {marketerNameMap.get(p.referred_by_marketing_id) ?? 'Referral'}
                  </p>
                )}
              </div>
            ),
          },
          {
            key: 'actions',
            header: 'Aksi',
            align: 'right',
            render: (p) => (
              <div className="inline-flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDetailTarget(p)}
                >
                  <Eye className="h-3.5 w-3.5" />
                </Button>
                {canUpdate && (
                  <Button size="sm" variant="secondary" onClick={() => openForm(p)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
                {canDelete && (
                  <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(p)}>
                    <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />

      <Modal
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={detailTarget?.full_name ?? 'Detail Pasien'}
        subtitle={detailTarget ? `No. Rekam Medis: ${detailTarget.mr_number}` : ''}
        footer={
          <Button variant="secondary" onClick={() => setDetailTarget(null)}>
            Tutup
          </Button>
        }
      >
        {detailTarget && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-subtle/60 p-4 rounded-xl border border-hairline">
              <div>
                <p className="text-ink-muted">Tanggal Lahir / Gender</p>
                <p className="font-semibold mt-0.5">
                  {detailTarget.birth_date} ({detailTarget.gender})
                </p>
              </div>
              <div>
                <p className="text-ink-muted">Telepon / WA</p>
                <p className="font-semibold mt-0.5">{detailTarget.phone}</p>
              </div>
              <div>
                <p className="text-ink-muted">Tipe Kulit</p>
                <p className="font-semibold mt-0.5">{detailTarget.skin_type}</p>
              </div>
              <div>
                <p className="text-ink-muted">Status</p>
                <Badge tone={detailTarget.is_active ? 'success' : 'danger'}>
                  {detailTarget.is_active ? 'Aktif' : 'Nonaktif'}
                </Badge>
              </div>
            </div>
            <div>
              <p className="text-ink-muted">Alamat</p>
              <p className="font-medium mt-0.5">{detailTarget.address}</p>
            </div>
            <div>
              <p className="text-ink-muted">Riwayat Alergi</p>
              <p className="font-semibold text-amber-700 dark:text-amber-300 mt-0.5">
                {detailTarget.allergies}
              </p>
            </div>
            <div>
              <p className="text-ink-muted">Catatan Klinis</p>
              <p className="mt-0.5 leading-relaxed prose-justify">{detailTarget.clinical_notes || '-'}</p>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Biodata Pasien' : 'Registrasi Pasien Baru'}
        subtitle={editing ? `No. RM: ${editing.mr_number}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => setConfirmSave(true)}>Simpan Rekam Medis</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nama Lengkap" required>
            <TextInput value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tanggal Lahir" required>
              <TextInput
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
              />
            </Field>
            <Field label="Jenis Kelamin" required>
              <SelectInput
                value={gender}
                onChange={(e) => setGender(e.target.value as 'L' | 'P')}
              >
                <option value="P">Perempuan (P)</option>
                <option value="L">Laki-laki (L)</option>
              </SelectInput>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Telepon / WhatsApp" required>
              <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <Field label="Email">
              <TextInput
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Alamat Lengkap" required>
            <TextInput value={address} onChange={(e) => setAddress(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipe Kulit">
              <TextInput value={skinType} onChange={(e) => setSkinType(e.target.value)} />
            </Field>
            <Field label="Riwayat Alergi">
              <TextInput
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Catatan Klinis Dokter">
            <TextareaInput
              value={clinicalNotes}
              onChange={(e) => setClinicalNotes(e.target.value)}
            />
          </Field>
          {marketers.length > 0 && (
            <Field label="Marketing / Referral">
              <SelectInput
                value={lockedMarketingId ?? referredMarketingId}
                disabled={Boolean(lockedMarketingId)}
                onChange={(e) => setReferredMarketingId(e.target.value)}
              >
                <option value="">Tanpa Referral</option>
                {marketers
                  .filter((m) => m.is_active)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} ({m.referral_code})
                    </option>
                  ))}
              </SelectInput>
            </Field>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSave}
        title={editing ? 'Simpan Perubahan Pasien?' : 'Daftarkan Pasien Baru?'}
        loading={busy}
        onConfirm={handleSave}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Data Pasien?"
        description={`Pasien ${deleteTarget?.full_name ?? ''} (${deleteTarget?.mr_number ?? ''}) akan dihapus.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
