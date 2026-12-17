'use client';

import React, { useState } from 'react';
import { Moon, Palette, Sun } from 'lucide-react';
import type { ThemeAccent, ThemeMode } from '@/lib/schemas';
import { useClinicSession } from '@/hooks/useClinicSession';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { cn } from '@/lib/utils/cn';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/ToastProvider';

const ACCENT_OPTIONS: Array<{
  key: ThemeAccent;
  label: string;
  desc: string;
  swatch: string;
}> = [
  {
    key: 'champagne',
    label: 'Champagne Gold',
    desc: 'Hangat & eksklusif — palet signature Blossomé',
    swatch: '#A6824B',
  },
  {
    key: 'sage',
    label: 'Sage Emerald',
    desc: 'Botani medis yang menenangkan dan presisi',
    swatch: '#2D6A54',
  },
  {
    key: 'rosewood',
    label: 'Muted Rosewood',
    desc: 'Sentuhan estetika lembut dan elegan',
    swatch: '#8B4E56',
  },
];

export function ThemeSettings() {
  const { session, refreshSession } = useClinicSession();
  const { pushToast } = useToast();
  const profile = session.profile;

  const [mode, setMode] = useState<ThemeMode>(
    profile?.theme_config.mode ?? 'light',
  );
  const [accent, setAccent] = useState<ThemeAccent>(
    profile?.theme_config.accent ?? 'champagne',
  );
  const [saving, setSaving] = useState(false);

  if (!profile) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await getClinicRepository().updateThemeConfig(profile.id, { mode, accent });
      await refreshSession();
      pushToast('Preferensi tema dan warna aksen disimpan.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan tema.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-surface border border-hairline rounded-2xl overflow-hidden max-w-2xl">
      <div className="px-6 py-4 border-b border-hairline flex items-center gap-2">
        <Palette className="h-4 w-4 text-accent" />
        <h2 className="font-display text-xl font-semibold">
          Tema &amp; Mode Layar
        </h2>
      </div>

      <div className="p-6 space-y-6">
        <div className="space-y-2.5">
          <p className="text-xs font-medium text-ink-secondary">Mode Tampilan</p>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode('light')}
              className={cn(
                'p-4 rounded-xl border text-left luxury-transition flex items-center gap-3',
                mode === 'light'
                  ? 'border-accent bg-accent-soft'
                  : 'border-hairline bg-canvas',
              )}
            >
              <Sun className="h-4 w-4 text-accent" />
              <div>
                <p className="text-sm font-semibold">Warm Alabaster (Light)</p>
                <p className="text-[11px] text-ink-muted">Terang &amp; bersih</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode('dark')}
              className={cn(
                'p-4 rounded-xl border text-left luxury-transition flex items-center gap-3',
                mode === 'dark'
                  ? 'border-accent bg-accent-soft'
                  : 'border-hairline bg-canvas',
              )}
            >
              <Moon className="h-4 w-4 text-accent" />
              <div>
                <p className="text-sm font-semibold">Deep Charcoal (Dark)</p>
                <p className="text-[11px] text-ink-muted">Nyaman di ruangan redup</p>
              </div>
            </button>
          </div>
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-medium text-ink-secondary">Palet Warna Aksen</p>
          <div className="grid gap-2.5">
            {ACCENT_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setAccent(opt.key)}
                className={cn(
                  'p-3.5 rounded-xl border text-left luxury-transition flex items-center justify-between gap-3',
                  accent === opt.key
                    ? 'border-accent bg-accent-soft'
                    : 'border-hairline bg-canvas',
                )}
              >
                <div className="flex items-center gap-3">
                  <span
                    className="h-6 w-6 rounded-full border border-hairline shrink-0"
                    style={{ backgroundColor: opt.swatch }}
                  />
                  <div>
                    <p className="text-sm font-semibold">{opt.label}</p>
                    <p className="text-[11px] text-ink-muted">{opt.desc}</p>
                  </div>
                </div>
                {accent === opt.key && (
                  <span className="text-xs font-semibold text-accent">Dipilih</span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="px-6 py-3.5 border-t border-hairline bg-subtle/25 flex justify-end">
        <Button loading={saving} onClick={handleSave}>
          Simpan Preferensi Tema
        </Button>
      </div>
    </div>
  );
}
