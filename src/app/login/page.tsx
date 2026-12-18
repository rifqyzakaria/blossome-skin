'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import { LoginSchema } from '@/lib/schemas';
import { useClinicSession } from '@/hooks/useClinicSession';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Field';
import { useToast } from '@/components/ui/ToastProvider';

const DEMO_ACCOUNTS = [
  {
    label: 'Admin',
    name: 'Anastasya Putri (@admin)',
    identifier: 'admin',
    pass: 'BlossomeUser2026!',
  },
  {
    label: 'Dokter',
    name: 'dr. Clarissa Wijaya (@drclarissa)',
    identifier: 'drclarissa',
    pass: 'BlossomeUser2026!',
  },
  {
    label: 'Perawat',
    name: 'Ns. Salsabila Rahma (@salsabila)',
    identifier: 'salsabila',
    pass: 'BlossomeUser2026!',
  },
  {
    label: 'Marketing',
    name: 'Dinda Lestari (@dinda.mkt)',
    identifier: 'dinda.mkt',
    pass: 'BlossomeUser2026!',
  },
  {
    label: 'Pasien',
    name: 'Sabrina Kusuma (@sabrina)',
    identifier: 'sabrina',
    pass: 'BlossomeUser2026!',
  },
] as const;

export default function LoginPage() {
  const router = useRouter();
  const { session, loading, login } = useClinicSession();
  const { pushToast } = useToast();

  const [identifier, setIdentifier] = useState('');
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
    overrideCreds?: { identifier: string; password: string },
  ) => {
    if (e) e.preventDefault();
    setErrorMsg(null);

    const targetIdentifier = overrideCreds?.identifier ?? identifier;
    const targetPassword = overrideCreds?.password ?? password;

    const parsed = LoginSchema.safeParse({
      identifier: targetIdentifier.trim(),
      password: targetPassword,
    });
    if (!parsed.success) {
      setErrorMsg(
        parsed.error.issues[0]?.message ?? 'Periksa akun dan password Anda.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const rateRes = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: parsed.data.identifier,
          password: parsed.data.password,
        }),
      });
      if (!rateRes.ok) {
        const payload = (await rateRes.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(payload.error ?? 'Akses login ditolak.');
      }

      const next = await login(parsed.data.identifier, parsed.data.password);
      if (!next.profile) {
        throw new Error('Profil akun tidak ditemukan atau tidak aktif.');
      }
      pushToast(`Selamat datang, ${next.profile.full_name}.`, 'success');
      if (!isDemoMode && typeof window !== 'undefined') {
        window.location.replace('/dashboard');
      } else {
        router.replace('/dashboard');
      }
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
      <section className="hidden lg:flex lg:col-span-5 flex-col justify-between p-12 border-r border-hairline bg-subtle/35">
        <BrandLogo variant="lockup" size="md" />
        <div className="flex items-center justify-center py-12">
          <BrandLogo variant="full" size="lg" />
        </div>
        <p className="text-xs text-ink-muted">Blossomé Clinic • WIB (Asia/Jakarta)</p>
      </section>

      <section className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden mb-2">
            <BrandLogo variant="lockup" size="sm" />
          </div>
          <h1 className="font-display text-3xl font-semibold text-ink-primary">
            Masuk
          </h1>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <Field label="Username, Email, atau No. HP" htmlFor="login-identifier" required>
              <TextInput
                id="login-identifier"
                type="text"
                autoComplete="username"
                placeholder="username / email / 08xxx"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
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
              <span>Masuk</span>
            </Button>
          </form>

          {isDemoMode && (
            <div className="pt-4 border-t border-hairline space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted font-medium">
                  Akun Demo
                </p>
                <button
                  type="button"
                  onClick={() => setShowDevAccess((v) => !v)}
                  className="text-[11px] text-ink-muted hover:text-accent underline underline-offset-2"
                >
                  {showDevAccess ? 'Tutup' : 'Superuser'}
                </button>
              </div>

              <div className="grid gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.identifier}
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setIdentifier(acc.identifier);
                      setPassword(acc.pass);
                      void handleSubmit(undefined, {
                        identifier: acc.identifier,
                        password: acc.pass,
                      });
                    }}
                    className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-surface border border-hairline hover:border-accent/50 text-left luxury-transition"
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
                <div className="rounded-xl border border-hairline bg-subtle/60 p-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-ink-primary">
                    <KeyRound className="h-3.5 w-3.5 text-accent" />
                    <span>Superuser (@superuser)</span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setIdentifier('superuser');
                      setPassword('BlossomeSuper2026!');
                      void handleSubmit(undefined, {
                        identifier: 'superuser',
                        password: 'BlossomeSuper2026!',
                      });
                    }}
                  >
                    Masuk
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
