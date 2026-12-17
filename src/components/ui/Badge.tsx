import React from 'react';
import { cn } from '@/lib/utils/cn';

type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const toneClasses: Record<BadgeTone, string> = {
  neutral: 'bg-subtle text-ink-secondary border-hairline',
  accent: 'bg-accent-soft text-accent border-accent/25',
  success: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  warning: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
  danger: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25',
};

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium tracking-wide rounded-full border',
        toneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
