'use client';

import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import {
  ProductCategoryInputSchema,
  ProductInputSchema,
  type Product,
  type ProductCategory,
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

interface ProductsMasterProps {
  products: Product[];
  categories: ProductCategory[];
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canReadCost?: boolean;
  canEditCost?: boolean;
  onChanged: () => Promise<void>;
}

export function ProductsMaster({
  products,
  categories,
  canCreate,
  canUpdate,
  canDelete,
  canReadCost = true,
  canEditCost = true,
  onChanged,
}: ProductsMasterProps) {
  const { pushToast } = useToast();

  // Product modal
  const [prodModal, setProdModal] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [sku, setSku] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('botol');
  const [costPrice, setCostPrice] = useState(0);
  const [sellPrice, setSellPrice] = useState(0);
  const [stockQty, setStockQty] = useState(0);
  const [minStock, setMinStock] = useState(5);
  const [formulaNotes, setFormulaNotes] = useState('');
  const [isActive, setIsActive] = useState(true);

  // Category modal
  const [catModal, setCatModal] = useState(false);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  const [confirmSaveProd, setConfirmSaveProd] = useState(false);
  const [confirmSaveCat, setConfirmSaveCat] = useState(false);
  const [deleteProd, setDeleteProd] = useState<Product | null>(null);
  const [busy, setBusy] = useState(false);

  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const openProdForm = (prod?: Product) => {
    setEditingProd(prod ?? null);
    setSku(prod?.sku ?? '');
    setCategoryId(prod?.category_id ?? categories[0]?.id ?? '');
    setName(prod?.name ?? '');
    setUnit(prod?.unit ?? 'botol');
    setCostPrice(prod?.cost_price ?? 0);
    setSellPrice(prod?.sell_price ?? 0);
    setStockQty(prod?.stock_qty ?? 0);
    setMinStock(prod?.min_stock ?? 5);
    setFormulaNotes(prod?.formula_notes ?? '');
    setIsActive(prod?.is_active ?? true);
    setProdModal(true);
  };

  const handleSaveProduct = async () => {
    const parsed = ProductInputSchema.safeParse({
      sku: sku.trim().toUpperCase(),
      category_id: categoryId,
      name: name.trim(),
      unit: unit.trim(),
      cost_price: canEditCost ? costPrice : (editingProd?.cost_price ?? 0),
      sell_price: sellPrice,
      stock_qty: stockQty,
      min_stock: minStock,
      formula_notes: formulaNotes.trim(),
      is_active: isActive,
    });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message ?? 'Data produk tidak valid.', 'error');
      setConfirmSaveProd(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveProduct(parsed.data, editingProd?.id);
      pushToast(
        editingProd ? 'Produk diperbarui.' : 'Produk baru ditambahkan.',
        'success',
      );
      setConfirmSaveProd(false);
      setProdModal(false);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan produk.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCategory = async () => {
    const parsed = ProductCategoryInputSchema.safeParse({
      name: catName.trim(),
      description: catDesc.trim(),
      is_active: true,
    });
    if (!parsed.success) {
      pushToast(
        parsed.error.issues[0]?.message ?? 'Kategori produk tidak valid.',
        'error',
      );
      setConfirmSaveCat(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().saveProductCategory(parsed.data);
      pushToast('Kategori produk ditambahkan.', 'success');
      setConfirmSaveCat(false);
      setCatModal(false);
      setCatName('');
      setCatDesc('');
      await onChanged();
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal menyimpan kategori.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProduct = async () => {
    if (!deleteProd) return;
    setBusy(true);
    try {
      await getClinicRepository().deleteProduct(deleteProd.id);
      pushToast('Produk dihapus.', 'success');
      setDeleteProd(null);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menghapus produk.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-surface border border-hairline rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-ink-muted mr-1">Kategori Aktif:</span>
          {categories.map((cat) => (
            <Badge key={cat.id} tone="neutral">
              {cat.name}
            </Badge>
          ))}
        </div>
        {canCreate && (
          <Button size="sm" variant="secondary" onClick={() => setCatModal(true)}>
            <Tag className="h-3.5 w-3.5" />
            <span>Tambah Kategori</span>
          </Button>
        )}
      </div>

      <DataTable
        data={products}
        keyExtractor={(p) => p.id}
        searchPlaceholder="Cari SKU, nama produk, atau catatan racikan..."
        searchMatcher={(p, q) =>
          p.sku.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.formula_notes.toLowerCase().includes(q)
        }
        toolbarExtra={
          canCreate ? (
            <Button size="sm" onClick={() => openProdForm()}>
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Produk</span>
            </Button>
          ) : null
        }
        columns={[
          {
            key: 'sku',
            header: 'SKU',
            render: (p) => <span className="font-mono text-xs">{p.sku}</span>,
          },
          {
            key: 'name',
            header: 'Produk',
            render: (p) => (
              <div>
                <p className="font-semibold">{p.name}</p>
                <p className="text-[11px] text-ink-muted">{p.formula_notes || '-'}</p>
              </div>
            ),
          },
          {
            key: 'cat',
            header: 'Kategori',
            render: (p) => (
              <Badge tone="accent">{catMap.get(p.category_id) ?? '-'}</Badge>
            ),
          },
          {
            key: 'stock',
            header: 'Stok',
            align: 'right',
            render: (p) => {
              const low = p.stock_qty <= p.min_stock;
              return (
                <div className="text-right">
                  <span
                    className={
                      low
                        ? 'font-semibold text-rose-600 tabular-nums'
                        : 'font-semibold tabular-nums'
                    }
                  >
                    {p.stock_qty} {p.unit}
                  </span>
                  {low && (
                    <p className="text-[10px] text-rose-600">
                      Stok Menipis (Min {p.min_stock})
                    </p>
                  )}
                </div>
              );
            },
          },
          ...(canReadCost
            ? [
                {
                  key: 'cost',
                  header: 'Harga Modal (HPP)',
                  align: 'right' as const,
                  render: (p: Product) => (
                    <span className="text-xs text-ink-secondary tabular-nums">
                      {formatIDR(p.cost_price ?? 0)}
                    </span>
                  ),
                },
              ]
            : []),
          {
            key: 'price',
            header: 'Harga Jual',
            align: 'right',
            render: (p) => {
              const cost = p.cost_price ?? 0;
              const margin = p.sell_price - cost;
              const pct = p.sell_price > 0 ? Math.round((margin / p.sell_price) * 100) : 0;
              return (
                <div className="text-right">
                  <span className="font-semibold tabular-nums">
                    {formatIDR(p.sell_price)}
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
            render: (p) => (
              <div className="inline-flex items-center gap-1.5">
                {canUpdate && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => openProdForm(p)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
                {canDelete && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleteProd(p)}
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
        open={prodModal}
        onClose={() => setProdModal(false)}
        title={editingProd ? 'Edit Detail Produk' : 'Tambah Produk Baru'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setProdModal(false)}>
              Batal
            </Button>
            <Button onClick={() => setConfirmSaveProd(true)}>Simpan Produk</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="SKU" required>
              <TextInput value={sku} onChange={(e) => setSku(e.target.value)} />
            </Field>
            <Field label="Kategori Produk" required>
              <SelectInput
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectInput>
            </Field>
          </div>
          <Field label="Nama Produk" required>
            <TextInput value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Satuan" required>
              <TextInput value={unit} onChange={(e) => setUnit(e.target.value)} />
            </Field>
            <Field label="Stok Saat Ini" required>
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
          <div className={canEditCost ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : ''}>
            {canEditCost && (
              <Field label="Harga Modal / HPP (IDR)">
                <CurrencyInput value={costPrice} onChange={setCostPrice} />
              </Field>
            )}
            <Field label="Harga Jual (IDR)" required>
              <CurrencyInput value={sellPrice} onChange={setSellPrice} />
            </Field>
          </div>
          {canReadCost && (
            <div className="rounded-xl bg-subtle/60 border border-hairline px-3.5 py-2 flex items-center justify-between text-xs">
              <span className="text-ink-muted">Estimasi Margin Kotor</span>
              <span className="font-semibold tabular-nums text-ink-primary">
                {formatIDR(sellPrice - costPrice)}{' '}
                <span className="text-ink-muted font-normal">
                  ({sellPrice > 0 ? (((sellPrice - costPrice) / sellPrice) * 100).toFixed(1) : '0.0'}%)
                </span>
              </span>
            </div>
          )}
          <Field label="Catatan Racikan / Kandungan Aktif">
            <TextareaInput
              value={formulaNotes}
              onChange={(e) => setFormulaNotes(e.target.value)}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={catModal}
        onClose={() => setCatModal(false)}
        title="Tambah Kategori Produk"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCatModal(false)}>
              Batal
            </Button>
            <Button onClick={() => setConfirmSaveCat(true)}>Simpan Kategori</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Nama Kategori" required>
            <TextInput value={catName} onChange={(e) => setCatName(e.target.value)} />
          </Field>
          <Field label="Deskripsi">
            <TextareaInput value={catDesc} onChange={(e) => setCatDesc(e.target.value)} />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmSaveProd}
        title={editingProd ? 'Simpan Perubahan Produk?' : 'Tambah Produk Baru?'}
        description="Perubahan harga dan stok produk akan tersinkronisasi ke kasir."
        loading={busy}
        onConfirm={handleSaveProduct}
        onCancel={() => setConfirmSaveProd(false)}
      />

      <ConfirmDialog
        open={confirmSaveCat}
        title="Tambah Kategori Produk?"
        description="Kategori baru akan langsung tersedia pada pilihan produk."
        loading={busy}
        onConfirm={handleSaveCategory}
        onCancel={() => setConfirmSaveCat(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteProd)}
        title="Hapus Produk?"
        description={`Produk "${deleteProd?.name ?? ''}" akan dihapus dari katalog.`}
        variant="danger"
        loading={busy}
        onConfirm={handleDeleteProduct}
        onCancel={() => setDeleteProd(null)}
      />
    </div>
  );
}
