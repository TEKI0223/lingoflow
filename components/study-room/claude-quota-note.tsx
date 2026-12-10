'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { Gauge } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ClaudeQuota, QuotaWindow } from '@/lib/ai/claude-quota';

function levelClass(window: QuotaWindow | null): string {
  if (!window) return '';
  if (window.utilization >= 0.95) return 'text-red-300';
  if (window.utilization >= 0.8) return 'text-amber-300';
  return '';
}

/**
 * The Claude subscription's usage as the CLI last reported it: "5 h 35% · resets 23:10 · week
 * 64%". The tooltip says it is shared by the whole account and when it was reported.
 */
export function ClaudeQuotaNote({ quota, className }: { quota: ClaudeQuota; className?: string }) {
  const t = useTranslations('lookup');
  const format = useFormatter();
  const percent = (w: QuotaWindow) =>
    format.number(w.utilization, { style: 'percent', maximumFractionDigits: 0 });
  const time = (iso: string) => {
    const date = new Date(iso);
    const sameDay = date.toDateString() === new Date().toDateString();
    return format.dateTime(date, {
      ...(sameDay ? {} : { weekday: 'short' }),
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const { fiveHour, sevenDay } = quota;
  const hint = [
    fiveHour &&
      t('quotaFiveHourFull', {
        percent: percent(fiveHour),
        time: fiveHour.resetsAt ? time(fiveHour.resetsAt) : '—',
      }),
    sevenDay &&
      t('quotaWeekFull', {
        percent: percent(sevenDay),
        time: sevenDay.resetsAt ? time(sevenDay.resetsAt) : '—',
      }),
    t('quotaHint', { time: time(quota.checkedAt) }),
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <p title={hint} className={cn('flex items-center gap-1 text-[11px] text-white/45', className)}>
      <Gauge className="h-3 w-3 shrink-0" />
      {fiveHour && (
        <span className={levelClass(fiveHour)}>
          {t('quotaFiveHour', { percent: percent(fiveHour) })}
          {fiveHour.resetsAt && ` · ${t('quotaResets', { time: time(fiveHour.resetsAt) })}`}
        </span>
      )}
      {fiveHour && sevenDay && <span>·</span>}
      {sevenDay && (
        <span className={levelClass(sevenDay)}>
          {t('quotaWeek', { percent: percent(sevenDay) })}
        </span>
      )}
    </p>
  );
}
