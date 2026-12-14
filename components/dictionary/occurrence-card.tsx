'use client';

import { useMemo, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Loader2, Pencil, Play, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCollocationLines, parseCollocationLines } from '@/lib/utils/collocations';
import { formatTime } from '@/lib/utils/format';
import { editLookup, removeLookup } from '@/lib/api/lookups';
import { normalizeText } from '@/lib/dictionary/entries';
import {
  LOOKUP_KINDS,
  MAX_QUESTION_LENGTH,
  type DictionaryLookup,
  type LookupKind,
} from '@/types/lookup';

interface OccurrenceCardProps {
  lookup: DictionaryLookup;
  onJump: (lookup: DictionaryLookup) => void;
}

const fieldClass =
  'w-full rounded-md border border-border bg-background px-2 py-1 text-sm outline-none focus:border-indigo-400';
const buttonClass =
  'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs transition-colors disabled:opacity-50';

/** The subtitle sentence with the selected words highlighted. */
function HighlightedSentence({ lookup }: { lookup: DictionaryLookup }) {
  const parts = useMemo(() => {
    const selected = new Set(lookup.tokens.map((tok) => normalizeText(tok.t)).filter(Boolean));
    return lookup.sentence
      .split(/(\s+)/)
      .map((part) => ({ part, hit: selected.has(normalizeText(part)) }));
  }, [lookup.sentence, lookup.tokens]);

  return (
    <p className="text-[13px] italic leading-relaxed text-muted-foreground">
      {parts.map(({ part, hit }, i) =>
        hit ? (
          <mark
            key={i}
            className="rounded-sm bg-amber-200/70 px-0.5 not-italic text-foreground dark:bg-amber-400/30"
          >
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </p>
  );
}

/** One place a word was looked up: where, in which sentence, and what it meant there. */
export function OccurrenceCard({ lookup, onJump }: OccurrenceCardProps) {
  const t = useTranslations('dictionary');
  const tl = useTranslations('lookup');
  const format = useFormatter();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    canonicalForm: '',
    kind: 'word' as LookupKind,
    partOfSpeech: '',
    explanation: '',
    usageNote: '',
    collocations: '',
    question: '',
  });

  const startEdit = () => {
    setDraft({
      canonicalForm: lookup.canonicalForm,
      kind: lookup.kind,
      partOfSpeech: lookup.partOfSpeech ?? '',
      explanation: lookup.explanation,
      usageNote: lookup.usageNote ?? '',
      collocations: formatCollocationLines(lookup.collocations),
      question: lookup.question ?? '',
    });
    setError(null);
    setEditing(true);
  };

  const save = async () => {
    if (!draft.explanation.trim() && lookup.explanation) {
      return setError(tl('explanationRequired'));
    }
    if (!draft.canonicalForm.trim()) return setError(tl('canonicalRequired'));
    setBusy(true);
    setError(null);
    try {
      await editLookup(lookup.id, {
        ...draft,
        collocations: parseCollocationLines(draft.collocations),
      });
      setEditing(false);
    } catch (err) {
      setError(`${tl('saveFailed')}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!confirmDelete) return setConfirmDelete(true);
    setBusy(true);
    setError(null);
    try {
      await removeLookup(lookup.id);
    } catch (err) {
      setError(`${tl('deleteFailed')}: ${err instanceof Error ? err.message : String(err)}`);
      setBusy(false);
    }
  };

  const showSelected = normalizeText(lookup.selectedText) !== normalizeText(lookup.canonicalForm);

  return (
    <article className="rounded-lg border border-border bg-background/60 p-2.5">
      <button
        type="button"
        onClick={() => onJump(lookup)}
        title={t('jump')}
        className="group flex w-full items-center gap-1.5 text-left text-[11px] text-muted-foreground hover:text-foreground"
      >
        <Play className="h-3 w-3 shrink-0" />
        <span className="min-w-0 truncate">{lookup.videoTitle || t('untitledVideo')}</span>
        <span className="ml-auto shrink-0 font-mono text-indigo-600 group-hover:underline dark:text-indigo-300">
          {formatTime(lookup.startTime)}
        </span>
      </button>

      <div className="mt-1.5">
        <HighlightedSentence lookup={lookup} />
      </div>

      {!editing ? (
        <div className="mt-1.5 space-y-1">
          {(showSelected || lookup.partOfSpeech) && (
            <p className="text-xs text-muted-foreground">
              {showSelected && <span className="mr-2 font-medium">{lookup.selectedText}</span>}
              {lookup.partOfSpeech && <span className="italic">{lookup.partOfSpeech}</span>}
            </p>
          )}
          {lookup.question && (
            <p className="flex items-start gap-1.5 text-xs leading-relaxed text-sky-700 dark:text-sky-300">
              <span className="mt-px shrink-0 rounded bg-sky-500/15 px-1 text-[10px] font-medium leading-4">
                {tl('questionTag')}
              </span>
              <span className="min-w-0 whitespace-pre-wrap">{lookup.question}</span>
            </p>
          )}
          {lookup.sense?.definition && (
            <p lang="en" className="text-sm leading-relaxed text-emerald-700 dark:text-emerald-300">
              {lookup.sense.definition}
            </p>
          )}
          {lookup.explanation ? (
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{lookup.explanation}</p>
          ) : (
            <p className="text-xs text-muted-foreground">{tl('noExplanation')}</p>
          )}
          {lookup.usageNote && (
            <p className="whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
              <span className="mr-1 opacity-70">{tl('usageNote')}</span>
              {lookup.usageNote}
            </p>
          )}
          <div className="flex items-center gap-1 pt-0.5">
            <span className="text-[11px] text-muted-foreground">
              {format.dateTime(new Date(lookup.createdAt), { dateStyle: 'medium' })}
              {lookup.userEdited && ` · ${tl('edited')}`}
            </span>
            <div className="ml-auto flex items-center gap-0.5">
              <button
                type="button"
                onClick={startEdit}
                disabled={busy}
                className={cn(
                  buttonClass,
                  'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Pencil className="h-3 w-3" />
                {tl('edit')}
              </button>
              <button
                type="button"
                onClick={() => void remove()}
                onBlur={() => setConfirmDelete(false)}
                disabled={busy}
                className={cn(
                  buttonClass,
                  confirmDelete
                    ? 'bg-red-500 text-white hover:bg-red-600'
                    : 'text-red-600/80 hover:bg-red-500/10 dark:text-red-300/80',
                )}
              >
                {busy && confirmDelete ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Trash2 className="h-3 w-3" />
                )}
                {confirmDelete ? tl('confirmDelete') : tl('delete')}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <label className="space-y-0.5">
              <span className="text-[11px] text-muted-foreground">{tl('canonicalForm')}</span>
              <input
                value={draft.canonicalForm}
                onChange={(e) => setDraft((d) => ({ ...d, canonicalForm: e.target.value }))}
                className={fieldClass}
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[11px] text-muted-foreground">{tl('kind')}</span>
              <select
                value={draft.kind}
                onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value as LookupKind }))}
                className={fieldClass}
              >
                {LOOKUP_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {tl(`kinds.${k}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block space-y-0.5">
            <span className="text-[11px] text-muted-foreground">{tl('partOfSpeech')}</span>
            <input
              value={draft.partOfSpeech}
              onChange={(e) => setDraft((d) => ({ ...d, partOfSpeech: e.target.value }))}
              className={fieldClass}
            />
          </label>
          <label className="block space-y-0.5">
            <span className="text-[11px] text-muted-foreground">{tl('question')}</span>
            <input
              value={draft.question}
              maxLength={MAX_QUESTION_LENGTH}
              onChange={(e) => setDraft((d) => ({ ...d, question: e.target.value }))}
              placeholder={tl('questionEmpty')}
              className={fieldClass}
            />
          </label>
          <label className="block space-y-0.5">
            <span className="text-[11px] text-muted-foreground">{tl('explanation')}</span>
            <textarea
              value={draft.explanation}
              onChange={(e) => setDraft((d) => ({ ...d, explanation: e.target.value }))}
              rows={3}
              autoFocus
              className={cn(fieldClass, 'resize-y')}
            />
          </label>
          <label className="block space-y-0.5">
            <span className="text-[11px] text-muted-foreground">{tl('collocations')}</span>
            <textarea
              value={draft.collocations}
              onChange={(e) => setDraft((d) => ({ ...d, collocations: e.target.value }))}
              rows={2}
              placeholder={tl('collocationsHint')}
              className={cn(fieldClass, 'resize-y')}
            />
          </label>
          <label className="block space-y-0.5">
            <span className="text-[11px] text-muted-foreground">{tl('usageNote')}</span>
            <textarea
              value={draft.usageNote}
              onChange={(e) => setDraft((d) => ({ ...d, usageNote: e.target.value }))}
              rows={2}
              className={cn(fieldClass, 'resize-y')}
            />
          </label>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={busy}
              className={cn(buttonClass, 'text-muted-foreground hover:bg-muted')}
            >
              {tl('cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className={cn(buttonClass, 'bg-primary text-primary-foreground hover:opacity-90')}
            >
              {busy && <Loader2 className="h-3 w-3 animate-spin" />}
              {tl('save')}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="mt-2 rounded-md bg-red-500/10 px-2 py-1 text-xs text-red-600 dark:text-red-300">
          {error}
        </p>
      )}
    </article>
  );
}
