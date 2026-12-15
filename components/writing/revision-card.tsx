'use client';

import { useTranslations } from 'next-intl';
import { ArrowRight, Check, X } from 'lucide-react';
import { sentenceAround } from '@/lib/writing/revision';
import type { RevisionChange, RevisionKind, RevisionStatus } from '@/types/writing';

/** Colors per kind of change: [mark behind the new words, line through the old, badge]. */
export const KIND_STYLES: Record<RevisionKind, { mark: string; strike: string; badge: string }> = {
  fix: {
    mark: 'bg-rose-500/15',
    strike: 'decoration-rose-500/70',
    badge: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  },
  chinese: {
    mark: 'bg-amber-500/20',
    strike: 'decoration-amber-500/70',
    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
  recall: {
    mark: 'bg-violet-500/15',
    strike: 'decoration-violet-500/70',
    badge: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
  },
};

interface Props {
  change: RevisionChange;
  status: RevisionStatus;
  body: string;
  selected: boolean;
  onSelect: () => void;
  onDecide: (status: RevisionStatus) => void;
}

/** One suggested change: old → new, the English definition and the sentence first, then why. */
export function RevisionCard({ change, status, body, selected, onSelect, onDecide }: Props) {
  const t = useTranslations('writing');
  const style = KIND_STYLES[change.kind];
  return (
    <li
      id={`card-${change.id}`}
      onClick={onSelect}
      className={`cursor-pointer rounded-lg border px-3 py-2.5 transition-colors ${
        selected
          ? 'border-foreground/30 bg-background shadow-sm'
          : 'border-transparent hover:bg-background/60'
      } ${status === 'rejected' ? 'opacity-60' : ''}`}
    >
      <div className="flex items-center gap-2">
        <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${style.badge}`}>
          {t(`revisionKind.${change.kind}`)}
        </span>
        <span className="ml-auto flex gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDecide(status === 'accepted' ? 'pending' : 'accepted');
            }}
            aria-pressed={status === 'accepted'}
            className={`flex h-6 items-center gap-1 rounded-md px-2 text-xs ${
              status === 'accepted'
                ? 'bg-emerald-600 text-white'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            <Check className="h-3 w-3" />
            {t('accept')}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDecide(status === 'rejected' ? 'pending' : 'rejected');
            }}
            aria-pressed={status === 'rejected'}
            className={`flex h-6 items-center gap-1 rounded-md px-2 text-xs ${
              status === 'rejected'
                ? 'bg-foreground/80 text-background'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            <X className="h-3 w-3" />
            {t('reject')}
          </button>
        </span>
      </div>
      <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
        <span className={`line-through ${style.strike} text-muted-foreground`}>
          {change.original}
        </span>
        <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
        <span className={`rounded px-1 font-medium ${style.mark}`}>{change.replacement}</span>
      </p>
      {change.definition && (
        <p className="mt-1.5 text-xs leading-5">
          {change.expression && <span className="font-semibold">{change.expression}: </span>}
          {change.definition}
        </p>
      )}
      <p className="mt-1 text-xs italic leading-5 text-muted-foreground">
        {sentenceAround(body, change.start, change.end)}
      </p>
      {change.reason && (
        <p className="mt-1 text-xs leading-5 text-foreground/80">{change.reason}</p>
      )}
    </li>
  );
}
