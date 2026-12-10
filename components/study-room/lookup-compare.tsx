'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SubtitleFixAction } from '@/hooks/use-subtitle-fix';
import type { WordLookup } from '@/types/lookup';
import { LookupBody, LookupHeading } from './lookup-summary';
import { SubtitleFixNote } from './subtitle-word-replace';

interface LookupCompareProps {
  original: WordLookup;
  /** The re-query's result, not saved yet. */
  next: WordLookup;
  /** The subtitle fix to offer (applies to the subtitle whichever result is kept). */
  subtitleFix: SubtitleFixAction | null;
  onAcceptNew: () => Promise<void>;
  onKeepOriginal: () => Promise<void>;
  onClose: () => void;
}

/** A re-query's result next to the saved lookup: the user keeps one of them. */
export function LookupCompare({
  original,
  next,
  subtitleFix,
  onAcceptNew,
  onKeepOriginal,
  onClose,
}: LookupCompareProps) {
  const t = useTranslations('lookup');
  const [busy, setBusy] = useState<'new' | 'original' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (which: 'new' | 'original') => {
    setBusy(which);
    setError(null);
    try {
      await (which === 'new' ? onAcceptNew() : onKeepOriginal());
    } catch (err) {
      setError(`${t('saveFailed')}: ${err instanceof Error ? err.message : String(err)}`);
      setBusy(null);
    }
  };

  const column = (which: 'new' | 'original', lookup: WordLookup) => (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg bg-white/[0.06] p-2.5 ring-1 ring-white/10">
      <p className="text-[11px] text-white/45">
        {which === 'new' ? t('compareNew') : t('compareOriginal')}
        {which === 'original' && lookup.userEdited ? ` · ${t('edited')}` : ''}
        {lookup.model ? ` · ${lookup.model}` : ''}
      </p>
      <LookupHeading lookup={lookup} />
      <LookupBody lookup={lookup} />
      <button
        type="button"
        onClick={() => void choose(which)}
        disabled={busy !== null}
        className={cn(
          'mt-auto inline-flex items-center justify-center gap-1.5 self-start rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50',
          which === 'new'
            ? 'bg-indigo-500 text-white hover:bg-indigo-400'
            : 'bg-white/10 text-white/85 hover:bg-white/20',
        )}
      >
        {busy === which ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Check className="h-3.5 w-3.5" />
        )}
        {which === 'new' ? t('useNew') : t('keepOriginal')}
      </button>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-label={t('compareTitle')}
      className="pointer-events-auto max-h-[50vh] w-[min(56rem,96%)] overflow-y-auto rounded-xl bg-black/85 p-3 text-left text-sm text-white shadow-2xl ring-1 ring-white/15 backdrop-blur-md animate-in fade-in zoom-in-95 duration-150"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-center gap-2">
        <p className="min-w-0 flex-1 text-xs text-white/60">{t('compareTitle')}</p>
        <button
          type="button"
          onClick={onClose}
          className="-mr-1 rounded p-1 text-white/60 hover:bg-white/10 hover:text-white"
          aria-label={t('close')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {subtitleFix && (
        <div className="mb-2">
          <SubtitleFixNote fix={subtitleFix} />
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {column('new', next)}
        {column('original', original)}
      </div>
      {error && (
        <p className="mt-2 rounded-md bg-red-500/20 px-2 py-1.5 text-xs text-red-100">{error}</p>
      )}
    </div>
  );
}
