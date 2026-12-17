'use client';

import React, { useEffect } from 'react';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Root-level App Router error boundary with self-contained inline styling.
 */
export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error('[Blossome Global Error]', error);
  }, [error]);

  return (
    <html lang="id">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          backgroundColor: '#FAF8F5',
          color: '#141517',
          fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
        }}
      >
        <main
          style={{
            width: '100%',
            maxWidth: '420px',
            backgroundColor: '#FFFFFF',
            border: '1px solid rgba(20, 21, 23, 0.1)',
            borderRadius: '16px',
            padding: '24px',
          }}
        >
          <p
            style={{
              margin: '0 0 6px',
              fontSize: '11px',
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              color: '#7B7E85',
            }}
          >
            Blossomé Clinic
          </p>
          <h1
            style={{
              margin: '0 0 8px',
              fontSize: '22px',
              fontWeight: 600,
              color: '#141517',
            }}
          >
            Sistem perlu dimuat ulang
          </h1>
          <p
            style={{
              margin: '0 0 18px',
              fontSize: '14px',
              lineHeight: 1.5,
              color: '#555860',
            }}
          >
            Terjadi gangguan sementara pada tampilan aplikasi. Silakan muat ulang untuk melanjutkan.
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                padding: '10px 16px',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: '#A6824B',
                color: '#FAF8F5',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Coba Lagi
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') window.location.reload();
              }}
              style={{
                padding: '10px 16px',
                borderRadius: '10px',
                border: '1px solid rgba(20, 21, 23, 0.12)',
                backgroundColor: '#F3EFE8',
                color: '#141517',
                fontSize: '13px',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Muat Ulang Penuh
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
