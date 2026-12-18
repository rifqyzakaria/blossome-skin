'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  PackageX,
  RefreshCw,
} from 'lucide-react';
import {
  StockAdjustmentInputSchema,
  type BhpItem,
  type Product,
  type ProductCategory,
  type StockItemType,
  type StockMovement,
  type StockMovementType,
} from '@/lib/schemas';
import { useClinicSession } from '@/hooks/useClinicSession';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { cn } from '@/lib/utils/cn';
import { formatIDR } from '@/lib/utils/currency';
import { formatDateTimeWIB } from '@/lib/utils/date';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CollapsibleFilterBar } from '@/components/ui/CollapsibleFilterBar';
import { DataTable, type DataColumn } from '@/components/ui/DataTable';
import { Field, TextareaInput, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';

type StockStatusFilter = 'all' | 'out' | 'low' | 'safe';
type StockViewMode = 'stock' | 'history';

interface UnifiedStockItem {
  key: string;
  item_type: StockItemType;
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  stock_qty: number;
  min_stock: number;
  unit_cost: number;
  status: 'out' | 'low' | 'safe';
}

interface StockMonitoringProps {
  products: Product[];
  categories: ProductCategory[];
  bhpItems: BhpItem[];
  movements: StockMovement[];
  canAdjustProducts: boolean;
  canAdjustBhp: boolean;
  canReadCost?: boolean;
  onChanged: () => Promise<void>;
}

const MOVEMENT_META: Record<
  StockMovementType,
  { label: string; tone: 'success' | 'warning' | 'accent' }
> = {
  in: { label: 'Masuk', tone: 'success' },
  out: { label: 'Keluar', tone: 'warning' },
  opname: { label: 'Opname', tone: 'accent' },
};

export function StockMonitoring({
  products,
  categories,
  bhpItems,
  movements,
  canAdjustProducts,
  canAdjustBhp,
  canReadCost = true,
  onChanged,
}: StockMonitoringProps) {
  const { session } = useClinicSession();
  const { pushToast } = useToast();

  const [viewMode, setViewMode] = useState<StockViewMode>('stock');
  const [typeFilter, setTypeFilter] = useState<'all' | StockItemType>('all');
  const [statusFilter, setStatusFilter] = useState<StockStatusFilter>('all');

  const [adjustTarget, setAdjustTarget] = useState<UnifiedStockItem | null>(null);
  const [movementType, setMovementType] = useState<StockMovementType>('in');
  const [qty, setQty] = useState<number>(1);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories],
  );

  const allItems = useMemo<UnifiedStockItem[]>(() => {
    const prodRows: UnifiedStockItem[] = products.map((p) => {
      const min = p.min_stock ?? 5;
      const status: UnifiedStockItem['status'] =
        p.stock_qty <= 0 ? 'out' : p.stock_qty <= min ? 'low' : 'safe';
      return {
        key: `product:${p.id}`,
        item_type: 'product',
        id: p.id,
        code: p.sku,
        name: p.name,
        category: catMap.get(p.category_id) ?? 'Produk',
        unit: p.unit,
        stock_qty: p.stock_qty,
        min_stock: min,
        unit_cost: p.cost_price ?? 0,
        status,
      };
    });

    const bhpRows: UnifiedStockItem[] = bhpItems.map((b) => {
      const min = b.min_stock ?? 10;
      const status: UnifiedStockItem['status'] =
        b.stock_qty <= 0 ? 'out' : b.stock_qty <= min ? 'low' : 'safe';
      return {
        key: `bhp:${b.id}`,
        item_type: 'bhp',
        id: b.id,
        code: b.code,
        name: b.name,
        category: 'Bahan Habis Pakai',
        unit: b.unit,
        stock_qty: b.stock_qty,
        min_stock: min,
        unit_cost: b.unit_cost ?? 0,
        status,
      };
    });

    const rank: Record<UnifiedStockItem['status'], number> = {
      out: 0,
      low: 1,
      safe: 2,
    };

    return [...prodRows, ...bhpRows].sort((a, b) => {
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      return a.name.localeCompare(b.name);
    });
  }, [products, bhpItems, catMap]);

  const counts = useMemo(() => {
    let safe = 0;
    let low = 0;
    let out = 0;
    for (const item of allItems) {
      if (item.status === 'out') out += 1;
      else if (item.status === 'low') low += 1;
      else safe += 1;
    }
    return { total: allItems.length, safe, low, out };
  }, [allItems]);

  const filteredItems = useMemo(() => {
    return allItems.filter((item) => {
      if (typeFilter !== 'all' && item.item_type !== typeFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      return true;
    });
  }, [allItems, typeFilter, statusFilter]);

  const filteredMovements = useMemo(() => {
    if (typeFilter === 'all') return movements;
    return movements.filter((m) => m.item_type === typeFilter);
  }, [movements, typeFilter]);

  const openAdjust = (item: UnifiedStockItem) => {
    setAdjustTarget(item);
    setMovementType('in');
    setQty(1);
    setNotes('');
  };

  const previewAfter = useMemo(() => {
    if (!adjustTarget) return 0;
    const safeQty = Number.isFinite(qty) ? qty : 0;
    if (movementType === 'in') return adjustTarget.stock_qty + safeQty;
    if (movementType === 'out') return adjustTarget.stock_qty - safeQty;
    return safeQty;
  }, [adjustTarget, movementType, qty]);

  const handleSaveAdjustment = async () => {
    if (!adjustTarget) return;
    const parsed = StockAdjustmentInputSchema.safeParse({
      item_type: adjustTarget.item_type,
      item_id: adjustTarget.id,
      movement_type: movementType,
      qty: Number(qty),
      notes: notes.trim(),
    });
    if (!parsed.success) {
      pushToast(parsed.error.issues[0]?.message ?? 'Data penyesuaian tidak valid.', 'error');
      return;
    }
    if (previewAfter < 0) {
      pushToast('Stok akhir tidak boleh kurang dari 0.', 'error');
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().adjustInventoryStock(session, parsed.data);
      pushToast(`Stok ${adjustTarget.name} diperbarui.`, 'success');
      setAdjustTarget(null);
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal memperbarui stok.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const activeFilterCount =
    (typeFilter !== 'all' ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0);

  const stockColumns: DataColumn<UnifiedStockItem>[] = [
    {
      key: 'code',
      header: 'Kode / SKU',
      render: (item) => <span className="font-mono text-xs text-ink-secondary">{item.code}</span>,
    },
    {
      key: 'name',
      header: 'Item',
      render: (item) => (
        <div className="min-w-[160px]">
          <p className="font-semibold text-ink-primary">{item.name}</p>
          <p className="text-[11px] text-ink-muted">{item.category}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Jenis',
      render: (item) => (
        <Badge tone={item.item_type === 'product' ? 'accent' : 'neutral'}>
          {item.item_type === 'product' ? 'Produk' : 'BHP'}
        </Badge>
      ),
    },
    {
      key: 'level',
      header: 'Stok / Min',
      render: (item) => {
        const denom = Math.max(item.min_stock * 2, item.stock_qty, 1);
        const pct = Math.max(0, Math.min(100, Math.round((item.stock_qty / denom) * 100)));
        return (
          <div className="min-w-[130px] space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
              <span className="font-semibold text-ink-primary">
                {item.stock_qty} {item.unit}
              </span>
              <span className="text-[10px] text-ink-muted">min {item.min_stock}</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-subtle overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-300',
                  item.status === 'out'
                    ? 'bg-rose-500'
                    : item.status === 'low'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500',
                )}
                style={{ width: `${item.stock_qty > 0 ? Math.max(pct, 6) : 0}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      align: 'center',
      render: (item) => (
        <Badge
          tone={item.status === 'out' ? 'danger' : item.status === 'low' ? 'warning' : 'success'}
        >
          {item.status === 'out' ? 'Habis' : item.status === 'low' ? 'Menipis' : 'Aman'}
        </Badge>
      ),
    },
    ...(canReadCost
      ? [
          {
            key: 'value',
            header: 'Nilai Stok',
            align: 'right' as const,
            render: (item: UnifiedStockItem) => (
              <span className="text-xs font-medium text-ink-secondary tabular-nums">
                {formatIDR(item.stock_qty * item.unit_cost)}
              </span>
            ),
          },
        ]
      : []),
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (item) => {
        const allowed =
          item.item_type === 'product' ? canAdjustProducts : canAdjustBhp;
        if (!allowed) return <span className="text-xs text-ink-muted">-</span>;
        return (
          <Button size="sm" variant="secondary" onClick={() => openAdjust(item)}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Atur Stok</span>
          </Button>
        );
      },
    },
  ];

  const movementColumns: DataColumn<StockMovement>[] = [
    {
      key: 'time',
      header: 'Waktu',
      render: (m) => (
        <span className="text-xs text-ink-secondary tabular-nums whitespace-nowrap">
          {formatDateTimeWIB(m.created_at)}
        </span>
      ),
    },
    {
      key: 'item',
      header: 'Item',
      render: (m) => (
        <div className="min-w-[150px]">
          <p className="font-semibold text-ink-primary">{m.item_name}</p>
          <p className="text-[11px] font-mono text-ink-muted">{m.item_code}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Jenis',
      render: (m) => {
        const meta = MOVEMENT_META[m.movement_type];
        return <Badge tone={meta.tone}>{meta.label}</Badge>;
      },
    },
    {
      key: 'change',
      header: 'Perubahan',
      align: 'right',
      render: (m) => (
        <span
          className={cn(
            'inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums',
            m.qty_change > 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : m.qty_change < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-ink-muted',
          )}
        >
          {m.qty_change > 0 ? (
            <ArrowDownLeft className="h-3.5 w-3.5" />
          ) : m.qty_change < 0 ? (
            <ArrowUpRight className="h-3.5 w-3.5" />
          ) : null}
          {m.qty_change > 0 ? `+${m.qty_change}` : m.qty_change} {m.unit}
        </span>
      ),
    },
    {
      key: 'balance',
      header: 'Saldo',
      align: 'right',
      render: (m) => (
        <span className="text-xs tabular-nums text-ink-secondary whitespace-nowrap">
          {m.stock_before} → <strong className="text-ink-primary">{m.stock_after}</strong> {m.unit}
        </span>
      ),
    },
    {
      key: 'actor',
      header: 'Petugas',
      render: (m) => <span className="text-xs text-ink-secondary">{m.actor_name}</span>,
    },
    {
      key: 'notes',
      header: 'Catatan',
      render: (m) => (
        <span className="text-xs text-ink-muted">{m.notes || '-'}</span>
      ),
    },
  ];

  const kpiCards: Array<{
    key: StockStatusFilter;
    label: string;
    value: number;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    toneClass: string;
  }> = [
    {
      key: 'all',
      label: 'Total Item',
      value: counts.total,
      icon: Boxes,
      toneClass: 'text-accent bg-accent-soft',
    },
    {
      key: 'safe',
      label: 'Stok Aman',
      value: counts.safe,
      icon: CheckCircle2,
      toneClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
    },
    {
      key: 'low',
      label: 'Stok Menipis',
      value: counts.low,
      icon: AlertTriangle,
      toneClass: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
    },
    {
      key: 'out',
      label: 'Stok Habis',
      value: counts.out,
      icon: PackageX,
      toneClass: 'text-rose-600 dark:text-rose-400 bg-rose-500/10',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const active = viewMode === 'stock' && statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                setViewMode('stock');
                setStatusFilter(card.key);
              }}
              className={cn(
                'text-left bg-surface border rounded-2xl p-4 flex items-center justify-between gap-3 luxury-transition luxury-card',
                active ? 'border-accent ring-1 ring-accent/25' : 'border-hairline',
              )}
            >
              <div>
                <p className="text-[11px] uppercase tracking-[0.1em] text-ink-muted font-medium">
                  {card.label}
                </p>
                <p className="font-display text-3xl font-semibold tabular-nums text-ink-primary mt-1 leading-none">
                  {card.value}
                </p>
              </div>
              <span className={cn('p-2.5 rounded-xl shrink-0', card.toneClass)}>
                <Icon className="h-4 w-4" strokeWidth={1.85} />
              </span>
            </button>
          );
        })}
      </div>

      <CollapsibleFilterBar
        label="Filter Stok"
        activeCount={activeFilterCount}
        summaryText={viewMode === 'history' ? 'Riwayat Mutasi' : 'Daftar Stok'}
        actions={
          <div className="inline-flex rounded-xl bg-subtle/80 border border-hairline p-1 gap-0.5">
            <button
              type="button"
              onClick={() => setViewMode('stock')}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11px] font-medium luxury-transition',
                viewMode === 'stock'
                  ? 'bg-accent text-accent-ink'
                  : 'text-ink-secondary hover:text-ink-primary',
              )}
            >
              Daftar Stok
            </button>
            <button
              type="button"
              onClick={() => setViewMode('history')}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11px] font-medium luxury-transition inline-flex items-center gap-1',
                viewMode === 'history'
                  ? 'bg-accent text-accent-ink'
                  : 'text-ink-secondary hover:text-ink-primary',
              )}
            >
              <ClipboardCheck className="h-3 w-3" />
              <span>Mutasi</span>
            </button>
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-subtle/80 border border-hairline p-1 gap-0.5">
            {(
              [
                ['all', 'Semua'],
                ['product', 'Produk'],
                ['bhp', 'Bahan (BHP)'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTypeFilter(key)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-medium luxury-transition',
                  typeFilter === key
                    ? 'bg-surface text-ink-primary shadow-xs border border-hairline'
                    : 'text-ink-secondary hover:text-ink-primary',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {viewMode === 'stock' && (
            <select
              aria-label="Filter status stok"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StockStatusFilter)}
              className="bg-canvas text-ink-primary border border-hairline rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-accent"
            >
              <option value="all">Semua Status</option>
              <option value="out">Stok Habis</option>
              <option value="low">Stok Menipis</option>
              <option value="safe">Stok Aman</option>
            </select>
          )}
        </div>
      </CollapsibleFilterBar>

      {viewMode === 'stock' ? (
        <DataTable
          data={filteredItems}
          keyExtractor={(item) => item.key}
          searchPlaceholder="Cari SKU, kode, atau nama produk/bahan..."
          searchMatcher={(item, q) =>
            item.code.toLowerCase().includes(q) ||
            item.name.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q)
          }
          pageSize={12}
          columns={stockColumns}
          emptyMessage="Tidak ada item sesuai filter."
        />
      ) : (
        <DataTable
          data={filteredMovements}
          keyExtractor={(m) => m.id}
          searchPlaceholder="Cari kode, nama item, petugas, atau catatan..."
          searchMatcher={(m, q) =>
            m.item_code.toLowerCase().includes(q) ||
            m.item_name.toLowerCase().includes(q) ||
            m.actor_name.toLowerCase().includes(q) ||
            m.notes.toLowerCase().includes(q)
          }
          pageSize={12}
          columns={movementColumns}
          emptyMessage="Belum ada riwayat mutasi stok."
        />
      )}

      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={`Atur Stok — ${adjustTarget?.name ?? ''}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdjustTarget(null)}>
              Batal
            </Button>
            <Button loading={busy} onClick={() => void handleSaveAdjustment()}>
              Simpan Mutasi
            </Button>
          </>
        }
      >
        {adjustTarget && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['in', 'Stok Masuk'],
                  ['out', 'Stok Keluar'],
                  ['opname', 'Opname'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setMovementType(key);
                    setQty(key === 'opname' ? adjustTarget.stock_qty : 1);
                  }}
                  className={cn(
                    'py-2 px-3 rounded-xl border text-xs font-medium luxury-transition',
                    movementType === key
                      ? 'bg-accent text-accent-ink border-accent'
                      : 'bg-canvas border-hairline text-ink-secondary hover:text-ink-primary',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <Field
              label={
                movementType === 'opname'
                  ? `Jumlah Stok Aktual (${adjustTarget.unit})`
                  : `Jumlah (${adjustTarget.unit})`
              }
              required
            >
              <TextInput
                type="number"
                min={movementType === 'opname' ? 0 : 0.01}
                step="any"
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
              />
            </Field>

            <Field label="Catatan">
              <TextareaInput
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Restock supplier, koreksi fisik, dll."
              />
            </Field>

            <div className="rounded-xl border border-hairline bg-subtle/60 px-4 py-3 flex items-center justify-between text-xs tabular-nums">
              <span className="text-ink-secondary">Proyeksi Saldo</span>
              <span
                className={cn(
                  'font-semibold',
                  previewAfter < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-ink-primary',
                )}
              >
                {adjustTarget.stock_qty} → {Number.isFinite(previewAfter) ? previewAfter : 0}{' '}
                {adjustTarget.unit}
              </span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
