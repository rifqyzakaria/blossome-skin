'use client';

import React, { useEffect } from 'react';
import {
  applyThemeToDocument,
  DEFAULT_THEME_CONFIG,
  readCachedThemeConfig,
} from '@/hooks/useThemeConfig';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    applyThemeToDocument(readCachedThemeConfig() ?? DEFAULT_THEME_CONFIG, false);
  }, []);

  return <>{children}</>;
}
