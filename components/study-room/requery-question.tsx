'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { MessageCircleQuestion, RotateCw } from 'lucide-react';
import { MAX_QUESTION_LENGTH } from '@/types/lookup';

interface RequeryQuestionProps {
  /** The question the saved lookup was asked with, to start from. */
  initial: string | null;
  onRun: (question: string | null) => void;
  onCancel: () => void;
}

/** Before looking a saved lookup up again: the question to ask with it (editable, may be empty). */
export function RequeryQuestion({ initial, onRun, onCancel }: RequeryQuestionProps) {
  const t = useTranslations('lookup');
  const [question, setQuestion] = useState(initial ?? '');
  return (
    <div className="space-y-1.5 rounded-lg bg-white/[0.06] p-2 ring-1 ring-white/10">
      <div className="flex items-center gap-1.5">
        <MessageCircleQuestion className="h-3.5 w-3.5 shrink-0 text-sky-300/80" />
        <input
          value={question}
          autoFocus
          maxLength={MAX_QUESTION_LENGTH}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              onRun(question);
            } else if (e.key === 'Escape') {
              // Leaves the question, not the card.
              e.preventDefault();
              e.stopPropagation();
              onCancel();
            }
          }}
          aria-label={t('question')}
          placeholder={t('questionPlaceholder')}
          className="min-w-0 flex-1 rounded-md border border-white/15 bg-white/5 px-2 py-1 text-sm text-white placeholder:text-white/35 focus:border-sky-300 focus:outline-none"
        />
      </div>
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-[11px] text-white/45">{t('requeryQuestionHint')}</p>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-2 py-0.5 text-xs text-white/70 hover:bg-white/10"
        >
          {t('cancel')}
        </button>
        <button
          type="button"
          onClick={() => onRun(question)}
          className="inline-flex items-center gap-1 rounded-md bg-indigo-500 px-2.5 py-0.5 text-xs font-medium text-white hover:bg-indigo-400"
        >
          <RotateCw className="h-3 w-3" />
          {t('requery')}
        </button>
      </div>
    </div>
  );
}
