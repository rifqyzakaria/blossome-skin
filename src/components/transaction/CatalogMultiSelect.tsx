'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Minus, Plus, Search, X } from 'lucide-react';
import { formatIDR } from '@/lib/utils/currency';
import { cn } from '@/lib/utils/cn';

export interface CatalogOption {
  id: string;
  code: string;
  name: string;
  categoryKey: string;
  categoryLabel: string;
  meta: string;
  price: number;
  disabled?: boolean;
  disabledLabel?: string;
  maxQty?: number;
}

interface CatalogMultiSelectProps {
  label: string;
  placeholder: string;
  searchPlaceholder: string;
  emptyMessage: string;
  options: readonly CatalogOption[];
  categories: ReadonlyArray<{ value: string; label: string }>;
  selectedMap: ReadonlyMap<string, number>;
  onToggle: (option: CatalogOption) => void;
  onAdjustQty: (id: string, delta: number, maxQty?: number) => void;
  onClearAll?: () => void;
}

export function CatalogMultiSelect({
  label,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  options,
  categories,
  selectedMap,
  onToggle,
  onAdjustQty,
  onClearAll,
}: CatalogMultiSelectProps) {
  const triggerId = useId();
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });

    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options.filter((opt) => {
      if (category !== 'ALL' && opt.categoryKey !== category) return false;
      if (!q) return true;
      return (
        opt.name.toLowerCase().includes(q) ||
        opt.code.toLowerCase().includes(q) ||
        opt.categoryLabel.toLowerCase().includes(q) ||
        opt.meta.toLowerCase().includes(q)
      );
    });
  }, [options, category, query]);

  const selectedOptions = useMemo(
    () => options.filter((opt) => selectedMap.has(opt.id)),
    [options, selectedMap],
  );

  const selectedCount = selectedOptions.length;
  const totalSelectedQty = useMemo(() => {
    let sum = 0;
    selectedMap.forEach((qty) => {
      sum += qty;
    });
    return sum;
  }, [selectedMap]);

  return (
    <div ref={containerRef} className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={triggerId} className="block text-xs font-medium text-ink-secondary">
          {label}
        </label>
        <span className="text-[11px] text-ink-muted tabular-nums">
          {options.length} tersedia
        </span>
      </div>

      <div className="relative">
        <button
          id={triggerId}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listboxId}
          onClick={() => setOpen((prev) => !prev)}
          className={cn(
            'w-full flex items-center justify-between gap-3 bg-surface text-left border rounded-xl px-3.5 py-2.5 text-sm transition-colors duration-150 ease-out focus:outline-none focus:ring-2 focus:ring-accent/20',
            open ? 'border-accent' : 'border-hairline hover:border-ink-muted/40',
          )}
        >
          <span
            className={cn(
              'truncate',
              selectedCount > 0 ? 'text-ink-primary font-medium' : 'text-ink-muted',
            )}
          >
            {selectedCount > 0
              ? `${selectedCount} item dipilih (${totalSelectedQty} qty)`
              : placeholder}
          </span>

          <span className="flex items-center gap-2 shrink-0">
            {selectedCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-accent-soft text-accent text-[11px] font-medium tabular-nums">
                {selectedCount}
              </span>
            )}
            <ChevronDown
              className={cn(
                'h-4 w-4 text-ink-muted transition-transform duration-150 ease-out',
                open && 'rotate-180 text-accent',
              )}
              strokeWidth={1.75}
            />
          </span>
        </button>

        {open && (
          <div
            id={listboxId}
            role="listbox"
            aria-multiselectable="true"
            className="absolute left-0 right-0 mt-1.5 z-30 bg-surface border border-hairline rounded-xl shadow-lg overflow-hidden animate-dropdown-enter"
          >
            {/* Search & Category Toolbar */}
            <div className="p-2.5 border-b border-hairline bg-subtle/40 flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search
                  className="h-3.5 w-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full bg-surface text-ink-primary placeholder:text-ink-muted border border-hairline rounded-lg pl-8 pr-7 py-1.5 text-xs focus:outline-none focus:border-accent"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {categories.length > 0 && (
                <select
                  aria-label="Filter kategori"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="bg-surface text-ink-primary border border-hairline rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-accent sm:w-44"
                >
                  <option value="ALL">Semua Kategori</option>
                  {categories.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Option List */}
            <div className="max-h-64 overflow-y-auto divide-y divide-hairline">
              {filtered.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-ink-muted">
                  {emptyMessage}
                </div>
              ) : (
                filtered.map((opt) => {
                  const qty = selectedMap.get(opt.id) ?? 0;
                  const isSelected = qty > 0;
                  const isDisabled = Boolean(opt.disabled) && !isSelected;

                  return (
                    <div
                      key={opt.id}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={isDisabled}
                      onClick={() => {
                        if (!isDisabled) onToggle(opt);
                      }}
                      className={cn(
                        'px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors duration-150 ease-out',
                        isDisabled
                          ? 'opacity-45 cursor-not-allowed'
                          : 'cursor-pointer hover:bg-subtle/60',
                        isSelected && 'bg-accent-soft/35',
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          aria-hidden="true"
                          className={cn(
                            'h-4 w-4 rounded border flex items-center justify-center shrink-0 transition-colors duration-150',
                            isSelected
                              ? 'bg-accent border-accent text-accent-ink'
                              : 'bg-surface border-hairline',
                          )}
                        >
                          {isSelected && <Check className="h-3 w-3" strokeWidth={2.5} />}
                        </span>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-xs sm:text-sm font-medium text-ink-primary truncate">
                              {opt.name}
                            </p>
                            {isDisabled && opt.disabledLabel && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-subtle text-ink-muted shrink-0">
                                {opt.disabledLabel}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-ink-muted truncate tabular-nums">
                            {opt.categoryLabel} • {opt.meta}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        {isSelected && (
                          <div
                            className="inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-1 py-0.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              aria-label={`Kurangi ${opt.name}`}
                              onClick={() => onAdjustQty(opt.id, -1, opt.maxQty)}
                              className="p-1 rounded text-ink-secondary hover:text-ink-primary hover:bg-subtle"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-5 text-center text-xs font-semibold tabular-nums text-ink-primary">
                              {qty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Tambah ${opt.name}`}
                              disabled={opt.maxQty !== undefined && qty >= opt.maxQty}
                              onClick={() => onAdjustQty(opt.id, 1, opt.maxQty)}
                              className="p-1 rounded text-ink-secondary hover:text-ink-primary hover:bg-subtle disabled:opacity-40"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                        <span className="text-xs font-semibold text-accent tabular-nums min-w-[82px] text-right">
                          {formatIDR(opt.price)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-3.5 py-2 border-t border-hairline bg-subtle/40 flex items-center justify-between gap-2 text-xs">
              <span className="text-ink-muted tabular-nums">
                {selectedCount} item dipilih
              </span>
              <div className="flex items-center gap-3">
                {selectedCount > 0 && onClearAll && (
                  <button
                    type="button"
                    onClick={onClearAll}
                    className="text-ink-secondary hover:text-ink-primary underline-offset-2 hover:underline"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-3 py-1 rounded-lg bg-accent text-accent-ink font-medium hover:bg-accent-hover transition-colors duration-150"
                >
                  Selesai
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Selected Chips */}
      {selectedOptions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {selectedOptions.map((opt) => {
            const qty = selectedMap.get(opt.id) ?? 1;
            return (
              <span
                key={opt.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-subtle/80 border border-hairline text-xs text-ink-primary"
              >
                <span className="truncate max-w-[180px] font-medium">{opt.name}</span>
                {qty > 1 && (
                  <span className="text-[11px] font-semibold text-accent tabular-nums">
                    ×{qty}
                  </span>
                )}
                <button
                  type="button"
                  aria-label={`Hapus ${opt.name}`}
                  onClick={() => onToggle(opt)}
                  className="text-ink-muted hover:text-rose-600 transition-colors"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
