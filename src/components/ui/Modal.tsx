'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/utils/scroll-lock';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-xl',
  footer,
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    lockBodyScroll();
    return () => {
      unlockBodyScroll();
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-black/50 backdrop-blur-[3px] overflow-hidden overscroll-none animate-backdrop-enter no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={cn(
          'w-full max-h-[85vh] flex flex-col bg-surface border border-hairline rounded-2xl shadow-2xl overflow-hidden animate-modal-enter',
          maxWidthClass,
        )}
      >
        <div className="shrink-0 flex items-start justify-between gap-4 px-6 py-4 border-b border-hairline bg-surface">
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-semibold text-ink-primary leading-tight">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed prose-justify">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-subtle luxury-transition shrink-0"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain luxury-scroll px-6 py-5">
          {children}
        </div>

        {footer && (
          <div className="shrink-0 px-6 py-3.5 border-t border-hairline bg-surface flex flex-wrap items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
