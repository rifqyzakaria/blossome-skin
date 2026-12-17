'use client';

import React, { useState } from 'react';
import { Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import {
  AdditionalFeeInputSchema,
  type AdditionalFeeType,
} from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { formatIDR } from '@/lib/utils/currency';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { Field, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

interface FeeTypeManagerProps {
  fees: AdditionalFeeType[];
  canManage?: boolean;
  canReadCost?: boolean;
  canEditCost?: boolean;
  onChanged: () => Promise<void>;
}

export function FeeTypeManager({
  fees,
  canManage = true,
  canReadCost = true,
  canEditCost = true,
  onChanged,
}: FeeTypeManagerProps) {
  const { pushToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdditionalFeeType | null>(null);
  const [name, setName] = useState('');
  const [costPrice, setCostPrice] = useState(0);
  const [defaultAmount, setDefaultAmount] = useState(0);
  const [isActive, setIsActive] = useState(true);

  const [confirmSave, setConfirmSave] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdditionalFeeType | null>(null);
  const [busy, setBusy] = useState(false);

  const openForm = (fee?: AdditionalFeeType) => {
    setEditing(fee ?? null);
    setName(fee?.name ?? '');
    setCostPrice(fee?.cost_price ?? 0);
    setDefaultAmount(fee?.default_amount ?? 0);
    setIsActive(fee?.is_active ?? true);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const parsed = AdditionalFeeInputSchema.safeParse({
      name: name.trim(),
      cost_price: canEditCost ? costPrice : (editing?.cost_price ?? 0),
      default_amount: defaultAmount,
      is_active: isActive,
    });
    if (!parsed.success) {
      pushToast(
        parsed.error.issues[0]?.message ?? 'Komponen biaya tidak valid.',
        'error',
      );
      setConfirmSave(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveAdditionalFeeType(
        'superuser',
        parsed.data,
        editing?.id,
      );
      pushToast('Komponen biaya tambahan berhasil disimpan.', 'success');
      setConfirmSave(false);
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menyimpan biaya tambahan.',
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
      await getClinicRepository().deleteAdditionalFeeType(
        'superuser',
        deleteTarget.id,
      );
      pushToast('Komponen biaya tambahan dihapus.', 'success');
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menghapus komponen biaya.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-accent" />
          <div>
            <h2 className="font-display text-xl font-semibold">
              Master Komponen Biaya Opsional (Superuser Only)
            </h2>
            <p className="text-xs text-ink-muted">
              Biaya tambahan seperti Transportasi atau Home Care yang dapat dipilih saat transaksi
            </p>
          </div>
        </div>
        {canManage && (
          <Button size="sm" onClick={() => openForm()}>
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Komponen Biaya</span>
          </Button>
        )}
      </div>

      <div className="bg-surface border border-hairline rounded-2xl divide-y divide-hairline overflow-hidden">
        {fees.map((fee) => (
          <div
            key={fee.id}
            className="px-5 py-4 flex items-center justify-between gap-4 text-sm"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold">{fee.name}</span>
                <Badge tone={fee.is_active ? 'success' : 'danger'}>
                  {fee.is_active ? 'Aktif' : 'Nonaktif'}
                </Badge>
              </div>
              <p className="text-xs text-ink-muted tabular-nums mt-0.5">
                {canReadCost
                  ? `Modal: ${formatIDR(fee.cost_price ?? 0)} • Harga Jual: ${formatIDR(fee.default_amount)}`
                  : `Nominal default: ${formatIDR(fee.default_amount)}`}
              </p>
            </div>
            {canManage && (
              <div className="inline-flex items-center gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => openForm(fee)}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(fee)}>
                  <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Komponen Biaya' : 'Tambah Komponen Biaya'}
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
          <Field label="Nama Komponen Biaya" required>
            <TextInput
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Transportasi"
            />
          </Field>
          <div className={canEditCost ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
            {canEditCost && (
              <Field label="Harga Modal / Biaya Riil (IDR)">
                <CurrencyInput value={costPrice} onChange={setCostPrice} />
              </Field>
            )}
            <Field label="Harga Jual / Nominal Default (IDR)" required>
              <CurrencyInput value={defaultAmount} onChange={setDefaultAmount} />
            </Field>
          </div>
          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span>Aktif di Transaksi</span>
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSave}
        title="Simpan Komponen Biaya Opsional?"
        description="Komponen biaya ini akan muncul di modul Transaksi untuk Admin dan Dokter."
        loading={busy}
        onConfirm={handleSave}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Komponen Biaya?"
        description={`Komponen "${deleteTarget?.name ?? ''}" akan dihapus dari daftar master.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
