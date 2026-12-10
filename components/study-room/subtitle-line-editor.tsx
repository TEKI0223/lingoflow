'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Loader2, Undo2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { cleanLineText, MAX_LINE_LENGTH } from '@/lib/utils/line-edit';
import type { TranscriptSegment } from '@/types/transcript';

interface SubtitleLineEditorProps {
  segment: TranscriptSegment;
  /** `overlay`: on the video (theater). `list`: in a transcript list row. */
  variant: 'overlay' | 'list';
  /** Saves the new text; rejects to keep the editor open. */
  onSave: (text: string) => Promise<void>;
  onCancel: () => void;
}

const STYLES = {
  overlay: {
    box: 'w-full max-w-3xl rounded-lg bg-black/80 p-2 text-left text-white shadow-xl ring-1 ring-white/15',
    field:
      'border-white/25 bg-white/10 text-white placeholder:text-white/40 focus:border-indigo-300',
    muted: 'text-white/55',
    button: 'text-white/80 hover:bg-white/10',
    primary: 'bg-indigo-500 text-white hover:bg-indigo-400',
  },
  list: {
    box: 'w-full',
    field: 'border-border bg-background text-foreground focus:border-primary',
    muted: 'text-muted-foreground',
    button: 'text-muted-foreground hover:bg-muted hover:text-foreground',
    primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
  },
} as const;

const buttonClass =
  'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium transition-colors disabled:opacity-50';

/** Edits the text of one subtitle line in place. Enter saves, Esc cancels. */
export function SubtitleLineEditor({
  segment,
  variant,
  onSave,
  onCancel,
}: SubtitleLineEditorProps) {
  const t = useTranslations('transcript');
  const [value, setValue] = useState(segment.text);
  const [saving, setSaving] = useState(false);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const style = STYLES[variant];

  // Grow with the text; focus with the caret at the end on open.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
  }, [value]);
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  }, []);

  const save = async (text: string) => {
    const cleaned = cleanLineText(text);
    if (!cleaned || saving) return;
    if (cleaned === segment.text) {
      onCancel();
      return;
    }
    setSaving(true);
    try {
      await onSave(cleaned);
    } catch {
      setSaving(false);
    }
  };

  const original = segment.original_text;

  return (
    <div
      className={cn(style.box, 'pointer-events-auto space-y-1.5')}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <textarea
        ref={fieldRef}
        value={value}
        rows={1}
        maxLength={MAX_LINE_LENGTH}
        disabled={saving}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void save(value);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
        aria-label={t('editLine')}
        spellCheck={false}
        className={cn(
          'block w-full resize-none overflow-hidden rounded-md border px-2 py-1 text-[15px] leading-relaxed outline-none',
          style.field,
        )}
      />
      {original && (
        <p className={cn('text-xs', style.muted)}>{t('originalText', { text: original })}</p>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <span className={cn('mr-auto text-[11px]', style.muted)}>{t('editLineHint')}</span>
        {original && cleanLineText(value) !== original && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void save(original)}
            className={cn(buttonClass, style.button)}
          >
            <Undo2 className="h-3 w-3" />
            {t('restoreOriginal')}
          </button>
        )}
        <button
          type="button"
          disabled={saving}
          onClick={onCancel}
          className={cn(buttonClass, style.button)}
        >
          <X className="h-3 w-3" />
          {t('cancelEdit')}
        </button>
        <button
          type="button"
          disabled={saving || !cleanLineText(value)}
          onClick={() => void save(value)}
          className={cn(buttonClass, style.primary)}
        >
          {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
          {t('saveLine')}
        </button>
      </div>
    </div>
  );
}
