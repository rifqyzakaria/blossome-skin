'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LayoutGrid, LogOut, Moon, PackageSearch, Sun, X } from 'lucide-react';
import type { MenuKey } from '@/lib/schemas';
import { cn } from '@/lib/utils/cn';

export interface DockNavItem {
  key: MenuKey;
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  children?: ReadonlyArray<{ key: string; label: string; href: string }>;
}

interface PwaBottomDockProps {
  items: readonly DockNavItem[];
  pathname: string;
  isDark: boolean;
  profileName: string;
  roleLabel: string;
  onToggleMode: () => void;
  onLogout: () => void;
}

const SHORT_LABELS: Record<MenuKey, string> = {
  dashboard: 'Beranda',
  appointment: 'Jadwal',
  transaction: 'Kasir',
  staff_fees: 'Fee',
  reports: 'Laporan',
  master: 'Master',
  users: 'User',
  settings: 'Setelan',
};

function isItemActive(href: string, pathname: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard' || pathname === '/';
  return pathname.startsWith(href);
}

export function PwaBottomDock({
  items,
  pathname,
  isDark,
  profileName,
  roleLabel,
  onToggleMode,
  onLogout,
}: PwaBottomDockProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [currentSearch, setCurrentSearch] = useState('');

  useEffect(() => {
    setSheetOpen(false);
    if (typeof window !== 'undefined') {
      setCurrentSearch(window.location.search);
    }
  }, [pathname]);

  useEffect(() => {
    if (sheetOpen && typeof window !== 'undefined') {
      setCurrentSearch(window.location.search);
    }
  }, [sheetOpen]);

  if (items.length === 0) return null;

  const hasOverflow = items.length > 5;
  const primaryItems = hasOverflow ? items.slice(0, 4) : items;
  const overflowItems = hasOverflow ? items.slice(4) : [];
  const canQuickStock = items.some(
    (item) =>
      item.key === 'master' &&
      item.children?.some((child) => child.key === 'stock'),
  );
  const isStockActive = pathname.startsWith('/master') && currentSearch.includes('tab=stock');

  const activeNavItem = items.find((item) => isItemActive(item.href, pathname));
  const activePageLabel = isStockActive
    ? 'Monitoring Stok'
    : (activeNavItem?.label ?? 'Menu');

  const slotCount = hasOverflow ? primaryItems.length + 1 : primaryItems.length;
  const primaryActiveIndex = primaryItems.findIndex((item) =>
    isItemActive(item.href, pathname),
  );
  const overflowActive = overflowItems.some((item) =>
    isItemActive(item.href, pathname),
  );
  const activeSlotIndex =
    sheetOpen || (primaryActiveIndex === -1 && overflowActive && hasOverflow)
      ? slotCount - 1
      : primaryActiveIndex;

  return (
    <>
      {sheetOpen && (
        <div className="fixed inset-0 z-40 lg:hidden no-print">
          <button
            type="button"
            aria-label="Tutup menu lainnya"
            onClick={() => setSheetOpen(false)}
            className="fixed inset-0 bg-black/55 dark:bg-black/75 backdrop-blur-[4px] animate-backdrop-enter cursor-default"
          />
          <div className="fixed left-3 right-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] mx-auto max-w-[440px] z-10 rounded-2xl bg-surface border-2 border-ink-primary/15 dark:border-white/18 ring-1 ring-accent/25 shadow-[0_24px_64px_-12px_rgba(10,10,12,0.45)] dark:shadow-[0_28px_68px_-10px_rgba(0,0,0,0.88)] p-4 space-y-3.5 animate-sheet-enter">
            <div className="mx-auto h-1 w-10 rounded-full bg-ink-muted/35" aria-hidden="true" />

            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-[11px] uppercase tracking-[0.14em] text-ink-muted font-medium">
                  {roleLabel}
                </p>
                <p className="text-sm font-semibold text-ink-primary truncate">
                  {profileName}
                </p>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft border border-accent/35 px-2.5 py-0.5 text-[11px] font-medium text-accent">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
                  <span className="truncate">Sedang dibuka: {activePageLabel}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="Tutup"
                className="p-1.5 rounded-xl border border-hairline bg-subtle text-ink-primary hover:border-accent/40 luxury-transition shrink-0"
              >
                <X className="h-4 w-4" strokeWidth={1.85} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {overflowItems.map((item) => {
                const Icon = item.icon;
                const active = isItemActive(item.href, pathname) && !(item.key === 'master' && isStockActive);
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setSheetOpen(false)}
                    className={cn(
                      'flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs luxury-transition active:scale-[0.98]',
                      active
                        ? 'bg-accent text-accent-ink border-accent shadow-sm font-semibold'
                        : 'bg-subtle/85 border-hairline text-ink-primary hover:border-accent/45 font-medium',
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2 : 1.75} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {active && (
                      <span className="text-[9px] uppercase tracking-[0.08em] px-1.5 py-0.5 rounded-full bg-white/20 text-accent-ink shrink-0">
                        Aktif
                      </span>
                    )}
                  </Link>
                );
              })}

              {canQuickStock && (
                <Link
                  href="/master?tab=stock"
                  aria-current={isStockActive ? 'page' : undefined}
                  onClick={() => setSheetOpen(false)}
                  className={cn(
                    'flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs luxury-transition active:scale-[0.98]',
                    isStockActive
                      ? 'bg-accent text-accent-ink border-accent shadow-sm font-semibold'
                      : 'bg-subtle/85 border-hairline text-ink-primary hover:border-accent/45 font-medium',
                  )}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <PackageSearch
                      className={cn('h-4 w-4 shrink-0', !isStockActive && 'text-accent')}
                      strokeWidth={isStockActive ? 2 : 1.75}
                    />
                    <span className="truncate">Monitoring Stok</span>
                  </span>
                  {isStockActive && (
                    <span className="text-[9px] uppercase tracking-[0.08em] px-1.5 py-0.5 rounded-full bg-white/20 text-accent-ink shrink-0">
                      Aktif
                    </span>
                  )}
                </Link>
              )}
            </div>

            <div className="pt-2.5 border-t border-hairline flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleMode}
                className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-hairline bg-subtle/80 text-xs font-medium text-ink-primary hover:border-accent/40 luxury-transition"
              >
                {isDark ? (
                  <Sun className="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
                )}
                <span>{isDark ? 'Mode Terang' : 'Mode Gelap'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(false);
                  onLogout();
                }}
                className="flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-rose-500/30 bg-rose-500/12 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/18 luxury-transition"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.85} />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Navigasi bawah"
        className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 right-3 mx-auto max-w-[440px] z-40 lg:hidden no-print"
      >
        <div className="relative bg-surface/94 dark:bg-surface/92 backdrop-blur-xl border border-ink-primary/12 dark:border-white/12 rounded-[22px] p-1.5 shadow-[0_14px_38px_-10px_rgba(20,21,23,0.22),0_2px_10px_-2px_rgba(20,21,23,0.08)] dark:shadow-[0_16px_44px_-8px_rgba(0,0,0,0.72)]">
          <div
            className="relative grid items-stretch"
            style={{ gridTemplateColumns: `repeat(${slotCount}, minmax(0, 1fr))` }}
          >
            {activeSlotIndex >= 0 && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 left-0 flex px-0.5 transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  width: `${100 / slotCount}%`,
                  transform: `translate3d(${activeSlotIndex * 100}%, 0, 0)`,
                }}
              >
                <span className="w-full h-full rounded-[16px] bg-accent/15 border border-accent/35 relative overflow-hidden">
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-4 rounded-full bg-accent" />
                </span>
              </span>
            )}

            {primaryItems.map((item) => {
              const Icon = item.icon;
              const active = isItemActive(item.href, pathname) && !sheetOpen;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative z-10 flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-[16px] active:scale-[0.96] luxury-transition min-w-0',
                    active
                      ? 'text-accent'
                      : 'text-ink-muted hover:text-ink-primary',
                  )}
                >
                  <Icon
                    className="h-[18px] w-[18px] shrink-0"
                    strokeWidth={active ? 2.05 : 1.65}
                  />
                  <span
                    className={cn(
                      'text-[10px] leading-none tracking-[0.02em] truncate max-w-full',
                      active ? 'font-semibold' : 'font-medium',
                    )}
                  >
                    {SHORT_LABELS[item.key] ?? item.label}
                  </span>
                </Link>
              );
            })}

            {hasOverflow && (
              <button
                type="button"
                aria-expanded={sheetOpen}
                onClick={() => setSheetOpen((prev) => !prev)}
                className={cn(
                  'relative z-10 flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-[16px] active:scale-[0.96] luxury-transition min-w-0',
                  sheetOpen || (primaryActiveIndex === -1 && overflowActive)
                    ? 'text-accent'
                    : 'text-ink-muted hover:text-ink-primary',
                )}
              >
                <LayoutGrid
                  className="h-[18px] w-[18px] shrink-0"
                  strokeWidth={sheetOpen || (primaryActiveIndex === -1 && overflowActive) ? 2.05 : 1.65}
                />
                <span
                  className={cn(
                    'text-[10px] leading-none tracking-[0.02em]',
                    sheetOpen || (primaryActiveIndex === -1 && overflowActive)
                      ? 'font-semibold'
                      : 'font-medium',
                  )}
                >
                  Menu
                </span>
              </button>
            )}
          </div>
        </div>
      </nav>
    </>
  );
}
