'use client';

import { useEffect } from 'react';
import { ThemeConfigSchema, type ThemeConfig } from '@/lib/schemas';
import { resolveThemeCssVars } from '@/lib/utils/theme-colors';

const THEME_CACHE_KEY = 'blossome_theme_cache_v1';

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  mode: 'light',
  accent: 'champagne',
  surface: 'warm',
  custom_accent: null,
};

export function readCachedThemeConfig(): ThemeConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(THEME_CACHE_KEY);
    if (!raw) return null;
    const parsed = ThemeConfigSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function applyThemeToDocument(config: ThemeConfig, persist = true): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const surface = config.surface ?? 'warm';
  root.setAttribute('data-theme', config.mode);
  root.setAttribute('data-accent', config.accent);
  root.setAttribute('data-surface', surface);

  if (config.mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  const vars = resolveThemeCssVars(config);
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }

  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor && vars['--bg-canvas']) {
    metaThemeColor.setAttribute('content', vars['--bg-canvas']);
  }

  if (persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_CACHE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function useThemeConfig(config: ThemeConfig | undefined) {
  useEffect(() => {
    if (!config) {
      applyThemeToDocument(readCachedThemeConfig() ?? DEFAULT_THEME_CONFIG, false);
      return;
    }
    applyThemeToDocument(config, true);
  }, [config]);
}
