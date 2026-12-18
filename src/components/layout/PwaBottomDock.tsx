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

  useEffect(() => {
    setSheetOpen(false);
  }, [pathname]);

  if (items.length === 0) return null;

  const hasOverflow = items.length > 5;
  const primaryItems = hasOverflow ? items.slice(0, 4) : items;
  const overflowItems = hasOverflow ? items.slice(4) : [];
  const canQuickStock = items.some(
    (item) =>
      item.key === 'master' &&
      item.children?.some((child) => child.key === 'stock'),
  );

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
            className="fixed inset-0 bg-black/35 backdrop-blur-[2px] animate-backdrop-enter cursor-default"
          />
          <div className="fixed left-3 right-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] mx-auto max-w-[440px] z-10 rounded-2xl bg-surface/95 dark:bg-surface/92 backdrop-blur-xl border border-hairline shadow-[0_20px_50px_-12px_rgba(20,21,23,0.28)] dark:shadow-[0_22px_54px_-12px_rgba(0,0,0,0.72)] p-4 space-y-3 animate-sheet-enter">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-[0.14em] text-ink-muted font-medium">
                  {roleLabel}
                </p>
                <p className="text-sm font-semibold text-ink-primary truncate">
                  {profileName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="Tutup"
                className="p-1.5 rounded-xl border border-hairline bg-canvas/80 text-ink-muted hover:text-ink-primary luxury-transition"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {overflowItems.map((item) => {
                const Icon = item.icon;
                const active = isItemActive(item.href, pathname);
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    onClick={() => setSheetOpen(false)}
                    className={cn(
                      'flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs font-medium luxury-transition active:scale-[0.98]',
                      active
                        ? 'bg-accent/12 border-accent/30 text-accent'
                        : 'bg-canvas/70 border-hairline text-ink-primary hover:bg-subtle',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}

              {canQuickStock && (
                <Link
                  href="/master?tab=stock"
                  onClick={() => setSheetOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl border bg-canvas/70 border-hairline text-ink-primary hover:bg-subtle text-xs font-medium luxury-transition active:scale-[0.98]"
                >
                  <PackageSearch className="h-4 w-4 shrink-0 text-accent" strokeWidth={1.75} />
                  <span className="truncate">Monitoring Stok</span>
                </Link>
              )}
            </div>

            <div className="pt-2.5 border-t border-hairline flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleMode}
                className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-hairline bg-canvas/70 text-xs font-medium text-ink-secondary hover:text-ink-primary luxury-transition"
              >
                {isDark ? (
                  <Sun className="h-3.5 w-3.5 text-accent" strokeWidth={1.8} />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-accent" strokeWidth={1.8} />
                )}
                <span>{isDark ? 'Mode Terang' : 'Mode Gelap'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(false);
                  onLogout();
                }}
                className="flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-rose-500/20 bg-rose-500/8 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/14 luxury-transition"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.8} />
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
        <div className="relative bg-surface/90 dark:bg-surface/88 backdrop-blur-xl border border-hairline rounded-[22px] p-1.5 shadow-[0_14px_38px_-10px_rgba(20,21,23,0.18),0_2px_10px_-2px_rgba(20,21,23,0.06)] dark:shadow-[0_16px_42px_-8px_rgba(0,0,0,0.62)]">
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
                <span className="w-full h-full rounded-[16px] bg-accent/12 border border-accent/25 relative overflow-hidden">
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
