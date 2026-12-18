'use client';

import { useEffect, useState } from 'react';

interface PwaModeState {
  isStandalone: boolean;
  isCompactViewport: boolean;
  isPwaLayout: boolean;
}

export function usePwaMode(): PwaModeState {
  const [state, setState] = useState<PwaModeState>({
    isStandalone: false,
    isCompactViewport: false,
    isPwaLayout: false,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const compactQuery = window.matchMedia('(max-width: 1023px)');

    const sync = () => {
      const navStandalone = Boolean(
        (window.navigator as { standalone?: boolean }).standalone === true,
      );
      const isStandalone = standaloneQuery.matches || navStandalone;
      const isCompactViewport = compactQuery.matches;
      setState({
        isStandalone,
        isCompactViewport,
        isPwaLayout: isStandalone || isCompactViewport,
      });
    };

    sync();
    standaloneQuery.addEventListener('change', sync);
    compactQuery.addEventListener('change', sync);

    return () => {
      standaloneQuery.removeEventListener('change', sync);
      compactQuery.removeEventListener('change', sync);
    };
  }, []);

  return state;
}
