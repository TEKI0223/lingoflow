'use client';

import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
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

/** The question the learner asked with the lookup, marked as theirs. */
export function LookupQuestion({ question, className }: { question: string; className?: string }) {
  const t = useTranslations('lookup');
  return (
    <p
      className={cn('flex items-start gap-1.5 text-xs leading-relaxed text-sky-100/90', className)}
    >
      <span className="mt-px shrink-0 rounded bg-sky-500/25 px-1 text-[10px] font-medium leading-4 text-sky-200">
        {t('questionTag')}
      </span>
      <span className="min-w-0 whitespace-pre-wrap">{question}</span>
    </p>
  );
}

/** Common expressions built on the looked-up word, "phrase meaning" one per line. */
export function CollocationList({ lookup }: { lookup: WordLookup }) {
  const t = useTranslations('lookup');
  if (lookup.collocations.length === 0) return null;
  return (
    <div className="text-xs leading-relaxed">
      <p className="text-white/45">{t('collocations')}</p>
      <ul>
        {lookup.collocations.map((c) => (
          <li key={c.phrase}>
            <span className="font-medium text-indigo-100">{c.phrase}</span>
            {c.meaning && <span className="ml-2 text-white/65">{c.meaning}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A lookup's question, explanation, collocations, usage note and word forms. */
export function LookupBody({ lookup }: { lookup: WordLookup }) {
  const t = useTranslations('lookup');
  return (
    <>
      {lookup.question && <LookupQuestion question={lookup.question} />}
      <p className="whitespace-pre-wrap leading-relaxed text-white/95">{lookup.explanation}</p>
      <CollocationList lookup={lookup} />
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
