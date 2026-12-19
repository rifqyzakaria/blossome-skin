'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ShieldCheck, X } from 'lucide-react';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/utils/scroll-lock';
import { Button } from './Button';

export interface ConfirmSummaryRow {
  label: string;
  value: string;
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  summary?: ConfirmSummaryRow[];
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'danger';
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  summary,
  confirmLabel = 'Ya, Lanjutkan',
  cancelLabel = 'Batal',
  variant = 'default',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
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
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6 bg-black/55 backdrop-blur-[3px] overflow-hidden overscroll-none animate-backdrop-enter no-print"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md max-h-[85vh] flex flex-col bg-surface border border-hairline rounded-2xl shadow-2xl overflow-hidden animate-modal-enter">
        <div className="shrink-0 flex items-start justify-between gap-3 px-6 pt-5 pb-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={
                variant === 'danger'
                  ? 'p-2.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 shrink-0'
                  : 'p-2.5 rounded-xl bg-accent-soft text-accent shrink-0'
              }
            >
              {variant === 'danger' ? (
                <AlertTriangle className="h-5 w-5" strokeWidth={1.75} />
              ) : (
                <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
              )}
            </div>
            <div className="space-y-1 min-w-0">
              <h3
                id="confirm-dialog-title"
                className="font-display text-xl font-semibold text-ink-primary leading-snug"
              >
                {title}
              </h3>
              {description ? (
                <p className="text-sm text-ink-secondary leading-relaxed prose-justify">
                  {description}
                </p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            aria-label="Tutup konfirmasi"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-subtle luxury-transition shrink-0 disabled:opacity-40"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {summary && summary.length > 0 && (
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain luxury-scroll px-6 py-2">
            <div className="rounded-xl bg-subtle/70 border border-hairline p-3.5 space-y-2">
              {summary.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-3 text-xs"
                >
                  <span className="text-ink-muted">{row.label}</span>
                  <span className="font-medium text-ink-primary text-right tabular-nums">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="shrink-0 flex items-center justify-end gap-2.5 px-6 py-4 border-t border-hairline bg-surface mt-2">
          <Button
            variant="secondary"
            size="md"
            disabled={loading}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={variant === 'danger' ? 'danger' : 'primary'}
            size="md"
            loading={loading}
            onClick={() => void onConfirm()}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
