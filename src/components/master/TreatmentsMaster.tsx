'use client';

import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  INJECTION_SUB_CATEGORIES,
  TREATMENT_CATEGORIES,
  TreatmentInputSchema,
  type Treatment,
  type TreatmentCategoryItem,
} from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { formatIDR } from '@/lib/utils/currency';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DataTable } from '@/components/ui/DataTable';
import { Field, SelectInput, TextareaInput, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

interface TreatmentsMasterProps {
  treatments: Treatment[];
  treatmentCategories?: TreatmentCategoryItem[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canReadCost?: boolean;
  canEditCost?: boolean;
  onChanged: () => Promise<void>;
}

export function TreatmentsMaster({
  treatments,
  treatmentCategories,
  canCreate,
  canUpdate,
  canDelete,
  canReadCost = true,
  canEditCost = true,
  onChanged,
}: TreatmentsMasterProps) {
  const { pushToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Treatment | null>(null);

  const categoryChoices = React.useMemo(() => {
    if (treatmentCategories && treatmentCategories.length > 0) {
      return treatmentCategories
        .filter((c) => c.is_active)
        .map((c) => ({ name: c.name, subCategories: c.sub_categories }));
    }
    return TREATMENT_CATEGORIES.map((name) => ({
      name,
      subCategories: name === 'Injection' ? [...INJECTION_SUB_CATEGORIES] : [],
    }));
  }, [treatmentCategories]);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('Facial');
  const [subCategory, setSubCategory] = useState<string | null>(null);
  const [durationMinutes, setDurationMinutes] = useState<number>(30);
  const [costPrice, setCostPrice] = useState<number>(0);
  const [basePrice, setBasePrice] = useState<number>(0);
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [confirmSave, setConfirmSave] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Treatment | null>(null);
  const [busy, setBusy] = useState(false);

  const openForm = (trt?: Treatment) => {
    setEditing(trt ?? null);
    setCode(trt?.code ?? '');
    setName(trt?.name ?? '');
    setCategory(trt?.category ?? 'Facial');
    setSubCategory(trt?.sub_category ?? null);
    setDurationMinutes(trt?.duration_minutes ?? 30);
    setCostPrice(trt?.cost_price ?? 0);
    setBasePrice(trt?.base_price ?? 0);
    setDescription(trt?.description ?? '');
    setIsActive(trt?.is_active ?? true);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const parsed = TreatmentInputSchema.safeParse({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      category,
      sub_category: category === 'Injection' ? subCategory : null,
      duration_minutes: Number(durationMinutes),
      cost_price: canEditCost ? costPrice : (editing?.cost_price ?? 0),
      base_price: basePrice,
      description: description.trim(),
      is_active: isActive,
    });
    if (!parsed.success) {
      pushToast(
        parsed.error.issues[0]?.message ?? 'Data treatment tidak valid.',
        'error',
      );
      setConfirmSave(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveTreatment(parsed.data, editing?.id);
      pushToast(
        editing ? 'Data treatment diperbarui.' : 'Treatment baru ditambahkan.',
        'success',
      );
      setConfirmSave(false);
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menyimpan treatment.',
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
      await getClinicRepository().deleteTreatment(deleteTarget.id);
      pushToast('Treatment dihapus.', 'success');
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menghapus treatment.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <DataTable
        data={treatments}
        keyExtractor={(t) => t.id}
        searchPlaceholder="Cari kode, nama treatment, atau kategori..."
        searchMatcher={(t, q) =>
          t.code.toLowerCase().includes(q) ||
          t.name.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          (t.sub_category?.toLowerCase().includes(q) ?? false)
        }
        toolbarExtra={
          canCreate ? (
            <Button size="sm" onClick={() => openForm()}>
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Treatment</span>
            </Button>
          ) : null
        }
        columns={[
          {
            key: 'code',
            header: 'Kode',
            render: (t) => <span className="font-mono text-xs">{t.code}</span>,
          },
          {
            key: 'name',
            header: 'Nama Treatment',
            render: (t) => (
              <div>
                <p className="font-semibold">{t.name}</p>
                <p className="text-[11px] text-ink-muted line-clamp-1">
                  {t.description}
                </p>
              </div>
            ),
          },
          {
            key: 'category',
            header: 'Kategori / Sub',
            render: (t) => (
              <div className="flex flex-wrap gap-1">
                <Badge tone="accent">{t.category}</Badge>
                {t.sub_category && <Badge tone="neutral">{t.sub_category}</Badge>}
              </div>
            ),
          },
          {
            key: 'duration',
            header: 'Durasi',
            align: 'center',
            render: (t) => (
              <span className="text-xs tabular-nums">{t.duration_minutes} mnt</span>
            ),
          },
          ...(canReadCost
            ? [
                {
                  key: 'cost',
                  header: 'Harga Modal (HPP)',
                  align: 'right' as const,
                  render: (t: Treatment) => (
                    <span className="text-xs text-ink-secondary tabular-nums">
                      {formatIDR(t.cost_price ?? 0)}
                    </span>
                  ),
                },
              ]
            : []),
          {
            key: 'price',
            header: 'Harga Jual',
            align: 'right',
            render: (t) => {
              const cost = t.cost_price ?? 0;
              const margin = t.base_price - cost;
              const pct = t.base_price > 0 ? Math.round((margin / t.base_price) * 100) : 0;
              return (
                <div className="text-right">
                  <span className="font-semibold tabular-nums">
                    {formatIDR(t.base_price)}
                  </span>
                  {canReadCost && (
                    <p className="text-[10px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                      Margin {formatIDR(margin)} ({pct}%)
                    </p>
                  )}
                </div>
              );
            },
          },
          {
            key: 'actions',
            header: 'Aksi',
            align: 'right',
            render: (t) => (
              <div className="inline-flex items-center gap-1.5">
                {canUpdate && (
                  <Button size="sm" variant="secondary" onClick={() => openForm(t)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
                {canDelete && (
                  <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(t)}>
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
        title={editing ? 'Edit Treatment' : 'Tambah Treatment Baru'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => setConfirmSave(true)}>Simpan Treatment</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Kode Treatment" required>
              <TextInput
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="TRT-INJ-07"
              />
            </Field>
            <Field label="Durasi (Menit)" required>
              <TextInput
                type="number"
                min={5}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
              />
            </Field>
          </div>
          <Field label="Nama Treatment" required>
            <TextInput value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Kategori Wajib" required>
              <SelectInput
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value;
                  setCategory(nextCat);
                  const matched = categoryChoices.find((c) => c.name === nextCat);
                  const subs =
                    matched && matched.subCategories.length > 0
                      ? matched.subCategories
                      : nextCat === 'Injection'
                        ? [...INJECTION_SUB_CATEGORIES]
                        : [];
                  if (nextCat === 'Injection' && subs.length > 0) {
                    setSubCategory(subs.includes(subCategory ?? '') ? subCategory : (subs[0] ?? null));
                  } else {
                    setSubCategory(null);
                  }
                }}
              >
                {categoryChoices.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </SelectInput>
            </Field>
            {category === 'Injection' && (
              <Field label="Sub-Kategori Injection" required>
                <SelectInput
                  value={subCategory ?? INJECTION_SUB_CATEGORIES[0]}
                  onChange={(e) => setSubCategory(e.target.value)}
                >
                  {(
                    categoryChoices.find((c) => c.name === 'Injection')?.subCategories
                      .length
                      ? categoryChoices.find((c) => c.name === 'Injection')!.subCategories
                      : INJECTION_SUB_CATEGORIES
                  ).map((sc) => (
                    <option key={sc} value={sc}>
                      {sc}
                    </option>
                  ))}
                </SelectInput>
              </Field>
            )}
          </div>
          <div className={canEditCost ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
            {canEditCost && (
              <Field label="Harga Modal / HPP (IDR)">
                <CurrencyInput value={costPrice} onChange={setCostPrice} />
              </Field>
            )}
            <Field label="Harga Jual (IDR)" required>
              <CurrencyInput value={basePrice} onChange={setBasePrice} />
            </Field>
          </div>
          {canReadCost && (
            <div className="rounded-xl bg-subtle/60 border border-hairline px-3.5 py-2 flex items-center justify-between text-xs">
              <span className="text-ink-muted">Estimasi Margin Kotor</span>
              <span className="font-semibold tabular-nums text-ink-primary">
                {formatIDR(basePrice - costPrice)}{' '}
                <span className="text-ink-muted font-normal">
                  ({basePrice > 0 ? (((basePrice - costPrice) / basePrice) * 100).toFixed(1) : '0.0'}%)
                </span>
              </span>
            </div>
          )}
          <Field label="Deskripsi Klinis">
            <TextareaInput
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <label className="inline-flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span>Treatment Aktif</span>
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSave}
        title={editing ? 'Simpan Perubahan Treatment?' : 'Tambah Treatment Baru?'}
        description="Tarif treatment berlaku untuk order baru tanpa mengubah snapshot transaksi lama."
        loading={busy}
        onConfirm={handleSave}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Treatment?"
        description={`Treatment "${deleteTarget?.name ?? ''}" akan dihapus dari daftar layanan.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
