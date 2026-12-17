'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useClinicSession } from '@/hooks/useClinicSession';
import { BrandLogo } from '@/components/ui/BrandLogo';

export default function HomePage() {
  const router = useRouter();
  const { session, loading } = useClinicSession();

  useEffect(() => {
    if (!loading) {
      router.replace(session.profile ? '/dashboard' : '/login');
    }
  }, [loading, session.profile, router]);

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
      <div className="text-center space-y-3">
        <BrandLogo variant="full" size="md" className="mx-auto" />
        <p className="text-xs tracking-[0.18em] uppercase text-ink-muted">
          Menyiapkan sistem klinik...
        </p>
      </div>
    </div>
  );
}
