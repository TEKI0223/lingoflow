'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCollocationLines, parseCollocationLines } from '@/lib/utils/collocations';
import {
  LOOKUP_KINDS,
  MAX_QUESTION_LENGTH,
  type LookupEditPayload,
  type LookupKind,
  type WordLookup,
} from '@/types/lookup';

interface LookupEditFormProps {
  lookup: WordLookup;
  onSave: (payload: LookupEditPayload) => Promise<unknown>;
  /** Called after saving, and on cancel. */
  onClose: () => void;
}

const fieldClass =
  'w-full rounded-md border border-white/20 bg-white/10 px-2 py-1.5 text-sm text-white placeholder:text-white/40 focus:border-indigo-300 focus:outline-none';
const buttonClass =
  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50';

/** A saved lookup's card in edit mode: the explanation and its fields, edited by hand. */
export function LookupEditForm({ lookup, onSave, onClose }: LookupEditFormProps) {
  const t = useTranslations('lookup');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    canonicalForm: lookup.canonicalForm,
    kind: lookup.kind as LookupKind,
    partOfSpeech: lookup.partOfSpeech ?? '',
    explanation: lookup.explanation,
    usageNote: lookup.usageNote ?? '',
    collocations: formatCollocationLines(lookup.collocations),
    question: lookup.question ?? '',
    senseDefinition: lookup.sense?.definition ?? '',
  });

  const saveEdit = async () => {
    if (!draft.explanation.trim() && lookup.explanation) return setError(t('explanationRequired'));
    if (!draft.canonicalForm.trim()) return setError(t('canonicalRequired'));
    setBusy(true);
    setError(null);
    try {
      const { senseDefinition, ...fields } = draft;
      const payload: LookupEditPayload = {
        ...fields,
        collocations: parseCollocationLines(draft.collocations),
      };
      // The definition is the sense's (shared by its other examples): send it only when changed.
      if (lookup.sense && senseDefinition.trim() !== lookup.sense.definition) {
        payload.senseDefinition = senseDefinition;
      }
      await onSave(payload);
      onClose();
    } catch (err) {
      setError(`${t('saveFailed')}: ${err instanceof Error ? err.message : String(err)}`);
      setBusy(false);
    }
  };

  return (
    <>
      <form
        className="mt-2 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void saveEdit();
        }}
      >
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <label className="space-y-1">
            <span className="text-[11px] text-white/50">{t('canonicalForm')}</span>
            <input
              value={draft.canonicalForm}
              onChange={(e) => setDraft((d) => ({ ...d, canonicalForm: e.target.value }))}
              className={fieldClass}
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-white/50">{t('kind')}</span>
            <select
              value={draft.kind}
              onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value as LookupKind }))}
              className={cn(fieldClass, 'bg-black/60')}
            >
              {LOOKUP_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`kinds.${k}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block space-y-1">
          <span className="text-[11px] text-white/50">{t('partOfSpeech')}</span>
          <input
            value={draft.partOfSpeech}
            onChange={(e) => setDraft((d) => ({ ...d, partOfSpeech: e.target.value }))}
            className={fieldClass}
          />
        </label>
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
        {lookup.sense && (
          <label className="block space-y-1">
            <span className="text-[11px] text-white/50">
              {t('senseDefinition')}
              <span className="ml-1.5 text-white/35">{t('senseDefinitionHint')}</span>
            </span>
            <textarea
              lang="en"
              value={draft.senseDefinition}
              onChange={(e) => setDraft((d) => ({ ...d, senseDefinition: e.target.value }))}
              rows={2}
              className={cn(fieldClass, 'resize-y')}
            />
          </label>
        )}
        <label className="block space-y-1">
          <span className="text-[11px] text-white/50">{t('explanation')}</span>
          <textarea
            value={draft.explanation}
            onChange={(e) => setDraft((d) => ({ ...d, explanation: e.target.value }))}
            rows={3}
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
        <label className="block space-y-1">
          <span className="text-[11px] text-white/50">{t('usageNote')}</span>
          <textarea
            value={draft.usageNote}
            onChange={(e) => setDraft((d) => ({ ...d, usageNote: e.target.value }))}
            rows={2}
            className={cn(fieldClass, 'resize-y')}
          />
        </label>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className={cn(buttonClass, 'text-white/70 hover:bg-white/10')}
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            disabled={busy}
            className={cn(buttonClass, 'bg-indigo-500 text-white hover:bg-indigo-400')}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {t('save')}
          </button>
        </div>
      </form>
      {error && (
        <p className="mt-2 rounded-md bg-red-500/20 px-2 py-1.5 text-xs text-red-100">{error}</p>
      )}
    </>
  );
}
