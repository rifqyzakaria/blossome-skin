'use client';

import React from 'react';
import { cn } from '@/lib/utils/cn';

interface BrandLogoProps {
  variant?: 'mark' | 'full' | 'lockup';
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string;
  className?: string;
}

const MARK_SIZE: Record<'sm' | 'md' | 'lg', { box: string; px: number }> = {
  sm: { box: 'h-9 w-9 rounded-xl', px: 36 },
  md: { box: 'h-11 w-11 rounded-xl', px: 44 },
  lg: { box: 'h-14 w-14 rounded-2xl', px: 56 },
};

const FULL_SIZE: Record<'sm' | 'md' | 'lg', { box: string; px: number }> = {
  sm: { box: 'h-14 w-14 rounded-xl', px: 56 },
  md: { box: 'h-20 w-20 rounded-2xl', px: 80 },
  lg: { box: 'h-28 w-28 rounded-2xl', px: 112 },
};

export function BrandLogo({
  variant = 'lockup',
  size = 'sm',
  subtitle = 'Aesthetic Clinic',
  className,
}: BrandLogoProps) {
  if (variant === 'full') {
    const dim = FULL_SIZE[size];
    return (
      <div
        className={cn(
          'inline-flex items-center justify-center overflow-hidden border border-hairline bg-[#F8F5EE] shrink-0 shadow-[0_6px_20px_-8px_rgba(20,21,23,0.12)]',
          dim.box,
          className,
        )}
      >
        <img
          src="/images/blossome-logo.jpg"
          alt="Logo Resmi Blossomé Clinic"
          width={dim.px}
          height={dim.px}
          decoding="async"
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  const markDim = MARK_SIZE[size];
  const markFrame = (
    <span
      className={cn(
        'inline-flex items-center justify-center overflow-hidden border border-hairline bg-[#F8F5EE] shrink-0 p-1',
        markDim.box,
      )}
    >
      <img
        src="/images/blossome-mark.png"
        alt="Logo Blossomé Clinic"
        width={markDim.px}
        height={markDim.px}
        decoding="async"
        className="h-full w-full object-contain"
      />
    </span>
  );

  if (variant === 'mark') {
    return <span className={cn('inline-flex shrink-0', className)}>{markFrame}</span>;
  }

  return (
    <div className={cn('inline-flex items-center gap-2.5 min-w-0', className)}>
      {markFrame}
      <div className="min-w-0">
        <span
          className={cn(
            'font-display font-semibold tracking-tight text-ink-primary block leading-none truncate',
            size === 'lg' ? 'text-3xl' : 'text-2xl',
          )}
        >
          Blossomé
        </span>
        {subtitle && (
          <span className="text-[10px] uppercase tracking-[0.18em] text-ink-muted block mt-1 truncate">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
