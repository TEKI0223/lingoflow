'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import { relatedEntries, type DictionaryEntry } from '@/lib/dictionary/entries';
import type { DictionaryLookup } from '@/types/lookup';
import { OccurrenceCard } from './occurrence-card';

interface DictionaryEntryDetailProps {
  entry: DictionaryEntry;
  entries: DictionaryEntry[];
  showBack: boolean;
  onBack: () => void;
  onSelect: (key: string) => void;
  onJump: (lookup: DictionaryLookup) => void;
}

/** One headword: its forms, every place it was looked up, and related expressions. */
export function DictionaryEntryDetail({
  entry,
  entries,
  showBack,
  onBack,
  onSelect,
  onJump,
}: DictionaryEntryDetailProps) {
  const t = useTranslations('dictionary');
  const tKinds = useTranslations('lookup.kinds');
  const tLookup = useTranslations('lookup');
  const { containedIn, parts } = useMemo(() => relatedEntries(entry, entries), [entry, entries]);

  const chip = (other: DictionaryEntry) => (
    <button
      key={other.key}
      type="button"
      onClick={() => onSelect(other.key)}
      className="rounded-md border border-border px-2 py-0.5 text-xs hover:bg-muted"
    >
      {other.canonicalForm}
    </button>
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      {showBack && (
        <button
          type="button"
          onClick={onBack}
          className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('back')}
        </button>
      )}

      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="text-xl font-semibold tracking-tight">{entry.canonicalForm}</h2>
        <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
          {tKinds(entry.kind)}
        </span>
      </div>
      {entry.forms.length > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          <span className="mr-1 opacity-70">{t('forms')}</span>
          {entry.forms.slice(0, 10).join(' · ')}
        </p>
      )}
      {entry.seenAs.length > 0 && (
        <p className="mt-0.5 text-xs text-muted-foreground">
          <span className="mr-1 opacity-70">{t('seenAs')}</span>
          {entry.seenAs.join(' · ')}
        </p>
      )}
      {entry.collocations.length > 0 && (
        <div className="mt-2 text-xs leading-relaxed">
          <p className="text-muted-foreground opacity-70">{tLookup('collocations')}</p>
          <ul>
            {entry.collocations.map((c) => (
              <li key={c.phrase}>
                <span className="font-medium">{c.phrase}</span>
                {c.meaning && <span className="ml-2 text-muted-foreground">{c.meaning}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mb-2 mt-3 text-[11px] text-muted-foreground">
        {t('occurrences', { count: entry.occurrences.length })}
        {entry.videoCount > 1 && ` · ${t('videosCount', { count: entry.videoCount })}`}
      </p>
      <div className="space-y-2">
        {entry.occurrences.map((occurrence) => (
          <OccurrenceCard key={occurrence.id} lookup={occurrence} onJump={onJump} />
        ))}
      </div>

      {containedIn.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-[11px] text-muted-foreground">{t('containedIn')}</p>
          <div className="flex flex-wrap gap-1.5">{containedIn.map(chip)}</div>
        </div>
      )}
      {parts.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-[11px] text-muted-foreground">{t('parts')}</p>
          <div className="flex flex-wrap gap-1.5">{parts.map(chip)}</div>
        </div>
      )}
    </div>
  );
}
