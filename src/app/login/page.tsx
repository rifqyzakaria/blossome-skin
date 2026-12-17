'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { LoginSchema } from '@/lib/schemas';
import { useClinicSession } from '@/hooks/useClinicSession';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Field';
import { useToast } from '@/components/ui/ToastProvider';

const DEMO_ACCOUNTS = [
  {
    label: 'Admin Management',
    name: 'Anastasya Putri',
    email: 'admin@blossome.clinic',
    pass: 'BlossomeUser2026!',
  },
  {
    label: 'Dokter',
    name: 'dr. Clarissa Wijaya, Sp.D.V.E',
    email: 'clarissa@blossome.clinic',
    pass: 'BlossomeUser2026!',
  },
  {
    label: 'User (Pasien)',
    name: 'Sabrina Kusuma (RM-2026-0001)',
    email: 'sabrina@blossome.clinic',
    pass: 'BlossomeUser2026!',
  },
] as const;

export default function LoginPage() {
  const router = useRouter();
  const { session, loading, login } = useClinicSession();
  const { pushToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showDevAccess, setShowDevAccess] = useState(false);

  const isDemoMode = !isSupabaseConfigured();

  useEffect(() => {
    if (!loading && session.profile) {
      router.replace('/dashboard');
    }
  }, [loading, session.profile, router]);

  const handleSubmit = async (
    e?: React.FormEvent,
    overrideCreds?: { email: string; password: string },
  ) => {
    if (e) e.preventDefault();
    setErrorMsg(null);

    const targetEmail = overrideCreds?.email ?? email;
    const targetPassword = overrideCreds?.password ?? password;

    const parsed = LoginSchema.safeParse({
      email: targetEmail.trim(),
      password: targetPassword,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Periksa email dan password Anda.');
      return;
    }

    setSubmitting(true);
    try {
      const rateRes = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: parsed.data.email,
          password: parsed.data.password,
        }),
      });
      if (!rateRes.ok) {
        const payload = (await rateRes.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(payload.error ?? 'Akses login ditolak.');
      }

      const next = await login(parsed.data.email, parsed.data.password);
      pushToast(`Selamat datang, ${next.profile?.full_name ?? 'Pengguna'}.`, 'success');
      router.replace('/dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk ke sistem.';
      setErrorMsg(msg);
      pushToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink-primary grid lg:grid-cols-12">
      {/* Editorial Brand Canvas */}
      <section className="hidden lg:flex lg:col-span-6 flex-col justify-between p-12 border-r border-hairline bg-subtle/40 relative overflow-hidden">
        <BrandLogo
          variant="lockup"
          size="md"
          subtitle="Dermatology & Aesthetic Practice"
        />

        <div className="max-w-lg space-y-6">
          <BrandLogo variant="full" size="lg" />
          <div className="space-y-4">
            <p className="text-[11px] uppercase tracking-[0.18em] text-accent font-medium">
              Clinic Management System v2.0
            </p>
            <h1 className="font-display text-5xl font-semibold text-ink-primary leading-[1.08]">
              Ketelitian klinis dalam setiap jadwal, tindakan, dan catatan keuangan.
            </h1>
            <p className="text-sm text-ink-secondary leading-relaxed max-w-md">
              Dirancang dengan arsitektur transaksi atomik, isolasi hak akses berbasis peran,
              dan pemantauan stok BHP secara langsung.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-6 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-accent" strokeWidth={1.75} />
            ISO/IEC 27001 Audit &amp; RLS
          </span>
          <span>Zona Waktu: WIB (Asia/Jakarta)</span>
        </div>
      </section>

      {/* Authentication Panel */}
      <section className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-7">
          <div className="space-y-2">
            <div className="lg:hidden mb-4">
              <BrandLogo variant="lockup" size="sm" subtitle="Aesthetic Clinic" />
            </div>
            <h2 className="font-display text-3xl font-semibold text-ink-primary">
              Masuk ke Ruang Kerja
            </h2>
            <p className="text-sm text-ink-secondary">
              Gunakan kredensial akun klinik Anda untuk melanjutkan.
            </p>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <Field label="Alamat Email" htmlFor="login-email" required>
              <TextInput
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="nama@blossome.clinic"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </Field>

            <Field label="Password" htmlFor="login-password" required>
              <div className="relative">
                <TextInput
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </Field>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              loading={submitting}
              className="w-full"
            >
              <Lock className="h-4 w-4" strokeWidth={1.75} />
              <span>Masuk Sekarang</span>
            </Button>
          </form>

          {isDemoMode && (
            <div className="pt-4 border-t border-hairline space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                  Akses Demo Cepat (Local Mode)
                </p>
                <button
                  type="button"
                  onClick={() => setShowDevAccess((v) => !v)}
                  className="text-[11px] text-ink-muted hover:text-accent underline underline-offset-2"
                >
                  {showDevAccess ? 'Tutup Dev Access' : 'Dev Access'}
                </button>
              </div>

              <div className="grid gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword(acc.pass);
                      void handleSubmit(undefined, {
                        email: acc.email,
                        password: acc.pass,
                      });
                    }}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-surface border border-hairline hover:border-accent/50 text-left luxury-transition"
                  >
                    <div>
                      <p className="text-xs font-semibold text-ink-primary">
                        {acc.label}
                      </p>
                      <p className="text-[11px] text-ink-muted">{acc.name}</p>
                    </div>
                    <span className="text-[11px] font-medium text-accent">
                      Masuk &rarr;
                    </span>
                  </button>
                ))}
              </div>

              {showDevAccess && (
                <div className="rounded-xl border border-hairline bg-subtle/60 p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-ink-primary">
                    <KeyRound className="h-3.5 w-3.5 text-accent" />
                    <span>Superuser (Tersembunyi dari Role Lain)</span>
                  </div>
                  <p className="text-[11px] text-ink-secondary">
                    Akun Superuser tidak tampil di daftar publik dan hanya dapat diakses melalui kredensial ini.
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setEmail('superuser@blossome.clinic');
                      setPassword('BlossomeSuper2026!');
                      void handleSubmit(undefined, {
                        email: 'superuser@blossome.clinic',
                        password: 'BlossomeSuper2026!',
                      });
                    }}
                  >
                    Masuk sebagai Superuser
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
