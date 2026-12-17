'use client';

import React, { useEffect } from 'react';
import { applyThemeToDocument, DEFAULT_THEME_CONFIG } from '@/hooks/useThemeConfig';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    applyThemeToDocument(DEFAULT_THEME_CONFIG);
  }, []);

  return <>{children}</>;
}
