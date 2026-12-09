'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { BookOpen, History } from 'lucide-react';
import { formatTime } from '@/lib/utils/format';
import { findEntriesForSelection, normalizeText } from '@/lib/dictionary/entries';
import type { WordLookup } from '@/types/lookup';
import { usePocketDictionary } from './dictionary-provider';

interface PriorLookupHintProps {
  /** Text currently selected in the subtitles (before a lookup is made). */
  selectionText: string;
  /** The lookup the card is showing, if any; its own record is left out. */
  activeLookup: WordLookup | null;
  videoExtId: string;
}

/**
 * Above the cinema lookup card: says when the selected word was looked up
 * before (any video, any inflected form) and shows the last explanation, so
 * the old record can be reviewed before querying again.
 */
export function PriorLookupHint({ selectionText, activeLookup, videoExtId }: PriorLookupHintProps) {
  const t = useTranslations('dictionary');
  const dict = usePocketDictionary();

  const prior = useMemo(() => {
    if (!dict) return null;
    const entries = activeLookup
      ? dict.entries.filter((e) => e.key === normalizeText(activeLookup.canonicalForm))
      : findEntriesForSelection(dict.entries, selectionText);
    const occurrences = entries
      .flatMap((e) => e.occurrences)
      .filter((o) => o.id !== activeLookup?.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (occurrences.length === 0) return null;
    return { entry: entries[0], occurrences, latest: occurrences[0] };
  }, [activeLookup, dict, selectionText]);

  if (!dict || !prior) return null;
  const { entry, occurrences, latest } = prior;
  const source =
    latest.videoExtId === videoExtId ? t('thisVideo') : latest.videoTitle || t('untitledVideo');

  return (
    <div
      className="pointer-events-auto w-[min(30rem,92%)] rounded-xl bg-black/80 px-3 py-2 text-left text-sm text-white shadow-xl ring-1 ring-amber-300/25 backdrop-blur-md animate-in fade-in duration-150"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-2">
        <History className="h-3.5 w-3.5 shrink-0 text-amber-300" />
        <span className="text-xs font-medium text-amber-200">
          {activeLookup
            ? t('seenBeforeOther', { count: occurrences.length })
            : t('seenBefore', { count: occurrences.length })}
        </span>
        {!activeLookup && normalizeText(entry.canonicalForm) !== normalizeText(selectionText) && (
          <span className="rounded bg-white/10 px-1.5 font-mono text-[11px] text-white/75">
            {entry.canonicalForm}
          </span>
        )}
        <button
          type="button"
          onClick={() => dict.openEntry(entry.canonicalForm)}
          className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-white/70 hover:bg-white/10 hover:text-white"
        >
          <BookOpen className="h-3 w-3" />
          {t('viewInDictionary')}
        </button>
      </div>
      {!activeLookup && (
        <>
          <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-white/90">
            {latest.explanation}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-white/45">
            {t('latestFrom', { source, time: formatTime(latest.startTime) })}
          </p>
        </>
      )}
    </div>
  );
}
