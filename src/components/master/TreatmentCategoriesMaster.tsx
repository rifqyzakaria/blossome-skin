'use client';

import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  TreatmentCategoryInputSchema,
  type Treatment,
  type TreatmentCategoryItem,
} from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable } from '@/components/ui/DataTable';
import { Field, TextareaInput, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

interface TreatmentCategoriesMasterProps {
  categories: TreatmentCategoryItem[];
  treatments: Treatment[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onChanged: () => Promise<void>;
}

export function TreatmentCategoriesMaster({
  categories,
  treatments,
  canCreate,
  canUpdate,
  canDelete,
  onChanged,
}: TreatmentCategoriesMasterProps) {
  const { pushToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TreatmentCategoryItem | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [subCategoriesText, setSubCategoriesText] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [confirmSave, setConfirmSave] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TreatmentCategoryItem | null>(null);
  const [busy, setBusy] = useState(false);

  const usageCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const trt of treatments) {
      map.set(trt.category, (map.get(trt.category) ?? 0) + 1);
    }
    return map;
  }, [treatments]);

  const openForm = (cat?: TreatmentCategoryItem) => {
    setEditing(cat ?? null);
    setName(cat?.name ?? '');
    setDescription(cat?.description ?? '');
    setSubCategoriesText(cat?.sub_categories.join(', ') ?? '');
    setIsActive(cat?.is_active ?? true);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const parsed = TreatmentCategoryInputSchema.safeParse({
      name: name.trim(),
      description: description.trim(),
      sub_categories: subCategoriesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      is_active: isActive,
    });
    if (!parsed.success) {
      pushToast(
        parsed.error.issues[0]?.message ?? 'Data kategori treatment tidak valid.',
        'error',
      );
      setConfirmSave(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveTreatmentCategory(parsed.data, editing?.id);
      pushToast(
        editing
          ? 'Kategori treatment berhasil diperbarui.'
          : 'Kategori treatment baru ditambahkan.',
        'success',
      );
      setConfirmSave(false);
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menyimpan kategori treatment.',
        'error',
      );
      setConfirmSave(false);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await getClinicRepository().deleteTreatmentCategory(deleteTarget.id);
      pushToast('Kategori treatment dihapus.', 'success');
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menghapus kategori treatment.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <DataTable
        data={categories}
        keyExtractor={(c) => c.id}
        searchPlaceholder="Cari nama atau sub-kategori treatment..."
        searchMatcher={(c, q) =>
          c.name.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          c.sub_categories.some((s) => s.toLowerCase().includes(q))
        }
        toolbarExtra={
          canCreate ? (
            <Button size="sm" onClick={() => openForm()}>
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Kategori Treatment</span>
            </Button>
          ) : null
        }
        columns={[
          {
            key: 'name',
            header: 'Kategori Treatment',
            render: (c) => (
              <div>
                <p className="font-semibold text-ink-primary">{c.name}</p>
                <p className="text-[11px] text-ink-muted line-clamp-1">
                  {c.description || '-'}
                </p>
              </div>
            ),
          },
          {
            key: 'subs',
            header: 'Sub-Kategori',
            render: (c) =>
              c.sub_categories.length > 0 ? (
                <div className="flex flex-wrap gap-1 max-w-xs">
                  {c.sub_categories.map((sc) => (
                    <Badge key={sc} tone="neutral">
                      {sc}
                    </Badge>
                  ))}
                </div>
              ) : (
                <span className="text-xs text-ink-muted">-</span>
              ),
          },
          {
            key: 'usage',
            header: 'Jumlah Layanan',
            align: 'center',
            render: (c) => (
              <span className="text-xs font-semibold tabular-nums">
                {usageCountMap.get(c.name) ?? 0}
              </span>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (c) => (
              <Badge tone={c.is_active ? 'success' : 'danger'}>
                {c.is_active ? 'Aktif' : 'Nonaktif'}
              </Badge>
            ),
          },
          {
            key: 'actions',
            header: 'Aksi',
            align: 'right',
            render: (c) => (
              <div className="inline-flex items-center gap-1.5">
                {canUpdate && (
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Edit ${c.name}`}
                    onClick={() => openForm(c)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
                {canDelete && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Hapus ${c.name}`}
                    onClick={() => setDeleteTarget(c)}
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
        title={editing ? 'Edit Kategori Treatment' : 'Tambah Kategori Treatment'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => setConfirmSave(true)}>Simpan Kategori</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nama Kategori Treatment" htmlFor="tc-name" required>
            <TextInput
              id="tc-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Laser & Light Therapy"
            />
          </Field>
          <Field
            label="Sub-Kategori (Opsional, pisahkan koma)"
            htmlFor="tc-subs"
            hint="Diperlukan untuk kategori seperti Injection (Keloid, Botox, DNA Salmon, dll.)"
          >
            <TextInput
              id="tc-subs"
              value={subCategoriesText}
              onChange={(e) => setSubCategoriesText(e.target.value)}
              placeholder="Contoh: Keloid, Acne, Botox"
            />
          </Field>
          <Field label="Deskripsi" htmlFor="tc-desc">
            <TextareaInput
              id="tc-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Penjelasan singkat ruang lingkup layanan..."
            />
          </Field>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-hairline text-accent focus:ring-accent"
            />
            <span>Kategori Aktif</span>
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSave}
        title={editing ? 'Simpan Perubahan Kategori?' : 'Tambah Kategori Treatment?'}
        description="Kategori yang aktif langsung tersedia di form Master Treatment."
        loading={busy}
        onConfirm={handleSave}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Kategori Treatment?"
        description={`Kategori "${deleteTarget?.name ?? ''}" akan dihapus jika tidak sedang dipakai oleh data treatment.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
