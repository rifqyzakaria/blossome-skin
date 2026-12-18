'use client';

import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { MarketingInputSchema, type MarketingDetail } from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { formatIDR } from '@/lib/utils/currency';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DataTable } from '@/components/ui/DataTable';
import { Field, TextareaInput, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

interface MarketersMasterProps {
  marketers: MarketingDetail[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onChanged: () => Promise<void>;
}

export function MarketersMaster({
  marketers,
  canCreate,
  canUpdate,
  canDelete,
  onChanged,
}: MarketersMasterProps) {
  const { pushToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MarketingDetail | null>(null);

  const [fullName, setFullName] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [defaultFee, setDefaultFee] = useState<number>(100000);
  const [isActive, setIsActive] = useState(true);

  const [confirmSave, setConfirmSave] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MarketingDetail | null>(null);
  const [busy, setBusy] = useState(false);

  const openForm = (mkt?: MarketingDetail) => {
    setEditing(mkt ?? null);
    setFullName(mkt?.full_name ?? '');
    setReferralCode(
      mkt?.referral_code ?? `MKT-${String(marketers.length + 1).padStart(3, '0')}`,
    );
    setPhone(mkt?.phone ?? '');
    setEmail(mkt?.email ?? '');
    setAddress(mkt?.address ?? '');
    setDefaultFee(mkt?.default_patient_fee ?? 100000);
    setIsActive(mkt?.is_active ?? true);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const parsed = MarketingInputSchema.safeParse({
      full_name: fullName.trim(),
      referral_code: referralCode.trim().toUpperCase(),
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
      default_patient_fee: defaultFee,
      is_active: isActive,
    });
    if (!parsed.success) {
      pushToast(
        parsed.error.issues[0]?.message ?? 'Data marketing tidak valid.',
        'error',
      );
      setConfirmSave(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveMarketer(parsed.data, editing?.id);
      pushToast(
        editing ? 'Data marketing diperbarui.' : 'Marketing baru ditambahkan.',
        'success',
      );
      setConfirmSave(false);
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menyimpan data marketing.',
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
      await getClinicRepository().deleteMarketer(deleteTarget.id);
      pushToast('Data marketing dihapus.', 'success');
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menghapus data marketing.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <DataTable
        data={marketers}
        keyExtractor={(m) => m.id}
        searchPlaceholder="Cari nama, kode referral, atau telepon..."
        searchMatcher={(m, q) =>
          m.full_name.toLowerCase().includes(q) ||
          m.referral_code.toLowerCase().includes(q) ||
          m.phone.toLowerCase().includes(q)
        }
        toolbarExtra={
          canCreate ? (
            <Button size="sm" onClick={() => openForm()}>
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Marketing</span>
            </Button>
          ) : null
        }
        columns={[
          {
            key: 'name',
            header: 'Nama & Kode Referral',
            render: (m) => (
              <div>
                <p className="font-semibold text-ink-primary">{m.full_name}</p>
                <p className="text-[11px] font-mono text-ink-muted">{m.referral_code}</p>
              </div>
            ),
          },
          {
            key: 'contact',
            header: 'Kontak',
            render: (m) => (
              <div className="text-xs">
                <p className="tabular-nums">{m.phone}</p>
                <p className="text-ink-muted">{m.email || '-'}</p>
              </div>
            ),
          },
          {
            key: 'fee',
            header: 'Fee per Pasien',
            align: 'right',
            render: (m) => (
              <span className="text-xs font-semibold tabular-nums text-accent">
                {formatIDR(m.default_patient_fee)}
              </span>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (m) => (
              <Badge tone={m.is_active ? 'success' : 'danger'}>
                {m.is_active ? 'Aktif' : 'Nonaktif'}
              </Badge>
            ),
          },
          {
            key: 'actions',
            header: 'Aksi',
            align: 'right',
            render: (m) => (
              <div className="inline-flex items-center gap-1.5">
                {canUpdate && (
                  <Button size="sm" variant="secondary" onClick={() => openForm(m)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
                {canDelete && (
                  <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(m)}>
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
        title={editing ? 'Edit Data Marketing' : 'Tambah Marketing Baru'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => setConfirmSave(true)}>Simpan</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nama Lengkap" required>
            <TextInput
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Dinda Lestari"
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Kode Referral" required>
              <TextInput
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                placeholder="MKT-001"
              />
            </Field>
            <Field label="Fee per Pasien Closed Bill (IDR)" required>
              <CurrencyInput value={defaultFee} onChange={setDefaultFee} />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="No. HP / WhatsApp" required>
              <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <Field label="Email">
              <TextInput
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="marketing@blossome.clinic"
              />
            </Field>
          </div>
          <Field label="Alamat">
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
            <span>Aktif</span>
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSave}
        title={editing ? 'Simpan Perubahan?' : 'Tambah Marketing?'}
        loading={busy}
        onConfirm={handleSave}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Data Marketing?"
        description={`Hapus "${deleteTarget?.full_name ?? ''}" dari master marketing?`}
        variant="danger"
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
