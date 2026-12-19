'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Moon, Palette, Pipette, RotateCcw, Sun } from 'lucide-react';
import type { SurfaceTone, ThemeAccent, ThemeConfig, ThemeMode } from '@/lib/schemas';
import { useClinicSession } from '@/hooks/useClinicSession';
import { applyThemeToDocument, DEFAULT_THEME_CONFIG } from '@/hooks/useThemeConfig';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { cn } from '@/lib/utils/cn';
import {
  ACCENT_PRESETS,
  normalizeHexColor,
  QUICK_CUSTOM_SWATCHES,
  resolveAccentHex,
  SURFACE_PRESETS,
} from '@/lib/utils/theme-colors';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { TextInput } from '@/components/ui/Field';
import { useToast } from '@/components/ui/ToastProvider';

export function ThemeSettings() {
  const { session, refreshSession } = useClinicSession();
  const { pushToast } = useToast();
  const profile = session.profile;

  const initialMode: ThemeMode = profile?.theme_config.mode ?? 'light';
  const initialAccent: ThemeAccent = profile?.theme_config.accent ?? 'champagne';
  const initialSurface: SurfaceTone = profile?.theme_config.surface ?? 'warm';
  const initialCustom =
    normalizeHexColor(profile?.theme_config.custom_accent ?? '') ?? '#A6824B';

  const [mode, setMode] = useState<ThemeMode>(initialMode);
  const [accent, setAccent] = useState<ThemeAccent>(initialAccent);
  const [surface, setSurface] = useState<SurfaceTone>(initialSurface);
  const [customHex, setCustomHex] = useState<string>(initialCustom);
  const [hexInput, setHexInput] = useState<string>(initialCustom);
  const [saving, setSaving] = useState(false);

  const savedConfigRef = useRef<ThemeConfig>(
    profile?.theme_config ?? DEFAULT_THEME_CONFIG,
  );
  savedConfigRef.current = profile?.theme_config ?? DEFAULT_THEME_CONFIG;
  const didSaveRef = useRef(false);

  // Instant live preview when user adjusts mode, surface, or accent color
  useEffect(() => {
    const draft: ThemeConfig = {
      mode,
      accent,
      surface,
      custom_accent: accent === 'custom' ? customHex : (profile?.theme_config.custom_accent ?? null),
    };
    applyThemeToDocument(draft, false);
  }, [mode, accent, surface, customHex, profile?.theme_config.custom_accent]);

  // Restore saved theme if user leaves without saving
  useEffect(() => {
    return () => {
      if (!didSaveRef.current) {
        applyThemeToDocument(savedConfigRef.current, false);
      }
    };
  }, []);

  if (!profile) return null;

  const activeAccentHex = resolveAccentHex(accent, mode, customHex);

  const handleHexInputChange = (raw: string) => {
    setHexInput(raw);
    const normalized = normalizeHexColor(raw);
    if (normalized) {
      setCustomHex(normalized);
      setAccent('custom');
    }
  };

  const handleColorPickerChange = (raw: string) => {
    const normalized = normalizeHexColor(raw);
    if (normalized) {
      setCustomHex(normalized);
      setHexInput(normalized);
      setAccent('custom');
    }
  };

  const handleReset = () => {
    setMode(DEFAULT_THEME_CONFIG.mode);
    setAccent(DEFAULT_THEME_CONFIG.accent);
    setSurface(DEFAULT_THEME_CONFIG.surface ?? 'warm');
    setCustomHex('#A6824B');
    setHexInput('#A6824B');
  };

  const handleSave = async () => {
    if (accent === 'custom' && !normalizeHexColor(hexInput)) {
      pushToast('Format warna hex harus #RRGGBB (contoh: #A6824B).', 'error');
      return;
    }

    const nextConfig: ThemeConfig = {
      mode,
      accent,
      surface,
      custom_accent: accent === 'custom' ? (normalizeHexColor(hexInput) ?? customHex) : null,
    };

    setSaving(true);
    try {
      await getClinicRepository().updateThemeConfig(profile.id, nextConfig);
      didSaveRef.current = true;
      savedConfigRef.current = nextConfig;
      applyThemeToDocument(nextConfig, true);
      await refreshSession();
      pushToast('Preferensi tema dan warna berhasil disimpan.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal menyimpan tema.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-surface border border-hairline rounded-2xl overflow-hidden max-w-3xl">
      <div className="px-6 py-4 border-b border-hairline flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Palette className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
          <h2 className="font-display text-xl font-semibold text-ink-primary truncate">
            Tema &amp; Warna Tampilan
          </h2>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-ink-muted shrink-0">
          <span
            className="h-3 w-3 rounded-full border border-hairline"
            style={{ backgroundColor: activeAccentHex }}
          />
          {activeAccentHex}
        </span>
      </div>

      <div className="p-6 space-y-6">
        {/* Live Component Preview */}
        <div className="rounded-2xl border border-hairline bg-canvas p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge tone="accent">Pratinjau Aktif</Badge>
              <span className="text-xs font-semibold text-ink-primary">
                {mode === 'light' ? 'Mode Terang' : 'Mode Gelap'} •{' '}
                {SURFACE_PRESETS.find((s) => s.key === surface)?.label ?? 'Hangat'}
              </span>
            </div>
            <button
              type="button"
              className="px-3 py-1.5 rounded-xl bg-accent text-accent-ink text-xs font-semibold pointer-events-none"
            >
              Tombol Utama
            </button>
          </div>
          <p className="text-xs text-ink-secondary leading-relaxed prose-justify">
            Perubahan warna diterapkan langsung sebagai pratinjau agar Anda dapat menilai kontras teks, latar permukaan, dan aksen tombol sebelum menekan tombol simpan.
          </p>
        </div>

        {/* Mode Layar */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-ink-secondary uppercase tracking-[0.08em]">
            Mode Layar
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode('light')}
              className={cn(
                'p-4 rounded-xl border text-left luxury-transition flex items-center justify-between gap-3',
                mode === 'light'
                  ? 'border-accent bg-accent-soft ring-1 ring-accent/25'
                  : 'border-hairline bg-canvas hover:border-accent/40',
              )}
            >
              <div className="flex items-center gap-3">
                <Sun className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
                <div>
                  <p className="text-sm font-semibold text-ink-primary">Terang (Light)</p>
                  <p className="text-[11px] text-ink-muted">Jelas untuk pencahayaan ruangan klinik</p>
                </div>
              </div>
              {mode === 'light' && <Check className="h-4 w-4 text-accent shrink-0" />}
            </button>

            <button
              type="button"
              onClick={() => setMode('dark')}
              className={cn(
                'p-4 rounded-xl border text-left luxury-transition flex items-center justify-between gap-3',
                mode === 'dark'
                  ? 'border-accent bg-accent-soft ring-1 ring-accent/25'
                  : 'border-hairline bg-canvas hover:border-accent/40',
              )}
            >
              <div className="flex items-center gap-3">
                <Moon className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
                <div>
                  <p className="text-sm font-semibold text-ink-primary">Gelap (Dark)</p>
                  <p className="text-[11px] text-ink-muted">Nyaman di ruangan redup</p>
                </div>
              </div>
              {mode === 'dark' && <Check className="h-4 w-4 text-accent shrink-0" />}
            </button>
          </div>
        </div>

        {/* Nuansa Permukaan */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-ink-secondary uppercase tracking-[0.08em]">
            Nuansa Permukaan
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {SURFACE_PRESETS.map((item) => {
              const selected = surface === item.key;
              const dots = mode === 'dark' ? item.darkPreview : item.lightPreview;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSurface(item.key)}
                  className={cn(
                    'p-3.5 rounded-xl border text-left luxury-transition space-y-2.5',
                    selected
                      ? 'border-accent bg-accent-soft ring-1 ring-accent/25'
                      : 'border-hairline bg-canvas hover:border-accent/40',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center -space-x-1">
                      {dots.map((hex) => (
                        <span
                          key={hex}
                          className="h-4 w-4 rounded-full border border-hairline"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    {selected && <Check className="h-3.5 w-3.5 text-accent shrink-0" />}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-ink-primary">{item.label}</p>
                    <p className="text-[11px] text-ink-muted">
                      {mode === 'dark' ? item.darkLabel : item.lightLabel}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Palet Warna Aksen */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-ink-secondary uppercase tracking-[0.08em]">
            Warna Aksen
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {ACCENT_PRESETS.map((opt) => {
              const swatch = mode === 'dark' ? opt.darkHex : opt.lightHex;
              const selected = accent === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setAccent(opt.key)}
                  className={cn(
                    'p-3.5 rounded-xl border text-left luxury-transition flex items-start justify-between gap-3',
                    selected
                      ? 'border-accent bg-accent-soft ring-1 ring-accent/25'
                      : 'border-hairline bg-canvas hover:border-accent/40',
                  )}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className="h-6 w-6 rounded-full border border-hairline shrink-0 mt-0.5"
                      style={{ backgroundColor: swatch }}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink-primary truncate">
                        {opt.label}
                      </p>
                      <p className="text-[11px] text-ink-muted leading-snug prose-justify">
                        {opt.desc}
                      </p>
                    </div>
                  </div>
                  {selected && <Check className="h-4 w-4 text-accent shrink-0 mt-0.5" />}
                </button>
              );
            })}
          </div>

          {/* Custom Accent Color Picker */}
          <div
            className={cn(
              'mt-3 p-4 rounded-xl border space-y-3 luxury-transition',
              accent === 'custom'
                ? 'border-accent bg-accent-soft ring-1 ring-accent/25'
                : 'border-hairline bg-canvas',
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Pipette className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
                <div>
                  <p className="text-sm font-semibold text-ink-primary">Warna Kustom (Bebas)</p>
                  <p className="text-[11px] text-ink-muted">
                    Pilih warna bebas sesuai identitas klinik; kontras teks disesuaikan otomatis.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pilih warna aksen kustom"
                  value={customHex}
                  onChange={(e) => handleColorPickerChange(e.target.value)}
                  className="h-9 w-10 rounded-lg border border-hairline bg-transparent cursor-pointer p-0.5"
                />
                <TextInput
                  value={hexInput}
                  onChange={(e) => handleHexInputChange(e.target.value)}
                  placeholder="#A6824B"
                  className="w-28 font-mono text-xs uppercase"
                  aria-label="Kode warna hex kustom"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-ink-muted">Cepat:</span>
              {QUICK_CUSTOM_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  title={hex}
                  aria-label={`Pilih warna ${hex}`}
                  onClick={() => handleColorPickerChange(hex)}
                  className={cn(
                    'h-6 w-6 rounded-full border luxury-transition active:scale-95',
                    accent === 'custom' && customHex === hex
                      ? 'border-ink-primary ring-2 ring-accent/40 scale-110'
                      : 'border-hairline',
                  )}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="px-6 py-3.5 border-t border-hairline bg-subtle/25 flex flex-wrap items-center justify-between gap-2.5">
        <Button variant="ghost" size="sm" onClick={handleReset}>
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset Default</span>
        </Button>
        <Button loading={saving} onClick={() => void handleSave()}>
          Simpan Preferensi Tema
        </Button>
      </div>
    </div>
  );
}
