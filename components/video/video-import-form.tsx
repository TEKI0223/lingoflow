'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { importVideo, type ImportVideoState } from '@/app/actions/import-video';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { parseVideoEntryMode, type VideoEntryMode } from '@/lib/study-room/study-mode-routing';
import { Loader2, ArrowRight } from 'lucide-react';

const INITIAL_STATE: ImportVideoState = {};
const ENTRY_MODE_STORAGE_KEY = 'lingoflow-dashboard-entry-mode';

export function VideoImportForm() {
  const t = useTranslations('dashboard');
  const locale = useLocale();
  const [entryMode, setEntryMode] = useState<VideoEntryMode>('cc');

  // Server Action error codes → i18n strings
  const ERROR_MESSAGES: Record<string, string> = {
    invalidUrl: t('errorInvalidUrl'),
    noSubtitles: t('errorNoSubtitles'),
    saveFailed: t('errorSaveFailed'),
  };

  // Bind locale into the server action
  const importWithLocale = importVideo.bind(null, locale);
  const [state, action, isPending] = useActionState(importWithLocale, INITIAL_STATE);

  // Auto-focus input on mount
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    // The saved preference lives in localStorage, which is only readable after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEntryMode(parseVideoEntryMode(localStorage.getItem(ENTRY_MODE_STORAGE_KEY)));
  }, []);

  const handleEntryModeChange = (nextMode: VideoEntryMode) => {
    setEntryMode(nextMode);
    localStorage.setItem(ENTRY_MODE_STORAGE_KEY, nextMode);
    window.dispatchEvent(new CustomEvent('lingoflow-entry-mode-change', { detail: nextMode }));
  };

  return (
    <div className="w-full max-w-2xl">
      <div className="mb-3 flex flex-wrap items-center justify-center gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-full border border-border bg-background p-0.5">
            {(['cc', 'scribe', 'fill'] as const).map((studyMode) => (
              <button
                key={studyMode}
                type="button"
                onClick={() => handleEntryModeChange(studyMode)}
                className={`rounded-full px-3 py-1 font-medium transition-colors ${
                  entryMode === studyMode
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t(`entryMode.${studyMode}`)}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => handleEntryModeChange('cinema')}
            className={`rounded-full border px-3 py-1 font-medium transition-colors ${
              entryMode === 'cinema'
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground'
            }`}
          >
            {t('entryMode.cinema')}
          </button>
        </div>
      </div>

      <form action={action}>
        <input type="hidden" name="mode" value={entryMode} />
        <div className="flex items-stretch gap-2">
          <div className="relative flex-1">
            <Input
              ref={inputRef}
              name="url"
              type="url"
              placeholder={t('urlPlaceholder')}
              disabled={isPending}
              className={`h-11 pr-4 ${state.error ? 'border-destructive ring-destructive/20' : ''}`}
              autoComplete="off"
            />
          </div>
          <Button type="submit" size="lg" disabled={isPending} className="h-11 shrink-0 gap-2 px-4">
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('importing')}
              </>
            ) : (
              <>
                <ArrowRight className="h-4 w-4" />
                {t('importVideo')}
              </>
            )}
          </Button>
        </div>

        {/* Error message */}
        {state.error && (
          <p className="mt-2 text-sm text-destructive animate-in fade-in slide-in-from-top-1">
            {ERROR_MESSAGES[state.error] ?? state.error}
          </p>
        )}

        {/* Loading hint */}
        {isPending && (
          <p className="mt-2 text-sm text-muted-foreground animate-in fade-in">
            {t('importingHint')}
          </p>
        )}
      </form>
    </div>
  );
}
