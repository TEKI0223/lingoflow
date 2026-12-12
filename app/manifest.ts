import type { MetadataRoute } from 'next';
import { BACKGROUND_HEX } from '@/lib/theme-colors';

/** Lets Chrome (or Safari) install LingoFlow as an app in its own window with a Dock icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'LingoFlow',
    short_name: 'LingoFlow',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    // Before a page sets its own (layout.tsx), the window takes the light page color.
    background_color: BACKGROUND_HEX.light,
    theme_color: BACKGROUND_HEX.light,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
