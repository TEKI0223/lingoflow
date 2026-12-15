'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { saveVersionBody, WritingRequestError } from '@/lib/api/writing';
import { chineseRuns, countWords } from '@/lib/writing/text';
import { useWriting } from './writing-context';

const SAVE_DELAY_MS = 800;
const RETRY_DELAY_MS = 5000;

type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

interface Props {
  versionId: string;
  body: string;
  readOnly: boolean;
  onChange: (body: string) => void;
  /** After a save: which word bank items the saved text uses. */
  onSaved: (used: number[]) => void;
}

/** The text of one version: saved a moment after typing stops, and when leaving it. */
export function VersionEditor({ versionId, body, readOnly, onChange, onSaved }: Props) {
  const t = useTranslations('writing');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);
  const left = useRef(false);
  const { saveRef } = useWriting();

  async function flush() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const text = pending.current;
    if (text === null) return;
    pending.current = null;
    setSaveState('saving');
    try {
      const { used } = await saveVersionBody(versionId, text);
      if (!left.current) onSaved(used);
      setSaveState((state) => (pending.current === null ? 'saved' : state));
    } catch (err) {
      // A deleted version is not saved again; after leaving, the retry stops too.
      if (err instanceof WritingRequestError && err.status === 404) return;
      if (pending.current === null) pending.current = text;
      setSaveState('failed');
      if (!left.current) timer.current = setTimeout(() => void flush(), RETRY_DELAY_MS);
    }
  }

  // Save what is left when leaving this version or the page.
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flushRef.current();
    };
    document.addEventListener('visibilitychange', onHide);
    left.current = false;
    const save = () => flushRef.current();
    saveRef.current = save;
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      if (saveRef.current === save) saveRef.current = null;
      left.current = true;
      void flushRef.current();
    };
  }, [saveRef]);

  function change(text: string) {
    onChange(text);
    pending.current = text;
    setSaveState('idle');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  }

  const chinese = chineseRuns(body).length;
  return (
    <div className="flex flex-col gap-2">
      <textarea
        value={body}
        onChange={(e) => change(e.target.value)}
        onBlur={() => void flush()}
        readOnly={readOnly}
        placeholder={readOnly ? undefined : t('bodyPlaceholder')}
        spellCheck
        lang="en"
        className="field-sizing-content min-h-[55vh] w-full resize-none rounded-xl border border-border bg-card px-6 py-5 text-[17px] leading-8 outline-none placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 read-only:bg-muted/30"
      />
      <div className="flex items-center gap-3 px-1 text-xs text-muted-foreground">
        <span className="tabular-nums">{t('words', { count: countWords(body) })}</span>
        {chinese > 0 && (
          <span className="text-amber-700 dark:text-amber-400">
            {t('chineseLeft', { count: chinese })}
          </span>
        )}
        {readOnly ? (
          <span className="ml-auto">{t('readOnly')}</span>
        ) : (
          <span className={`ml-auto ${saveState === 'failed' ? 'text-destructive' : ''}`}>
            {saveState === 'saving'
              ? t('saving')
              : saveState === 'saved'
                ? t('saved')
                : saveState === 'failed'
                  ? t('saveFailed')
                  : ''}
          </span>
        )}
      </div>
    </div>
  );
}
