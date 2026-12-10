'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Captions, Loader2, Rows3, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MODEL_OPTIONS } from '@/lib/ai/models';
import type { LookupStatus } from '@/hooks/use-subtitle-lookup';
import { SubtitleWordInput } from './subtitle-word-replace';
import type { WordEdit } from '@/hooks/use-word-edit';

interface LookupSelectionPanelProps {
  status: LookupStatus;
  error: string | null;
  modelId: string;
  onModelChange: (id: string) => void;
  onQuery: () => void;
  onClose: () => void;
  /** Opens the whole-line editor. */
  onEditSubtitle: () => void;
  /** Set when the selection is one run of words on one line: edit them in place. */
  wordEdit: WordEdit | null;
}

const buttonClass =
  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50';

/** The lookup card before a lookup: look the selection up (pick the model), or edit the subtitle. */
export function LookupSelectionPanel({
  status,
  error,
  modelId,
  onModelChange,
  onQuery,
  onClose,
  onEditSubtitle,
  wordEdit,
}: LookupSelectionPanelProps) {
  const t = useTranslations('lookup');
  // While the words input has focus, Enter saves the words, so "Look up" is greyed out.
  const [typing, setTyping] = useState(false);
  return (
    <div className="mt-2 space-y-2">
      {status === 'loading' ? (
        <div className="flex items-center gap-2 text-white/80">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t('loading')}
        </div>
      ) : (
        <>
          {status === 'error' && error && (
            <p className="rounded-md bg-red-500/20 px-2 py-1.5 text-xs text-red-100">
              {t('failed')}: {error}
            </p>
          )}
          {wordEdit && (
            <SubtitleWordInput
              key={wordEdit.initial}
              wordEdit={wordEdit}
              onFocusChange={setTyping}
            />
          )}
          {/* Both hints share one cell, so the card keeps its height when the input takes focus. */}
          <div className="grid text-xs text-white/50">
            <p className={cn('[grid-area:1/1]', typing && 'invisible')}>
              {t('selectionHint')} · {t('keysHint')}
            </p>
            {wordEdit && (
              <p className={cn('[grid-area:1/1]', !typing && 'invisible')}>{t('wordInputHint')}</p>
            )}
          </div>
          <div className="flex items-center gap-2 whitespace-nowrap">
            <button
              type="button"
              onClick={onQuery}
              className={cn(
                buttonClass,
                typing
                  ? 'bg-white/10 text-white/50 hover:bg-white/15'
                  : 'bg-indigo-500 text-white hover:bg-indigo-400',
              )}
            >
              <Search className="h-3.5 w-3.5" />
              {status === 'error' ? t('retry') : t('query')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className={cn(buttonClass, 'text-white/70 hover:bg-white/10')}
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              onClick={onEditSubtitle}
              title={t('editSubtitleHint')}
              className={cn(buttonClass, 'text-white/70 hover:bg-white/10')}
            >
              {wordEdit ? <Rows3 className="h-3.5 w-3.5" /> : <Captions className="h-3.5 w-3.5" />}
              {wordEdit ? t('editWholeLine') : t('editSubtitle')}
            </button>
            <select
              value={modelId}
              onChange={(e) => onModelChange(e.target.value)}
              className="ml-auto min-w-0 max-w-[11rem] shrink rounded border border-white/15 bg-black/60 px-1.5 py-0.5 text-[11px] text-white/70"
              aria-label={t('model')}
            >
              {MODEL_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
    </div>
  );
}
