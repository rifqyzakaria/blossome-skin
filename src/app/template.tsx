'use client';

import React from 'react';

/**
 * Quiet-luxury route transition wrapper so every page change enters smoothly at 60fps.
 */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="animate-page-enter">{children}</div>;
}
