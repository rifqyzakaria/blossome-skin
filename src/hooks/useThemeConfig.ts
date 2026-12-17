'use client';

import { useEffect } from 'react';
import type { ThemeConfig } from '@/lib/schemas';

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  mode: 'light',
  accent: 'champagne',
};

export function applyThemeToDocument(config: ThemeConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', config.mode);
  root.setAttribute('data-accent', config.accent);
  if (config.mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function useThemeConfig(config: ThemeConfig | undefined) {
  useEffect(() => {
    applyThemeToDocument(config ?? DEFAULT_THEME_CONFIG);
  }, [config]);
}
