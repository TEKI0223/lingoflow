import { Suspense } from 'react';
import { WritingProvider } from '@/components/writing/writing-context';
import { WritingSidebar } from '@/components/writing/writing-sidebar';

/** The writing pages: topics and their versions on the left, the open one on the right. */
export default function WritingLayout({ children }: { children: React.ReactNode }) {
  return (
    <WritingProvider>
      <div className="flex h-full">
        <aside className="w-64 shrink-0 overflow-y-auto border-r border-border bg-muted/20">
          <Suspense>
            <WritingSidebar />
          </Suspense>
        </aside>
        <div className="min-w-0 flex-1 overflow-y-auto">
          <Suspense>{children}</Suspense>
        </div>
      </div>
    </WritingProvider>
  );
}
