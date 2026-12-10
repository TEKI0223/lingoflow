'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Captions, Check, Loader2, Rows3, Undo2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { cleanLineText, MAX_LINE_LENGTH } from '@/lib/utils/line-edit';
import type { SubtitleFixAction } from '@/hooks/use-subtitle-fix';
import type { WordEdit } from '@/hooks/use-word-edit';

const buttonClass =
  'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium transition-colors disabled:opacity-50';

const inputClass =
  'min-w-0 flex-1 rounded-md border border-white/20 bg-white/10 px-2 py-1 text-sm text-white placeholder:text-white/40 focus:border-indigo-300 focus:outline-none';

/** Saves the input's value unless unchanged; `saving` while the request runs. */
function useWordSave(initial: string, onSave: (value: string) => Promise<void>) {
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const changed = cleanLineText(value) !== cleanLineText(initial);
  const save = async () => {
    if (saving || !changed) return;
    setSaving(true);
    try {
      await onSave(value);
    } catch {
      // The watch room shows the error; keep the input as typed.
    } finally {
      setSaving(false);
    }
  };
  return { value, setValue, saving, changed, save };
}

/** "Subtitle had: … · Restore" for words changed by hand. */
export function SubtitleChangeNote({ wordEdit }: { wordEdit: WordEdit }) {
  const t = useTranslations('lookup');
  const [busy, setBusy] = useState(false);
  if (wordEdit.original === null) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-amber-200/90">
      <span className="min-w-0">
        {wordEdit.original
          ? t('subtitleOriginal', { text: wordEdit.original })
          : t('subtitleAdded')}
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await wordEdit.onRestore();
          } catch {
            // Reported by the watch room.
          } finally {
            setBusy(false);
          }
        }}
        className={cn(buttonClass, 'px-1.5 text-amber-100 hover:bg-amber-400/20')}
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Undo2 className="h-3 w-3" />}
        {t('restoreWords')}
      </button>
    </p>
  );
}

interface SubtitleWordInputProps {
  wordEdit: WordEdit;
  /** Focus changes, so the card can grey out "Look up" while Enter saves the words. */
  onFocusChange: (focused: boolean) => void;
}

/**
 * The lookup card before a lookup: the selected words in an input, editable in place. While it
 * has focus, Enter saves (the check button lights up); Esc puts the words back and leaves it.
 */
export function SubtitleWordInput({ wordEdit, onFocusChange }: SubtitleWordInputProps) {
  const t = useTranslations('lookup');
  const { value, setValue, saving, changed, save } = useWordSave(wordEdit.initial, wordEdit.onSave);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const setFocus = (next: boolean) => {
    setFocused(next);
    onFocusChange(next);
  };
  const armed = focused && changed;

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5">
        <Captions className="h-3.5 w-3.5 shrink-0 text-white/50" />
        <input
          ref={inputRef}
          value={value}
          maxLength={MAX_LINE_LENGTH}
          disabled={saving}
          onChange={(e) => setValue(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter') {
              e.preventDefault();
              if (changed) void save();
              else inputRef.current?.blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setValue(wordEdit.initial);
              inputRef.current?.blur();
            }
          }}
          aria-label={t('editSubtitle')}
          spellCheck={false}
          placeholder={t('replaceEmpty')}
          className={inputClass}
        />
        <button
          type="button"
          // Keep the input focused, so the click saves rather than blurring first.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => void save()}
          disabled={saving || !changed}
          title={t('saveWords')}
          aria-label={t('saveWords')}
          className={cn(
            'rounded-md p-1.5 transition-colors disabled:opacity-40',
            armed
              ? 'bg-emerald-500 text-white ring-2 ring-emerald-300/60 hover:bg-emerald-400'
              : 'text-white/60 hover:bg-white/10',
          )}
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
      {/* Indented past the icon, under the input. */}
      {wordEdit.original !== null && (
        <div className="pl-5">
          <SubtitleChangeNote wordEdit={wordEdit} />
        </div>
      )}
    </div>
  );
}

interface SubtitleWordReplaceProps {
  wordEdit: WordEdit;
  /** Called after saving or restoring, and on cancel. */
  onClose: () => void;
  /** Switches to editing the whole line instead. */
  onEditLine: () => void;
}

/** A saved lookup's card: type what the selected subtitle words should be. Enter saves, Esc cancels. */
export function SubtitleWordReplace({ wordEdit, onClose, onEditLine }: SubtitleWordReplaceProps) {
  const t = useTranslations('lookup');
  const { value, setValue, saving, changed, save } = useWordSave(wordEdit.initial, async (v) => {
    await wordEdit.onSave(v);
    onClose();
  });
  const inputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, []);

  return (
    <div className="mt-2 space-y-1.5">
      <p className="text-xs text-white/55">{t('replaceHint')}</p>
      <input
        ref={inputRef}
        value={value}
        maxLength={MAX_LINE_LENGTH}
        disabled={saving}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            if (changed) void save();
            else onClose();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }
        }}
        aria-label={t('editSubtitle')}
        spellCheck={false}
        placeholder={t('replaceEmpty')}
        className={cn(inputClass, 'w-full py-1.5')}
      />
      <SubtitleChangeNote
        wordEdit={{
          ...wordEdit,
          onRestore: async () => {
            await wordEdit.onRestore();
            onClose();
          },
        }}
      />
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={onEditLine}
          disabled={saving}
          className={cn(buttonClass, 'mr-auto text-white/70 hover:bg-white/10')}
        >
          <Rows3 className="h-3 w-3" />
          {t('editWholeLine')}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className={cn(buttonClass, 'text-white/70 hover:bg-white/10')}
        >
          <X className="h-3 w-3" />
          {t('cancel')}
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !changed}
          className={cn(buttonClass, 'bg-indigo-500 text-white hover:bg-indigo-400')}
        >
          {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
          {t('save')}
        </button>
      </div>
    </div>
  );
}

/** A saved lookup's card: the subtitle fix the AI suggested, applied with one click. */
export function SubtitleFixNote({ fix }: { fix: SubtitleFixAction }) {
  const t = useTranslations('lookup');
  const [busy, setBusy] = useState<'apply' | 'dismiss' | null>(null);
  const act = async (which: 'apply' | 'dismiss') => {
    setBusy(which);
    try {
      await (which === 'apply' ? fix.onApply() : fix.onDismiss());
    } catch {
      // Reported by the watch room.
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-amber-500/15 px-2 py-1.5 text-xs text-amber-100">
      <span className="min-w-0 flex-1">
        {t('subtitleFix', { wrong: fix.wrong, correct: fix.correct })}
      </span>
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => void act('apply')}
        title={t('applyFixHint')}
        className={cn(buttonClass, 'bg-amber-400/25 text-amber-50 hover:bg-amber-400/40')}
      >
        {busy === 'apply' ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <Check className="h-3 w-3" />
        )}
        {t('applyFix')}
      </button>
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => void act('dismiss')}
        className={cn(buttonClass, 'text-amber-100/80 hover:bg-white/10')}
      >
        {busy === 'dismiss' ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
        {t('dismissFix')}
      </button>
    </div>
  );
}
