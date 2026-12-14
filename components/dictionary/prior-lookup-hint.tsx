'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { BookOpen, History, Link2 } from 'lucide-react';
import {
  findEntriesForSelection,
  findExpressionsContaining,
  normalizeText,
} from '@/lib/dictionary/entries';
import { summarizeSenses } from '@/lib/dictionary/senses';
import type { TokenPosition } from '@/lib/utils/subtitle-tokens';
import type { WordLookup } from '@/types/lookup';
import { usePocketDictionary } from './dictionary-provider';
import { SenseHintRow } from './sense-hint-row';

interface PriorLookupHintProps {
  /** Text currently selected in the subtitles (before a lookup is made). */
  selectionText: string;
  /** The words selected, where a "forgot" / "remembered" happens. */
  selection: TokenPosition[];
  /** The lookup the card is showing, if any; its own record is left out. */
  activeLookup: WordLookup | null;
  videoExtId: string;
  /** Opens an example just saved from the hint. */
  onExampleAdded: (lookup: WordLookup) => void;
}

const MAX_SENSES = 4;

const panelClass =
  'pointer-events-auto w-[min(30rem,92%)] rounded-xl bg-black/80 px-3 py-2 text-left text-sm text-white shadow-xl ring-1 ring-amber-300/25 backdrop-blur-md animate-in fade-in duration-150';

/**
 * Above the lookup card: when the selected word was looked up before (any video, any inflected
 * form), lists the senses it was looked up in, so the learner can say "forgot" or "remembered"
 * instead of querying again. A word never looked up on its own lists the senses of the
 * expressions it was looked up in. With a saved lookup open, only counts the others.
 */
export function PriorLookupHint({
  selectionText,
  selection,
  activeLookup,
  videoExtId,
  onExampleAdded,
}: PriorLookupHintProps) {
  const t = useTranslations('dictionary');
  const dict = usePocketDictionary();

  const prior = useMemo(() => {
    if (!dict) return null;
    if (activeLookup) {
      const entries = dict.entries.filter(
        (e) => e.key === normalizeText(activeLookup.canonicalForm),
      );
      const others = entries.flatMap((e) => e.occurrences).filter((o) => o.id !== activeLookup.id);
      return others.length ? { entries, count: others.length, expressions: false } : null;
    }
    const entries = findEntriesForSelection(dict.entries, selectionText);
    if (entries.length) {
      const count = entries.reduce((n, e) => n + e.occurrences.length, 0);
      return { entries, count, expressions: false };
    }
    const expressions = findExpressionsContaining(dict.entries, selectionText);
    return expressions.length ? { entries: expressions, count: 0, expressions: true } : null;
  }, [activeLookup, dict, selectionText]);

  const senses = useMemo(
    () => (prior && !activeLookup ? summarizeSenses(prior.entries) : []),
    [activeLookup, prior],
  );

  if (!dict || !prior) return null;
  const entry = prior.entries[0];
  const selected = normalizeText(selectionText);

  return (
    <div
      className={panelClass}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-2">
        {prior.expressions ? (
          <Link2 className="h-3.5 w-3.5 shrink-0 text-amber-300" />
        ) : (
          <History className="h-3.5 w-3.5 shrink-0 text-amber-300" />
        )}
        <span className="text-xs font-medium text-amber-200">
          {prior.expressions
            ? t('inExpressions')
            : activeLookup
              ? t('seenBeforeOther', { count: prior.count })
              : t('seenBefore', { count: prior.count })}
        </span>
        {!prior.expressions &&
          !activeLookup &&
          prior.entries.length === 1 &&
          entry.key !== selected && (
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
      {senses.length > 0 && (
        <ul className="mt-0.5 divide-y divide-white/10">
          {senses.slice(0, MAX_SENSES).map((sense) => (
            <SenseHintRow
              key={sense.senseId ?? sense.examples[0].id}
              sense={sense}
              showCanonical={prior.expressions || prior.entries.length > 1}
              videoExtId={videoExtId}
              positions={selection}
              onExampleAdded={onExampleAdded}
            />
          ))}
        </ul>
      )}
      {senses.length > MAX_SENSES && (
        <p className="text-[11px] text-white/45">
          {t('moreSenses', { count: senses.length - MAX_SENSES })}
        </p>
      )}
    </div>
  );
}
