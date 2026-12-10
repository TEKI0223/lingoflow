'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Captions, Loader2, Pencil, Search, TextSelect, Trash2, Undo2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/utils/format';
import { MODEL_OPTIONS } from '@/lib/ai/models';
import {
  LOOKUP_KINDS,
  type LookupEditPayload,
  type LookupKind,
  type WordLookup,
} from '@/types/lookup';
import type { LookupStatus } from '@/hooks/use-subtitle-lookup';

interface LookupCardProps {
  /** Text currently selected (shown before a lookup has been made). */
  selectionText: string;
  lookup: WordLookup | null;
  status: LookupStatus;
  error: string | null;
  modelId: string;
  onModelChange: (id: string) => void;
  onQuery: () => void;
  onClose: () => void;
  onSave: (id: string, payload: LookupEditPayload) => Promise<unknown>;
  onDelete: () => Promise<void>;
  onSeek: (time: number) => void;
  /** Editing which words the lookup is attached to (selection = `selectionText`). */
  adjusting: boolean;
  /** Set when the AI corrected the selection: the text the user had selected. */
  correctedFrom: string | null;
  onStartAdjust: () => void;
  onCancelAdjust: () => void;
  onSaveAdjust: () => Promise<void>;
  onRequeryAdjust: () => Promise<void>;
  onUndoCorrection: () => Promise<void>;
  /** Opens the editor for the subtitle line the lookup is on. */
  onEditSubtitle: () => void;
}

const fieldClass =
  'w-full rounded-md border border-white/20 bg-white/10 px-2 py-1.5 text-sm text-white placeholder:text-white/40 focus:border-indigo-300 focus:outline-none';
const buttonClass =
  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50';

