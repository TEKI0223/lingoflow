'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCollocationLines, parseCollocationLines } from '@/lib/utils/collocations';
import type { CompareEdits } from '@/hooks/use-lookup-requery';
import { MAX_QUESTION_LENGTH, type WordLookup } from '@/types/lookup';

interface LookupCompareEditProps {
  lookup: WordLookup;
  /** The button's label: use the new result / keep the saved one. */
  saveLabel: string;
  busy: boolean;
  onSave: (edits: CompareEdits) => void;
  onBack: () => void;
}

const fieldClass =
  'w-full rounded-md border border-white/20 bg-white/10 px-2 py-1.5 text-sm text-white placeholder:text-white/40 focus:border-indigo-300 focus:outline-none';

/**
 * The card chosen while comparing, opened for editing: its explanation, question and collocations
 * (things worth copying over from the other card). Only the fields changed are saved.
 */
export function LookupCompareEdit({
  lookup,
  saveLabel,
  busy,
  onSave,
  onBack,
}: LookupCompareEditProps) {
  const t = useTranslations('lookup');
  const initial = {
    explanation: lookup.explanation,
    question: lookup.question ?? '',
    collocations: formatCollocationLines(lookup.collocations),
  };
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    if (!draft.explanation.trim() && lookup.explanation) return setError(t('explanationRequired'));
    const edits: CompareEdits = {};
    if (draft.explanation.trim() !== initial.explanation.trim()) {
      edits.explanation = draft.explanation;
    }
    if (draft.question.trim() !== initial.question.trim()) edits.question = draft.question;
    if (draft.collocations.trim() !== initial.collocations.trim()) {
      edits.collocations = parseCollocationLines(draft.collocations);
    }
    onSave(edits);
  };

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="text-[11px] text-white/45">{t('compareEditHint')}</p>
      <label className="block space-y-1">
        <span className="text-[11px] text-white/50">{t('question')}</span>
        <input
          value={draft.question}
          maxLength={MAX_QUESTION_LENGTH}
          onChange={(e) => setDraft((d) => ({ ...d, question: e.target.value }))}
          placeholder={t('questionEmpty')}
          className={fieldClass}
        />
      </label>
      <label className="block space-y-1">
        <span className="text-[11px] text-white/50">{t('explanation')}</span>
        <textarea
          value={draft.explanation}
          onChange={(e) => setDraft((d) => ({ ...d, explanation: e.target.value }))}
          rows={5}
          autoFocus
          className={cn(fieldClass, 'resize-y')}
        />
      </label>
      <label className="block space-y-1">
        <span className="text-[11px] text-white/50">{t('collocations')}</span>
        <textarea
          value={draft.collocations}
          onChange={(e) => setDraft((d) => ({ ...d, collocations: e.target.value }))}
          rows={2}
          placeholder={t('collocationsHint')}
          className={cn(fieldClass, 'resize-y')}
        />
      </label>
      {error && (
        <p className="rounded-md bg-red-500/20 px-2 py-1.5 text-xs text-red-100">{error}</p>
      )}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-md bg-indigo-500 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-400 disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
          {saveLabel}
        </button>
        <button
          type="button"
          onClick={onBack}
          disabled={busy}
          className="rounded-md px-2.5 py-1 text-xs text-white/70 hover:bg-white/10 disabled:opacity-50"
        >
          {t('compareBack')}
        </button>
      </div>
    </form>
  );
}
