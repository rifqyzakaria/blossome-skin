'use client';

import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { CollapsibleFilterBar } from './CollapsibleFilterBar';

export interface DataColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  render: (row: T) => React.ReactNode;
  className?: string;
}

interface DataTableProps<T> {
  data: readonly T[];
  columns: readonly DataColumn<T>[];
  keyExtractor: (row: T) => string;
  searchPlaceholder?: string;
  searchMatcher?: (row: T, query: string) => boolean;
  pageSize?: number;
  emptyMessage?: string;
  toolbarExtra?: React.ReactNode;
}

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  searchPlaceholder = 'Cari data...',
  searchMatcher,
  pageSize = 8,
  emptyMessage = 'Belum ada data untuk ditampilkan.',
  toolbarExtra,
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed || !searchMatcher) return data;
    return data.filter((row) => searchMatcher(row, trimmed));
  }, [data, query, searchMatcher]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  return (
    <div className="bg-surface border border-hairline rounded-2xl">
      {(searchMatcher || toolbarExtra) && (
        searchMatcher ? (
          <CollapsibleFilterBar
            variant="table-header"
            label="Cari & Filter"
            activeCount={query.trim() ? 1 : 0}
            summaryText={query.trim() ? `"${query.trim()}"` : undefined}
            actions={toolbarExtra}
          >
            <div className="relative w-full sm:w-72">
              <Search
                className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                className="w-full bg-canvas text-ink-primary placeholder:text-ink-muted border border-hairline rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-accent"
              />
            </div>
          </CollapsibleFilterBar>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2 px-4 py-3 border-b border-hairline bg-surface/95 backdrop-blur-sm rounded-t-2xl">
            {toolbarExtra}
          </div>
        )
      )}

      <div className="overflow-x-auto luxury-scroll">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-hairline bg-subtle/40">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={cn(
                    'px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted whitespace-nowrap',
                    col.align === 'right' && 'text-right',
                    col.align === 'center' && 'text-center',
                    col.className,
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {paged.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-10 text-center text-sm text-ink-muted"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              paged.map((row) => (
                <tr
                  key={keyExtractor(row)}
                  className="hover:bg-subtle/35 luxury-transition"
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={cn(
                        'px-4 py-3.5 text-sm text-ink-primary align-middle',
                        col.align === 'right' && 'text-right tabular-nums',
                        col.align === 'center' && 'text-center',
                        col.className,
                      )}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {filtered.length > pageSize && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-hairline text-xs text-ink-secondary bg-surface rounded-b-2xl">
          <span>
            Menampilkan {(safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filtered.length)} dari {filtered.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-hairline hover:bg-subtle disabled:opacity-40"
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 tabular-nums">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-hairline hover:bg-subtle disabled:opacity-40"
              aria-label="Halaman berikutnya"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
