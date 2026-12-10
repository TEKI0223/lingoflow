'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Loader2, Rows3, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { cleanLineText, MAX_LINE_LENGTH } from '@/lib/utils/line-edit';

interface SubtitleWordReplaceProps {
  /** The selected words as they are in the subtitle (outer punctuation left out). */
  initial: string;
  /** Saves the replacement; rejects to stay open. */
  onSave: (replacement: string) => Promise<void>;
  onCancel: () => void;
  /** Switches to editing the whole line instead. */
  onEditLine: () => void;
}

const buttonClass =
  'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium transition-colors disabled:opacity-50';

/** In the lookup card: type what the selected subtitle words should be. Enter saves, Esc cancels. */
export function SubtitleWordReplace({
  initial,
  onSave,
  onCancel,
  onEditLine,
}: SubtitleWordReplaceProps) {
  const t = useTranslations('lookup');
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.select();
  }, []);

  const save = async () => {
    if (saving) return;
    if (cleanLineText(value) === cleanLineText(initial)) {
      onCancel();
      return;
    }
    setSaving(true);
    try {
      await onSave(value);
    } catch {
      setSaving(false);
    }
  };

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
            void save();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
        aria-label={t('editSubtitle')}
        spellCheck={false}
        className="w-full rounded-md border border-white/20 bg-white/10 px-2 py-1.5 text-sm text-white placeholder:text-white/40 focus:border-indigo-300 focus:outline-none"
        placeholder={t('replaceEmpty')}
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
          onClick={onCancel}
          disabled={saving}
          className={cn(buttonClass, 'text-white/70 hover:bg-white/10')}
        >
          <X className="h-3 w-3" />
          {t('cancel')}
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className={cn(buttonClass, 'bg-indigo-500 text-white hover:bg-indigo-400')}
        >
          {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
          {t('save')}
        </button>
      </div>
    </div>
  );
}
