'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Captions, Loader2, MessageCircleQuestion, Rows3, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MODEL_OPTIONS } from '@/lib/ai/models';
import type { LookupStatus } from '@/hooks/use-subtitle-lookup';
import { SubtitleWordInput } from './subtitle-word-replace';
import type { WordEdit } from '@/hooks/use-word-edit';
import { MAX_QUESTION_LENGTH } from '@/types/lookup';
import { useClaudeQuota } from '@/lib/ai/quota-store';
import { ClaudeQuotaNote } from './claude-quota-note';

interface LookupSelectionPanelProps {
  status: LookupStatus;
  error: string | null;
  modelId: string;
  onModelChange: (id: string) => void;
  onQuery: () => void;
  /** A question sent with the lookup (optional); the explanation answers it. */
  question: string;
  onQuestionChange: (question: string) => void;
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
  question,
  onQuestionChange,
  onClose,
  onEditSubtitle,
  wordEdit,
}: LookupSelectionPanelProps) {
  const t = useTranslations('lookup');
  // While the words input has focus, Enter saves the words, so "Look up" is greyed out.
  const [typing, setTyping] = useState(false);
  const [asking, setAsking] = useState(false);
  const questionRef = useRef<HTMLInputElement>(null);
  const quota = useClaudeQuota();
  const usesClaude = MODEL_OPTIONS.find((m) => m.id === modelId)?.provider === 'claude-cli';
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
          <div className="flex items-center gap-1.5">
            <MessageCircleQuestion className="h-3.5 w-3.5 shrink-0 text-sky-300/80" />
            <input
              ref={questionRef}
              value={question}
              maxLength={MAX_QUESTION_LENGTH}
              onChange={(e) => onQuestionChange(e.target.value)}
              onFocus={() => setAsking(true)}
              onBlur={() => setAsking(false)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onQuery();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  questionRef.current?.blur();
                }
              }}
              aria-label={t('question')}
              placeholder={t('questionPlaceholder')}
              className="min-w-0 flex-1 rounded-md border border-white/15 bg-white/5 px-2 py-1 text-sm text-white placeholder:text-white/35 focus:border-sky-300 focus:outline-none"
            />
            {/* As wide as the words input's save button, so the two inputs line up. */}
            {wordEdit && <span aria-hidden className="w-[26px] shrink-0" />}
          </div>
          {/* The hints share one cell, so the card keeps its height when an input takes focus. */}
          <div className="grid text-xs text-white/50">
            <p className={cn('[grid-area:1/1]', (typing || asking) && 'invisible')}>
              {t('selectionHint')} · {t('keysHint')}
            </p>
            {wordEdit && (
              <p className={cn('[grid-area:1/1]', !typing && 'invisible')}>{t('wordInputHint')}</p>
            )}
            <p className={cn('[grid-area:1/1]', !asking && 'invisible')}>{t('questionHint')}</p>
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
              {status === 'error' ? t('retry') : question.trim() ? t('queryAsk') : t('query')}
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
      {usesClaude && quota && <ClaudeQuotaNote quota={quota} className="justify-end" />}
    </div>
  );
}
