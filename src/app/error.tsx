'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';

interface RouteErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Quiet-luxury App Router segment error boundary to prevent falling back to Pages Router _error.
 */
export default function AppErrorBoundary({ error, reset }: RouteErrorProps) {
  useEffect(() => {
    console.error('[Blossome Route Error]', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-canvas text-ink-primary flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-surface border border-hairline rounded-2xl p-6 space-y-5">
        <div className="space-y-3">
          <BrandLogo variant="lockup" size="sm" subtitle="Clinic Management System" />
          <div className="space-y-1.5 pt-1">
            <h1 className="font-display text-2xl font-semibold text-ink-primary">
              Terjadi kendala saat memuat halaman
            </h1>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Muat ulang tampilan ini untuk melanjutkan sesi klinik Anda secara aman.
            </p>
          </div>
        </div>

        {error?.message && (
          <div className="rounded-xl bg-subtle border border-hairline px-3.5 py-2.5 text-xs text-ink-secondary break-words">
            {error.message}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium bg-accent text-accent-ink hover:bg-accent-hover luxury-transition focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            <RefreshCw className="w-4 h-4" />
            Muat Ulang Halaman
          </button>
          <Link
            href="/dashboard"
            className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-medium bg-subtle text-ink-primary border border-hairline hover:bg-subtle/80 luxury-transition"
          >
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
