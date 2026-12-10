'use client';

import { useTranslations } from 'next-intl';
import { PanelRight, RectangleHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { WatchLayout } from '@/lib/study-room/study-mode-routing';

const OPTIONS = [
  { value: 'theater', icon: RectangleHorizontal, labelKey: 'layoutTheater' },
  { value: 'list', icon: PanelRight, labelKey: 'layoutList' },
] as const;

/** Header switch between watch mode's theater and list layouts. */
export function WatchLayoutToggle({
  layout,
  onChange,
}: {
  layout: WatchLayout;
  onChange: (layout: WatchLayout) => void;
}) {
  const t = useTranslations('studyRoom');
  return (
    <div
      className="flex items-center rounded-full border border-border bg-muted/35 p-0.5"
      role="group"
      aria-label={t('layoutLabel')}
    >
      {OPTIONS.map(({ value, icon: Icon, labelKey }) => (
        <button
          key={value}
          type="button"
          onClick={() => onChange(value)}
          title={t(labelKey)}
          aria-label={t(labelKey)}
          aria-pressed={layout === value}
          className={cn(
            'flex h-7 w-8 items-center justify-center rounded-full transition-colors',
            layout === value
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  );
}
