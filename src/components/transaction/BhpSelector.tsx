'use client';

import React, { useState } from 'react';
import { PackagePlus, Trash2 } from 'lucide-react';
import type { BhpItem, TransactionBhpInput } from '@/lib/schemas';
import { formatIDR, mulMoney, sumMoney } from '@/lib/utils/currency';
import { Button } from '@/components/ui/Button';
import { SelectInput, TextInput } from '@/components/ui/Field';

interface BhpSelectorProps {
  bhpItems: BhpItem[];
  selected: TransactionBhpInput[];
  onChange: (next: TransactionBhpInput[]) => void;
}

export function BhpSelector({ bhpItems, selected, onChange }: BhpSelectorProps) {
  const [chosenId, setChosenId] = useState(bhpItems[0]?.id ?? '');
  const [qty, setQty] = useState<number>(1);

  const activeItems = bhpItems.filter((b) => b.is_active);
  const currentId = chosenId || activeItems[0]?.id || '';

  const handleAdd = () => {
    const master = activeItems.find((b) => b.id === currentId);
    if (!master || qty <= 0) return;

    const existingIdx = selected.findIndex((s) => s.bhp_id === master.id);
    if (existingIdx !== -1) {
      const updated = selected.map((item, idx) =>
        idx === existingIdx
          ? { ...item, qty_used: item.qty_used + qty }
          : item,
      );
      onChange(updated);
    } else {
      onChange([
        ...selected,
        {
          bhp_id: master.id,
          bhp_name: master.name,
          unit: master.unit,
          qty_used: qty,
          unit_cost: master.unit_cost,
        },
      ]);
    }
    setQty(1);
  };

  const handleRemove = (bhpId: string) => {
    onChange(selected.filter((s) => s.bhp_id !== bhpId));
  };

  const totalBhpCost = sumMoney(
    selected.map((item) => mulMoney(item.unit_cost, item.qty_used)),
  );

  return (
    <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-semibold text-ink-primary">
            Detail Pemakaian BHP (Opsional)
          </h3>
          <p className="text-[11px] text-ink-muted">
            Memotong stok gudang BHP dan mencatat beban operasional secara otomatis
          </p>
        </div>
        <span className="text-xs font-semibold tabular-nums text-accent">
          Total BHP: {formatIDR(totalBhpCost)}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
        <div className="sm:col-span-7">
          <label className="block text-[11px] text-ink-muted mb-1">
            Pilih Bahan Habis Pakai
          </label>
          <SelectInput
            value={currentId}
            onChange={(e) => setChosenId(e.target.value)}
          >
            {activeItems.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name} ({b.stock_qty} {b.unit} @ {formatIDR(b.unit_cost)})
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="sm:col-span-3">
          <label className="block text-[11px] text-ink-muted mb-1">
            Jumlah Pakai
          </label>
          <TextInput
            type="number"
            min={0.1}
            step="0.5"
            value={qty}
            onChange={(e) => setQty(Math.max(0, Number(e.target.value)))}
          />
        </div>
        <div className="sm:col-span-2">
          <Button
            variant="secondary"
            className="w-full"
            onClick={handleAdd}
            disabled={!currentId || qty <= 0}
          >
            <PackagePlus className="h-4 w-4" />
            <span>Tambah</span>
          </Button>
        </div>
      </div>

      {selected.length > 0 && (
        <div className="divide-y divide-hairline border border-hairline rounded-xl overflow-hidden">
          {selected.map((row) => {
            const lineCost = mulMoney(row.unit_cost, row.qty_used);
            return (
              <div
                key={row.bhp_id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-canvas/50"
              >
                <div>
                  <p className="font-medium text-ink-primary">{row.bhp_name}</p>
                  <p className="text-ink-muted tabular-nums">
                    {row.qty_used} {row.unit} × {formatIDR(row.unit_cost)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold tabular-nums">
                    {formatIDR(lineCost)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemove(row.bhp_id)}
                    aria-label={`Hapus ${row.bhp_name}`}
                    className="p-1 text-ink-muted hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
