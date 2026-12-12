import type { MetadataRoute } from 'next';

/** Lets Chrome (or Safari) install LingoFlow as an app in its own window with a Dock icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'LingoFlow',
    short_name: 'LingoFlow',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0a0a0a',
    theme_color: '#4f46e5',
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
