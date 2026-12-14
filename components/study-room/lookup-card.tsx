'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Captions,
  Loader2,
  Pencil,
  RotateCw,
  Search,
  TextSelect,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/utils/format';
import { SubtitleChangeNote, SubtitleFixNote, SubtitleWordReplace } from './subtitle-word-replace';
import type { SubtitleFixAction } from '@/hooks/use-subtitle-fix';
import type { WordEdit } from '@/hooks/use-word-edit';
import { LookupSelectionPanel } from './lookup-selection-panel';
import type { LookupEditPayload, WordLookup } from '@/types/lookup';
import { LookupEditForm } from './lookup-edit-form';
import { LookupBody } from './lookup-summary';
import { SenseSwitcher } from './sense-switcher';
import { RequeryQuestion } from './requery-question';
import type { LookupStatus } from '@/hooks/use-subtitle-lookup';
import { useClaudeQuota } from '@/lib/ai/quota-store';
import { reportedWith } from '@/lib/ai/claude-quota';
import { ClaudeQuotaNote } from './claude-quota-note';

interface LookupCardProps {
  /** Text currently selected (shown before a lookup has been made). */
  selectionText: string;
  lookup: WordLookup | null;
  status: LookupStatus;
  error: string | null;
  modelId: string;
  onModelChange: (id: string) => void;
  onQuery: () => void;
  question: string;
  onQuestionChange: (question: string) => void;
  onClose: () => void;
  onSave: (id: string, payload: LookupEditPayload) => Promise<unknown>;
  onDelete: () => Promise<void>;
  onSeek: (time: number) => void;
  /** Editing which words the lookup is attached to (selection = `selectionText`). */
  adjusting: boolean;
  /** Set when the AI corrected the selection: the text the user had selected. */
  correctedFrom: string | null;
  /** The lookups the AI split the selection into (this one among them), to switch between. */
  splitLookups: WordLookup[] | null;
  onOpenLookup: (id: string) => void;
  onStartAdjust: () => void;
  onCancelAdjust: () => void;
  onSaveAdjust: () => Promise<void>;
  onRequeryAdjust: () => Promise<void>;
  onUndoCorrection: () => Promise<void>;
  /** Looks the saved lookup's words up again, to compare before replacing it. */
  requery: {
    run: (question: string | null) => Promise<void>;
    loading: boolean;
    error: string | null;
  };
  /** Opens the editor for the subtitle line the lookup is on. */
  onEditSubtitle: () => void;
  /** Set when the selection is one run of words on one line: replace just those words. */
  wordEdit: WordEdit | null;
  /** A subtitle fix the AI suggested in this lookup's line. */
  subtitleFix: SubtitleFixAction | null;
}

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
  question,
  onQuestionChange,
  onClose,
  onSave,
  onDelete,
  onSeek,
  adjusting,
  correctedFrom,
  splitLookups,
  onOpenLookup,
  onStartAdjust,
  onCancelAdjust,
  onSaveAdjust,
  onRequeryAdjust,
  onUndoCorrection,
  requery,
  onEditSubtitle,
  wordEdit,
  subtitleFix,
}: LookupCardProps) {
  const t = useTranslations('lookup');
  const quota = useClaudeQuota();
  const [editing, setEditing] = useState(false);
  // Typing what the selected subtitle words should be: for which selection it was opened, so a
  // different selection or lookup closes it.
  const selectionKey = `${lookup?.id ?? ''}|${selectionText}`;
  const [replacingKey, setReplacingKey] = useState<string | null>(null);
  const replacing = replacingKey === selectionKey;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  // Asking which question to re-query with (for this lookup).
  const [requeryFor, setRequeryFor] = useState<string | null>(null);
  // Leave edit/delete state when a different lookup is shown.
  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    setLocalError(null);
  }, [lookup?.id]);

  const editSubtitle = () => (wordEdit ? setReplacingKey(selectionKey) : onEditSubtitle());

  const startEdit = () => {
    setLocalError(null);
    setEditing(true);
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

      {replacing && wordEdit && (
        <SubtitleWordReplace
          key={wordEdit.initial}
          wordEdit={wordEdit}
          onClose={() => setReplacingKey(null)}
          onEditLine={onEditSubtitle}
        />
      )}

      {/* Before the lookup: confirm the selection. */}
      {!lookup && !replacing && (
        <LookupSelectionPanel
          status={status}
          error={error}
          modelId={modelId}
          onModelChange={onModelChange}
          onQuery={onQuery}
          question={question}
          onQuestionChange={onQuestionChange}
          onClose={onClose}
          onEditSubtitle={onEditSubtitle}
          wordEdit={wordEdit}
        />
      )}

      {/* A saved lookup: choosing which words it is attached to. */}
      {lookup && adjusting && !replacing && (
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
      {lookup && !editing && !adjusting && !replacing && (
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
          {splitLookups && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-md bg-sky-500/15 px-2 py-1.5 text-xs text-sky-100">
              <span>{t('split', { count: splitLookups.length })}</span>
              {splitLookups.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onOpenLookup(l.id)}
                  aria-current={l.id === lookup.id}
                  className={cn(
                    'rounded px-1.5 py-0.5 font-medium transition-colors',
                    l.id === lookup.id
                      ? 'bg-sky-400/40 text-white'
                      : 'text-sky-100/90 underline decoration-sky-300/50 underline-offset-2 hover:bg-white/10',
                  )}
                >
                  {l.selectedText}
                </button>
              ))}
            </div>
          )}
          {requery.error && (
            <p className="rounded-md bg-red-500/20 px-2 py-1.5 text-xs text-red-100">
              {t('failed')}: {requery.error}
            </p>
          )}
          {subtitleFix && <SubtitleFixNote fix={subtitleFix} />}
          {wordEdit && <SubtitleChangeNote wordEdit={wordEdit} />}
          <LookupBody
            lookup={lookup}
            senseAction={
              lookup.sense && (
                <SenseSwitcher
                  lookup={lookup}
                  onChoose={(senseId) => onSave(lookup.id, { senseId })}
                />
              )
            }
          />
          {requeryFor === lookup.id && !requery.loading && (
            <RequeryQuestion
              initial={lookup.question}
              onRun={(question) => {
                setRequeryFor(null);
                void requery.run(question);
              }}
              onCancel={() => setRequeryFor(null)}
            />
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
            <button
              type="button"
              onClick={() => setRequeryFor((id) => (id === lookup.id ? null : lookup.id))}
              disabled={busy || requery.loading}
              aria-expanded={requeryFor === lookup.id}
              title={t('requeryHint')}
              className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] text-white/55 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
            >
              {requery.loading ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RotateCw className="h-3 w-3" />
              )}
              {requery.loading ? t('loading') : t('requery')}
            </button>
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={editSubtitle}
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
          {/* Right after a lookup: the subscription's usage that call reported. */}
          {quota && reportedWith(quota, lookup.createdAt) && (
            <ClaudeQuotaNote quota={quota} className="justify-end" />
          )}
        </div>
      )}

      {/* A saved lookup: edit mode. */}
      {lookup && editing && !adjusting && !replacing && (
        <LookupEditForm
          key={lookup.id}
          lookup={lookup}
          onSave={(payload) => onSave(lookup.id, payload)}
          onClose={() => setEditing(false)}
        />
      )}

      {localError && (
        <p className="mt-2 rounded-md bg-red-500/20 px-2 py-1.5 text-xs text-red-100">
          {localError}
        </p>
      )}
    </div>
  );
}
