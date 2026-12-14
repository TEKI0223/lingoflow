'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CompareEdits } from '@/hooks/use-lookup-requery';
import type { SubtitleFixAction } from '@/hooks/use-subtitle-fix';
import type { WordLookup } from '@/types/lookup';
import { LookupCompareEdit } from './lookup-compare-edit';
import { LookupBody, LookupHeading } from './lookup-summary';
import { SubtitleFixNote } from './subtitle-word-replace';

interface LookupCompareProps {
  original: WordLookup;
  /** The re-query's result, not saved yet. */
  next: WordLookup;
  /** The subtitle fix to offer (applies to the subtitle whichever result is kept). */
  subtitleFix: SubtitleFixAction | null;
  onAcceptNew: (edits: CompareEdits) => Promise<void>;
  onKeepOriginal: (edits: CompareEdits) => Promise<void>;
  onClose: () => void;
}

/**
 * A re-query's result next to the saved lookup: the user picks one, which opens for editing (to
 * copy over what is useful from the other, still shown beside it), and saving it drops the other.
 */
export function LookupCompare({
  original,
  next,
  subtitleFix,
  onAcceptNew,
  onKeepOriginal,
  onClose,
}: LookupCompareProps) {
  const t = useTranslations('lookup');
  const [chosen, setChosen] = useState<'new' | 'original' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (which: 'new' | 'original', edits: CompareEdits) => {
    setBusy(true);
    setError(null);
    try {
      await (which === 'new' ? onAcceptNew(edits) : onKeepOriginal(edits));
    } catch (err) {
      setError(`${t('saveFailed')}: ${err instanceof Error ? err.message : String(err)}`);
      setBusy(false);
    }
  };

  const column = (which: 'new' | 'original', lookup: WordLookup) => (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-lg p-2.5 ring-1',
        chosen === which ? 'bg-indigo-500/10 ring-indigo-300/50' : 'bg-white/[0.06] ring-white/10',
        chosen && chosen !== which && 'opacity-75',
      )}
    >
      <p className="text-[11px] text-white/45">
        {which === 'new' ? t('compareNew') : t('compareOriginal')}
        {which === 'original' && lookup.userEdited ? ` · ${t('edited')}` : ''}
        {lookup.model ? ` · ${lookup.model}` : ''}
      </p>
      <LookupHeading lookup={lookup} />
      {chosen === which ? (
        <LookupCompareEdit
          lookup={lookup}
          saveLabel={t('compareSave')}
          busy={busy}
          onSave={(edits) => void save(which, edits)}
          onBack={() => setChosen(null)}
        />
      ) : (
        <LookupBody lookup={lookup} />
      )}
      {!chosen && (
        <button
          type="button"
          onClick={() => setChosen(which)}
          className={cn(
            'mt-auto inline-flex items-center justify-center gap-1.5 self-start rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50',
            which === 'new'
              ? 'bg-indigo-500 text-white hover:bg-indigo-400'
              : 'bg-white/10 text-white/85 hover:bg-white/20',
          )}
        >
          <Check className="h-3.5 w-3.5" />
          {which === 'new' ? t('useNew') : t('keepOriginal')}
        </button>
      )}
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