/** Card for the watch-mode subtitles for selecting, viewing and editing lookups. */
export function LookupCard({
  selectionText,
  lookup,
  status,
  error,
  modelId,
  onModelChange,
  onQuery,
  onClose,
  onSave,
  onDelete,
  onSeek,
  adjusting,
  correctedFrom,
  onStartAdjust,
  onCancelAdjust,
  onSaveAdjust,
  onRequeryAdjust,
  onUndoCorrection,
  onEditSubtitle,
}: LookupCardProps) {
  const t = useTranslations('lookup');
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    canonicalForm: '',
    kind: 'word' as LookupKind,
    partOfSpeech: '',
    explanation: '',
    usageNote: '',
  });

  // Leave edit/delete state when a different lookup is shown.
  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    setLocalError(null);
  }, [lookup?.id]);

  const startEdit = () => {
    if (!lookup) return;
    setDraft({
      canonicalForm: lookup.canonicalForm,
      kind: lookup.kind,
      partOfSpeech: lookup.partOfSpeech ?? '',
      explanation: lookup.explanation,
      usageNote: lookup.usageNote ?? '',
    });
    setLocalError(null);
    setEditing(true);
  };

  const saveEdit = async () => {
    if (!lookup) return;
    if (!draft.explanation.trim()) return setLocalError(t('explanationRequired'));
    if (!draft.canonicalForm.trim()) return setLocalError(t('canonicalRequired'));
    setBusy(true);
    setLocalError(null);
    try {
      await onSave(lookup.id, {
        canonicalForm: draft.canonicalForm,
        kind: draft.kind,
        partOfSpeech: draft.partOfSpeech,
        explanation: draft.explanation,
        usageNote: draft.usageNote,
      });
      setEditing(false);
    } catch (err) {
      setLocalError(`${t('saveFailed')}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    setLocalError(null);
    try {
      await onDelete();
    } catch (err) {
      setLocalError(`${t('deleteFailed')}: ${err instanceof Error ? err.message : String(err)}`);
      setBusy(false);
    }
  };

  const runAction = async (action: () => Promise<void>, failKey: string) => {
    setBusy(true);
    setLocalError(null);
    try {
      await action();
    } catch (err) {
      setLocalError(`${t(failKey)}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const title = adjusting ? selectionText || '…' : (lookup?.selectedText ?? selectionText);
  const showCanonical =
    lookup &&
    !adjusting &&
    lookup.canonicalForm.toLowerCase() !== lookup.selectedText.toLowerCase();

  return (
    <div
      role="dialog"
      aria-label={title}
      className="pointer-events-auto w-[min(30rem,92%)] max-h-[45vh] overflow-y-auto rounded-xl bg-black/85 p-3 text-left text-sm text-white shadow-2xl ring-1 ring-white/15 backdrop-blur-md animate-in fade-in zoom-in-95 duration-150"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-base font-semibold text-indigo-200">{title}</span>
            {showCanonical && (
              <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-white/80">
                {lookup.canonicalForm}
              </span>
            )}
            {lookup && !adjusting && (
              <span className="rounded bg-indigo-500/30 px-1.5 py-0.5 text-[11px] text-indigo-100">
                {t(`kinds.${lookup.kind}`)}
              </span>
            )}
            {lookup?.partOfSpeech && !adjusting && (
              <span className="text-xs italic text-white/60">{lookup.partOfSpeech}</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-mr-1 -mt-1 rounded p-1 text-white/60 hover:bg-white/10 hover:text-white"
          aria-label={t('close')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Before the lookup: confirm the selection. */}
      {!lookup && (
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
              <p className="text-xs text-white/50">{t('selectionHint')}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onQuery}
                  className={cn(buttonClass, 'bg-indigo-500 text-white hover:bg-indigo-400')}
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
                <span className="text-[11px] text-white/40">{t('keysHint')}</span>
                <select
                  value={modelId}
                  onChange={(e) => onModelChange(e.target.value)}
                  className="ml-auto max-w-[11rem] rounded border border-white/15 bg-black/60 px-1.5 py-0.5 text-[11px] text-white/70"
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
      )}

      {/* A saved lookup: choosing which words it is attached to. */}
      {lookup && adjusting && (
        <div className="mt-2 space-y-2">
          <p className="text-xs text-white/55">{t('adjustHint')}</p>
          {status === 'error' && error && (
            <p className="rounded-md bg-red-500/20 px-2 py-1.5 text-xs text-red-100">
              {t('failed')}: {error}
            </p>
          )}
          {status === 'loading' ? (
            <div className="flex items-center gap-2 text-white/80">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('loading')}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void runAction(onSaveAdjust, 'saveFailed')}
                disabled={busy || !selectionText}
                className={cn(buttonClass, 'bg-indigo-500 text-white hover:bg-indigo-400')}
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {t('adjustSave')}
              </button>
              <button
                type="button"
                onClick={() => void onRequeryAdjust()}
                disabled={busy || !selectionText}
                className={cn(buttonClass, 'text-white/85 ring-1 ring-white/20 hover:bg-white/10')}
              >
                <Search className="h-3.5 w-3.5" />
                {t('adjustRequery')}
              </button>
              <button
                type="button"
                onClick={onCancelAdjust}
                disabled={busy}
                className={cn(buttonClass, 'text-white/70 hover:bg-white/10')}
              >
                {t('cancel')}
              </button>
              {!selectionText && (
                <span className="text-[11px] text-amber-200/80">{t('adjustEmpty')}</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* A saved lookup: view mode. */}
      {lookup && !editing && !adjusting && (
        <div className="mt-2 space-y-2">
          {correctedFrom && (
            <div className="flex items-center gap-2 rounded-md bg-sky-500/15 px-2 py-1.5 text-xs text-sky-100">
              <span className="min-w-0 flex-1">{t('corrected', { original: correctedFrom })}</span>
              <button
                type="button"
                onClick={() => void runAction(onUndoCorrection, 'saveFailed')}
                disabled={busy}
                className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-sky-100/90 hover:bg-white/10"
              >
                <Undo2 className="h-3 w-3" />
                {t('undoCorrection')}
              </button>
            </div>
          )}
          <p className="whitespace-pre-wrap leading-relaxed text-white/95">{lookup.explanation}</p>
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
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
            <button
              type="button"
              onClick={() => onSeek(lookup.startTime)}
              className="font-mono text-[11px] text-indigo-200/80 hover:text-indigo-100"
            >
              {formatTime(lookup.startTime)}
            </button>
            <span className="text-[11px] text-white/40">
              {lookup.userEdited ? t('edited') : t('saved')}
              {lookup.model ? ` · ${lookup.model}` : ''}
            </span>
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={onEditSubtitle}
                disabled={busy}
                title={t('editSubtitleHint')}
                className={cn(buttonClass, 'text-white/80 hover:bg-white/10')}
              >
                <Captions className="h-3.5 w-3.5" />
                {t('editSubtitle')}
              </button>
              <button
                type="button"
                onClick={onStartAdjust}
                disabled={busy}
                className={cn(buttonClass, 'text-white/80 hover:bg-white/10')}
              >
                <TextSelect className="h-3.5 w-3.5" />
                {t('adjust')}
              </button>
              <button
                type="button"
                onClick={startEdit}
                disabled={busy}
                className={cn(buttonClass, 'text-white/80 hover:bg-white/10')}
              >
                <Pencil className="h-3.5 w-3.5" />
                {t('edit')}
              </button>
              <button
                type="button"
                onClick={handleDelete}
                onBlur={() => setConfirmDelete(false)}
                disabled={busy}
                className={cn(
                  buttonClass,
                  confirmDelete
                    ? 'bg-red-500/80 text-white hover:bg-red-500'
                    : 'text-red-200/80 hover:bg-red-500/20',
                )}
              >
                {busy && confirmDelete ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                {confirmDelete ? t('confirmDelete') : t('delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A saved lookup: edit mode. */}
      {lookup && editing && !adjusting && (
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
              onClick={() => setEditing(false)}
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
      )}

      {localError && (
        <p className="mt-2 rounded-md bg-red-500/20 px-2 py-1.5 text-xs text-red-100">
          {localError}
        </p>
      )}
    </div>
  );
}
