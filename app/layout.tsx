import type { Metadata, Viewport } from 'next';
import { ThemeColorSync } from '@/components/theme-color-sync';
import { ThemeProvider } from '@/components/theme-provider';
import { BACKGROUND_HEX } from '@/lib/theme-colors';

export const metadata: Metadata = {
  title: 'LingoFlow',
  description: 'AI-powered English shadowing practice and intensive reading tool',
};

// The installed app's title bar takes this color (ThemeColorSync follows the theme chosen in the app).
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: BACKGROUND_HEX.light },
    { media: '(prefers-color-scheme: dark)', color: BACKGROUND_HEX.dark },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html suppressHydrationWarning>
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <ThemeColorSync />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
