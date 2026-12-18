'use client';

import React, { useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { usePwaMode } from '@/hooks/usePwaMode';
import { cn } from '@/lib/utils/cn';

interface CollapsibleFilterBarProps {
  label?: string;
  activeCount?: number;
  summaryText?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  desktopSticky?: boolean;
  variant?: 'card' | 'table-header';
}

export function CollapsibleFilterBar({
  label = 'Filter',
  activeCount = 0,
  summaryText,
  actions,
  children,
  className,
  desktopSticky = true,
  variant = 'card',
}: CollapsibleFilterBarProps) {
  const { isPwaLayout } = usePwaMode();
  const [open, setOpen] = useState(false);

  const containerClass =
    variant === 'table-header'
      ? cn(
          'relative border-b border-hairline bg-surface/95 backdrop-blur-sm rounded-t-2xl',
          !isPwaLayout && desktopSticky && 'md:sticky md:top-[76px] z-20',
          className,
        )
      : cn(
          'relative bg-surface/95 backdrop-blur-sm border border-hairline rounded-2xl',
          !isPwaLayout && desktopSticky && 'md:sticky md:top-[76px] z-20',
          className,
        );

  if (isPwaLayout) {
    return (
      <div className={containerClass}>
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((prev) => !prev)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left py-1 rounded-lg active:scale-[0.99] luxury-transition"
          >
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-subtle text-accent border border-hairline">
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.85} />
            </span>
            <span className="text-xs font-semibold text-ink-primary whitespace-nowrap">
              {label}
            </span>
            {activeCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full bg-accent/15 text-accent text-[10px] font-semibold tabular-nums shrink-0">
                {activeCount}
              </span>
            )}
            {summaryText && (
              <span className="text-[11px] text-ink-muted truncate hidden min-[380px]:inline">
                {summaryText}
              </span>
            )}
            <ChevronDown
              className={cn(
                'h-4 w-4 text-ink-muted shrink-0 ml-auto transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
                open && 'rotate-180 text-accent',
              )}
              strokeWidth={1.75}
            />
          </button>

          {actions && <div className="flex items-center gap-1.5 shrink-0">{actions}</div>}
        </div>

        <div
          className="grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            gridTemplateRows: open ? '1fr' : '0fr',
            opacity: open ? 1 : 0,
          }}
        >
          <div className="overflow-hidden min-h-0">
            <div className="px-3.5 pb-3.5 pt-2 border-t border-hairline/70 flex flex-col gap-2.5">
              {children}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        containerClass,
        'px-4 py-3 flex flex-wrap items-center justify-between gap-3',
      )}
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">{children}</div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
