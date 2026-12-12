'use client';

import { useEffect } from 'react';
import { useTheme } from 'next-themes';
import { BACKGROUND_HEX } from '@/lib/theme-colors';

/**
 * Keeps the installed app's title bar the color of the page. The theme-color tags from the layout
 * follow the system setting; this also follows a light or dark theme chosen in the app.
 */
export function ThemeColorSync() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (resolvedTheme !== 'light' && resolvedTheme !== 'dark') return;
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      meta.content = BACKGROUND_HEX[resolvedTheme];
    }
  }, [resolvedTheme]);

  return null;
}
