'use client';

import { useTranslations } from 'next-intl';
import type { WordLookup } from '@/types/lookup';

/** A lookup's words with its dictionary form, kind and part of speech. */
export function LookupHeading({ lookup }: { lookup: WordLookup }) {
  const t = useTranslations('lookup');
  const showCanonical = lookup.canonicalForm.toLowerCase() !== lookup.selectedText.toLowerCase();
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <span className="text-base font-semibold text-indigo-200">{lookup.selectedText}</span>
      {showCanonical && (
        <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-white/80">
          {lookup.canonicalForm}
        </span>
      )}
      <span className="rounded bg-indigo-500/30 px-1.5 py-0.5 text-[11px] text-indigo-100">
        {t(`kinds.${lookup.kind}`)}
      </span>
      {lookup.partOfSpeech && (
        <span className="text-xs italic text-white/60">{lookup.partOfSpeech}</span>
      )}
    </div>
  );
}

/** A lookup's explanation, usage note and word forms. */
export function LookupBody({ lookup }: { lookup: WordLookup }) {
  const t = useTranslations('lookup');
  return (
    <>
      <p className="whitespace-pre-wrap leading-relaxed text-white/95">{lookup.explanation}</p>
      {lookup.usageNote && (
        <p className="whitespace-pre-wrap text-xs leading-relaxed text-white/70">
          <span className="mr-1 text-white/45">{t('usageNote')}</span>
          {lookup.usageNote}
        </p>
      )}
      {lookup.forms.length > 0 && (
        <p className="text-xs text-white/55">
          <span className="mr-1 text-white/40">{t('forms')}</span>
          {lookup.forms.slice(0, 8).join(' · ')}
        </p>
      )}
    </>
  );
}
