import type { SurfaceTone, ThemeAccent, ThemeConfig, ThemeMode } from '@/lib/schemas';

export interface AccentPresetMeta {
  key: Exclude<ThemeAccent, 'custom'>;
  label: string;
  desc: string;
  lightHex: string;
  darkHex: string;
}

export const ACCENT_PRESETS: readonly AccentPresetMeta[] = [
  {
    key: 'champagne',
    label: 'Champagne Gold',
    desc: 'Palet hangat signature Blossomé dengan kesan klasik dan tenang.',
    lightHex: '#A6824B',
    darkHex: '#C8A66E',
  },
  {
    key: 'sage',
    label: 'Sage Emerald',
    desc: 'Nuansa botani klinis yang sejuk, bersih, dan terpercaya.',
    lightHex: '#2D6A54',
    darkHex: '#5BA388',
  },
  {
    key: 'rosewood',
    label: 'Muted Rosewood',
    desc: 'Sentuhan estetika lembut yang hangat dan elegan.',
    lightHex: '#8B4E56',
    darkHex: '#C8838B',
  },
  {
    key: 'ocean',
    label: 'Coastal Navy',
    desc: 'Biru laut kalem yang profesional untuk fokus operasional.',
    lightHex: '#2C5C78',
    darkHex: '#6AA1C2',
  },
  {
    key: 'terracotta',
    label: 'Warm Terracotta',
    desc: 'Aksen bumi lembut yang memberi karakter hangat dan modern.',
    lightHex: '#A65D43',
    darkHex: '#D18C73',
  },
  {
    key: 'slate',
    label: 'Mineral Slate',
    desc: 'Abu kebiruan netral untuk tampilan minimal dan tajam.',
    lightHex: '#475569',
    darkHex: '#94A3B8',
  },
  {
    key: 'plum',
    label: 'Velvet Plum',
    desc: 'Ungu gelap halus yang memberi kesan privat dan eksklusif.',
    lightHex: '#6B4C6A',
    darkHex: '#B68DB5',
  },
] as const;

export const QUICK_CUSTOM_SWATCHES = [
  '#B45309',
  '#0F766E',
  '#1D4ED8',
  '#BE185D',
  '#4F46E5',
  '#374151',
] as const;

export interface SurfacePresetMeta {
  key: SurfaceTone;
  label: string;
  lightLabel: string;
  darkLabel: string;
  lightPreview: [string, string, string];
  darkPreview: [string, string, string];
  light: Record<string, string>;
  dark: Record<string, string>;
}

