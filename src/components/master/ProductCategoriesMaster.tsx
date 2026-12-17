'use client';

import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  ProductCategoryInputSchema,
  type Product,
  type ProductCategory,
} from '@/lib/schemas';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable } from '@/components/ui/DataTable';
import { Field, TextareaInput, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

interface ProductCategoriesMasterProps {
  categories: ProductCategory[];
  products: Product[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onChanged: () => Promise<void>;
}

export function ProductCategoriesMaster({
  categories,
  products,
  canCreate,
  canUpdate,
  canDelete,
  onChanged,
}: ProductCategoriesMasterProps) {
  const { pushToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductCategory | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [confirmSave, setConfirmSave] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProductCategory | null>(null);
  const [busy, setBusy] = useState(false);

  const usageCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      map.set(p.category_id, (map.get(p.category_id) ?? 0) + 1);
    }
    return map;
  }, [products]);

  const openForm = (cat?: ProductCategory) => {
    setEditing(cat ?? null);
    setName(cat?.name ?? '');
    setDescription(cat?.description ?? '');
    setIsActive(cat?.is_active ?? true);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const parsed = ProductCategoryInputSchema.safeParse({
      name: name.trim(),
      description: description.trim(),
      is_active: isActive,
    });
    if (!parsed.success) {
      pushToast(
        parsed.error.issues[0]?.message ?? 'Data kategori produk tidak valid.',
        'error',
      );
      setConfirmSave(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveProductCategory(parsed.data, editing?.id);
      pushToast(
        editing
          ? 'Kategori produk berhasil diperbarui.'
          : 'Kategori produk baru ditambahkan.',
        'success',
      );
      setConfirmSave(false);
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menyimpan kategori produk.',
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
      await getClinicRepository().deleteProductCategory(deleteTarget.id);
      pushToast('Kategori produk dihapus.', 'success');
      setDeleteTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menghapus kategori produk.',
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
        searchPlaceholder="Cari nama atau deskripsi kategori produk..."
        searchMatcher={(c, q) =>
          c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)
        }
        toolbarExtra={
          canCreate ? (
            <Button size="sm" onClick={() => openForm()}>
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Kategori Produk</span>
            </Button>
          ) : null
        }
        columns={[
          {
            key: 'name',
            header: 'Kategori Produk',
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
            key: 'usage',
            header: 'Jumlah Produk',
            align: 'center',
            render: (c) => (
              <span className="text-xs font-semibold tabular-nums">
                {usageCountMap.get(c.id) ?? 0}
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
        title={editing ? 'Edit Kategori Produk' : 'Tambah Kategori Produk'}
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
          <Field label="Nama Kategori" htmlFor="pc-name" required>
            <TextInput
              id="pc-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Sunscreen & UV Care"
            />
          </Field>
          <Field label="Deskripsi" htmlFor="pc-desc">
            <TextareaInput
              id="pc-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Keterangan singkat kelompok produk..."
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
        title={editing ? 'Simpan Perubahan Kategori?' : 'Tambah Kategori Produk?'}
        description="Kategori aktif langsung tersedia pada form Produk Skincare."
        loading={busy}
        onConfirm={handleSave}
        onCancel={() => setConfirmSave(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Kategori Produk?"
        description={`Kategori "${deleteTarget?.name ?? ''}" akan dihapus jika tidak sedang digunakan oleh produk.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
