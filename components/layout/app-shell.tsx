'use client';

import { usePathname } from '@/i18n/navigation';
import { Header } from '@/components/layout/header';
import { DictionaryProvider } from '@/components/dictionary/dictionary-provider';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isVideoPage = pathname.includes('/video/');

  return (
    <DictionaryProvider>
      <div className="flex h-screen flex-col overflow-hidden">
        {!isVideoPage && <Header />}
        <main className="flex-1 overflow-auto">{children}</main>
      </div>
    </DictionaryProvider>
  );
}