export const SURFACE_PRESETS: readonly SurfacePresetMeta[] = [
  {
    key: 'warm',
    label: 'Hangat',
    lightLabel: 'Warm Alabaster',
    darkLabel: 'Deep Charcoal',
    lightPreview: ['#FAF8F5', '#FFFFFF', '#F3EFE8'],
    darkPreview: ['#141517', '#1B1D20', '#23262B'],
    light: {
      '--bg-canvas': '#FAF8F5',
      '--bg-surface': '#FFFFFF',
      '--bg-subtle': '#F3EFE8',
      '--ink-primary': '#141517',
      '--ink-secondary': '#555860',
      '--ink-muted': '#7B7E85',
      '--border-hairline': 'rgba(20, 21, 23, 0.09)',
    },
    dark: {
      '--bg-canvas': '#141517',
      '--bg-surface': '#1B1D20',
      '--bg-subtle': '#23262B',
      '--ink-primary': '#F5F2EC',
      '--ink-secondary': '#A9ACB5',
      '--ink-muted': '#7C808B',
      '--border-hairline': 'rgba(250, 248, 245, 0.10)',
    },
  },
  {
    key: 'pure',
    label: 'Netral',
    lightLabel: 'Crisp Gallery',
    darkLabel: 'Pure Obsidian',
    lightPreview: ['#F7F7F8', '#FFFFFF', '#EFEFF1'],
    darkPreview: ['#0E0F12', '#16181D', '#1F2229'],
    light: {
      '--bg-canvas': '#F7F7F8',
      '--bg-surface': '#FFFFFF',
      '--bg-subtle': '#EFEFF1',
      '--ink-primary': '#111214',
      '--ink-secondary': '#4D5159',
      '--ink-muted': '#737882',
      '--border-hairline': 'rgba(17, 18, 20, 0.10)',
    },
    dark: {
      '--bg-canvas': '#0E0F12',
      '--bg-surface': '#16181D',
      '--bg-subtle': '#1F2229',
      '--ink-primary': '#F4F4F5',
      '--ink-secondary': '#A5ABB6',
      '--ink-muted': '#79808C',
      '--border-hairline': 'rgba(244, 244, 245, 0.11)',
    },
  },
  {
    key: 'cool',
    label: 'Sejuk',
    lightLabel: 'Mist Pearl',
    darkLabel: 'Midnight Slate',
    lightPreview: ['#F4F6F9', '#FFFFFF', '#EBF0F5'],
    darkPreview: ['#0F141C', '#161D28', '#1F2836'],
    light: {
      '--bg-canvas': '#F4F6F9',
      '--bg-surface': '#FFFFFF',
      '--bg-subtle': '#EBF0F5',
      '--ink-primary': '#101824',
      '--ink-secondary': '#4B5668',
      '--ink-muted': '#727F91',
      '--border-hairline': 'rgba(16, 24, 36, 0.10)',
    },
    dark: {
      '--bg-canvas': '#0F141C',
      '--bg-surface': '#161D28',
      '--bg-subtle': '#1F2836',
      '--ink-primary': '#EEF2F7',
      '--ink-secondary': '#9EAAB9',
      '--ink-muted': '#748296',
      '--border-hairline': 'rgba(238, 242, 247, 0.11)',
    },
  },
] as const;

export function normalizeHexColor(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('')
      .toUpperCase();
    return `#${expanded}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeHexColor(hex) ?? '#A6824B';
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  return [r, g, b];
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function resolveAccessibleInk(hex: string): '#FAF8F5' | '#141517' {
  const lum = getRelativeLuminance(hex);
  const contrastWithLight = (0.94 + 0.05) / (lum + 0.05);
  const contrastWithDark = (lum + 0.05) / (0.008 + 0.05);
  return contrastWithLight >= contrastWithDark ? '#FAF8F5' : '#141517';
}

export function shiftHexLuminance(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const adjust = (c: number) => {
    const next = amount >= 0 ? c + (255 - c) * amount : c * (1 + amount);
    return Math.max(0, Math.min(255, Math.round(next)))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${adjust(r)}${adjust(g)}${adjust(b)}`.toUpperCase();
}

export function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function resolveAccentHex(
  accent: ThemeAccent,
  mode: ThemeMode,
  customAccent?: string | null,
): string {
  if (accent === 'custom') {
    return normalizeHexColor(customAccent ?? '') ?? (mode === 'dark' ? '#C8A66E' : '#A6824B');
  }
  const preset = ACCENT_PRESETS.find((p) => p.key === accent) ?? ACCENT_PRESETS[0]!;
  return mode === 'dark' ? preset.darkHex : preset.lightHex;
}

export function resolveThemeCssVars(config: ThemeConfig): Record<string, string> {
  const mode: ThemeMode = config.mode === 'dark' ? 'dark' : 'light';
  const surfaceKey: SurfaceTone = config.surface ?? 'warm';
  const surface =
    SURFACE_PRESETS.find((s) => s.key === surfaceKey) ?? SURFACE_PRESETS[0]!;
  const surfaceVars = mode === 'dark' ? surface.dark : surface.light;

  const primary = resolveAccentHex(config.accent, mode, config.custom_accent);
  const hover = shiftHexLuminance(primary, mode === 'dark' ? 0.14 : -0.14);
  const soft = hexToRgba(primary, mode === 'dark' ? 0.18 : 0.12);
  const ink = resolveAccessibleInk(primary);

  return {
    ...surfaceVars,
    '--accent-primary': primary,
    '--accent-hover': hover,
    '--accent-soft': soft,
    '--accent-ink': ink,
  };
}
