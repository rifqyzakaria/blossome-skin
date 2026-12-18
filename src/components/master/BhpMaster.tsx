'use client';

import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  BHP_UNITS,
  BhpInputSchema,
  type BhpItem,
  type BhpUnit,
} from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { formatIDR } from '@/lib/utils/currency';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DataTable } from '@/components/ui/DataTable';
import { Field, SelectInput, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

interface BhpMasterProps {
  bhpItems: BhpItem[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canReadCost?: boolean;
  canEditCost?: boolean;
  onChanged: () => Promise<void>;
}

export function BhpMaster({
  bhpItems,
  canCreate,
  canUpdate,
  canDelete,
  canReadCost = true,
  canEditCost = true,
  onChanged,
}: BhpMasterProps) {
  const { pushToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BhpItem | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<BhpUnit>('pcs');
  const [unitCost, setUnitCost] = useState(0);
  const [sellPrice, setSellPrice] = useState(0);
  const [stockQty, setStockQty] = useState(0);
  const [minStock, setMinStock] = useState(10);
  const [isActive, setIsActive] = useState(true);

  const [confirmSave, setConfirmSave] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BhpItem | null>(null);
  const [busy, setBusy] = useState(false);

  const openForm = (bhp?: BhpItem) => {
    setEditing(bhp ?? null);
    setCode(bhp?.code ?? '');
    setName(bhp?.name ?? '');
    setUnit(bhp?.unit ?? 'pcs');
    setUnitCost(bhp?.unit_cost ?? 0);
    setSellPrice(bhp?.sell_price ?? 0);
    setStockQty(bhp?.stock_qty ?? 0);
    setMinStock(bhp?.min_stock ?? 10);
    setIsActive(bhp?.is_active ?? true);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const parsed = BhpInputSchema.safeParse({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      unit,
      unit_cost: canEditCost ? unitCost : (editing?.unit_cost ?? 0),
      sell_price: sellPrice,
      stock_qty: stockQty,
      min_stock: minStock,
      is_active: isActive,
    });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message ?? 'Data BHP tidak valid.', 'error');
      setConfirmSave(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveBhpItem(parsed.data, editing?.id);
      pushToast(
        editing ? 'Item BHP diperbarui.' : 'Item BHP baru ditambahkan.',
        'success',
      );
      setConfirmSave(false);
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan BHP.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await getClinicRepository().deleteBhpItem(deleteTarget.id);
      pushToast('Item BHP dihapus.', 'success');
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menghapus BHP.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <DataTable
        data={bhpItems}
        keyExtractor={(b) => b.id}
        searchPlaceholder="Cari kode atau nama bahan habis pakai..."
        searchMatcher={(b, q) =>
          b.code.toLowerCase().includes(q) || b.name.toLowerCase().includes(q)
        }
        toolbarExtra={
          canCreate ? (
            <Button size="sm" onClick={() => openForm()}>
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah BHP</span>
            </Button>
          ) : null
        }
        columns={[
          {
            key: 'code',
            header: 'Kode',
            render: (b) => <span className="font-mono text-xs">{b.code}</span>,
          },
          {
            key: 'name',
            header: 'Nama Bahan Habis Pakai',
            render: (b) => <span className="font-semibold">{b.name}</span>,
          },
          {
            key: 'unit',
            header: 'Satuan',
            render: (b) => <Badge tone="neutral">{b.unit}</Badge>,
          },
          ...(canReadCost
            ? [
                {
                  key: 'cost',
                  header: 'Harga Modal / Unit',
                  align: 'right' as const,
                  render: (b: BhpItem) => (
                    <span className="text-xs text-ink-secondary tabular-nums">
                      {formatIDR(b.unit_cost)}
                    </span>
                  ),
                },
              ]
            : []),
          {
            key: 'sell',
            header: 'Harga Jual / Unit',
            align: 'right',
            render: (b) => (
              <div className="text-right">
                <span className="font-semibold tabular-nums">
                  {formatIDR(b.sell_price ?? 0)}
                </span>
                {canReadCost && (b.sell_price ?? 0) > 0 && (
                  <p className="text-[10px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                    Selisih {formatIDR((b.sell_price ?? 0) - b.unit_cost)}
                  </p>
                )}
              </div>
            ),
          },
          {
            key: 'stock',
            header: 'Stok Gudang',
            align: 'right',
            render: (b) => {
              const min = b.min_stock ?? 10;
              const tone = b.stock_qty <= 0 ? 'danger' : b.stock_qty <= min ? 'warning' : 'success';
              return (
                <div className="inline-flex flex-col items-end gap-0.5">
                  <Badge tone={tone}>
                    {b.stock_qty} {b.unit}
                  </Badge>
                  <span className="text-[10px] text-ink-muted tabular-nums">
                    min: {min}
                  </span>
                </div>
              );
            },
          },
          {
            key: 'actions',
            header: 'Aksi',
            align: 'right',
            render: (b) => (
              <div className="inline-flex items-center gap-1.5">
                {canUpdate && (
                  <Button size="sm" variant="secondary" onClick={() => openForm(b)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
                {canDelete && (
                  <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(b)}>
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
        title={editing ? 'Edit Master BHP' : 'Tambah Master BHP Baru'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => setConfirmSave(true)}>Simpan BHP</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Kode BHP" required>
              <TextInput value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Field label="Satuan Pakai" required>
              <SelectInput
                value={unit}
                onChange={(e) => setUnit(e.target.value as BhpUnit)}
              >
                {BHP_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </SelectInput>
            </Field>
          </div>
          <Field label="Nama Bahan Habis Pakai" required>
            <TextInput value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {canEditCost && (
              <Field label="Harga Modal / Satuan (IDR)" required>
                <CurrencyInput value={unitCost} onChange={setUnitCost} />
              </Field>
            )}
            <Field label="Harga Jual / Satuan (IDR)">
              <CurrencyInput value={sellPrice} onChange={setSellPrice} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Stok Gudang" required>
              <TextInput
                type="number"
                min={0}
                value={stockQty}
                onChange={(e) => setStockQty(Number(e.target.value))}
              />
            </Field>
            <Field label="Stok Minimum" required>
              <TextInput
                type="number"
                min={0}
                value={minStock}
                onChange={(e) => setMinStock(Number(e.target.value))}
              />
            </Field>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSave}
        title={editing ? 'Simpan Perubahan BHP?' : 'Tambah Item BHP?'}
        loading={busy}
        onConfirm={handleSave}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Item BHP?"
        description={`Item BHP "${deleteTarget?.name ?? ''}" akan dihapus dari gudang master.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
