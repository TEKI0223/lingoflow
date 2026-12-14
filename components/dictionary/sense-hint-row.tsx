'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, Loader2, Plus, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/utils/format';
import { addSenseExample, recordSenseEvent, undoSenseEvent } from '@/lib/api/senses';
import type { SenseSummary } from '@/lib/dictionary/senses';
import type { TokenPosition } from '@/lib/utils/subtitle-tokens';
import type { SenseEventKind, WordLookup } from '@/types/lookup';

interface SenseHintRowProps {
  sense: SenseSummary;
  /** Shown before the definition when the sense is of another expression than the selection. */
  showCanonical: boolean;
  videoExtId: string;
  /** The words selected now: where the event happened, and what "add as example" saves. */
  positions: TokenPosition[];
  onExampleAdded: (lookup: WordLookup) => void;
}

type Recorded = { kind: SenseEventKind; eventId: string };

/**
 * One sense met before: its English definition (the explanation from then on demand), and
 * "forgot" / "remembered" to record how it went this time; after "forgot", the sentence can be
 * kept as an example of the sense.
 */
export function SenseHintRow({
  sense,
  showCanonical,
  videoExtId,
  positions,
  onExampleAdded,
}: SenseHintRowProps) {
  const t = useTranslations('dictionary');
  const [open, setOpen] = useState(false);
  const [recorded, setRecorded] = useState<Recorded | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = sense.examples[0];
  const source =
    latest.videoExtId === videoExtId ? t('thisVideo') : latest.videoTitle || t('untitledVideo');
  const place = { videoId: videoExtId, positions };

  const run = async (what: string, action: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(`${t('eventFailed')}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const record = (kind: SenseEventKind) =>
    run(kind, async () => {
      if (!sense.senseId) return;
      const eventId = await recordSenseEvent(sense.senseId, kind, place);
      setRecorded({ kind, eventId });
    });
  const undo = () =>
    run('undo', async () => {
      if (!recorded) return;
      await undoSenseEvent(recorded.eventId);
      setRecorded(null);
    });
  const addExample = () =>
    run('example', async () => {
      if (!sense.senseId) return;
      onExampleAdded(await addSenseExample(sense.senseId, place, recorded?.eventId ?? null));
    });

  const smallButton =
    'inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] transition-colors disabled:opacity-50';

  return (
    <li className="py-1">
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          title={t('showExplanation')}
          aria-expanded={open}
          className="min-w-0 flex-1 text-left text-[13px] leading-snug"
        >
          {showCanonical && (
            <span className="mr-1.5 rounded bg-white/10 px-1 font-mono text-[11px] text-white/80">
              {sense.canonicalForm}
            </span>
          )}
          {sense.partOfSpeech && (
            <span className="mr-1 text-[11px] italic text-white/45">{sense.partOfSpeech}</span>
          )}
          <span lang="en" className={sense.definition ? 'text-emerald-100/95' : 'text-white/45'}>
            {sense.definition || t('noSense')}
          </span>
          <span className="ml-1.5 text-[11px] text-white/40">×{sense.examples.length}</span>
          <ChevronDown
            className={cn(
              'ml-1 inline h-3 w-3 text-white/40 transition-transform',
              open && 'rotate-180',
            )}
          />
        </button>
        {sense.senseId && !recorded && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void record('forgot')}
              disabled={busy !== null}
              title={t('forgotHint')}
              className={cn(smallButton, 'bg-amber-500/20 text-amber-100 hover:bg-amber-500/35')}
            >
              {busy === 'forgot' && <Loader2 className="h-3 w-3 animate-spin" />}
              {t('forgot')}
            </button>
            <button
              type="button"
              onClick={() => void record('remembered')}
              disabled={busy !== null}
              title={t('rememberedHint')}
              className={cn(
                smallButton,
                'bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/35',
              )}
            >
              {busy === 'remembered' && <Loader2 className="h-3 w-3 animate-spin" />}
              {t('remembered')}
            </button>
          </div>
        )}
      </div>
      {open && (
        <div className="mt-1 border-l border-white/15 pl-2">
          <p className="line-clamp-3 text-xs leading-snug text-white/80">{latest.explanation}</p>
          <p className="mt-0.5 truncate text-[11px] text-white/40">
            {t('latestFrom', { source, time: formatTime(latest.startTime) })}
          </p>
        </div>
      )}
      {recorded && (
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className={recorded.kind === 'forgot' ? 'text-amber-200' : 'text-emerald-200'}>
            {recorded.kind === 'forgot' ? t('recordedForgot') : t('recordedRemembered')}
          </span>
          {recorded.kind === 'forgot' && (
            <button
              type="button"
              onClick={() => void addExample()}
              disabled={busy !== null}
              title={t('addExampleHint')}
              className={cn(smallButton, 'text-white/75 ring-1 ring-white/20 hover:bg-white/10')}
            >
              {busy === 'example' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Plus className="h-3 w-3" />
              )}
              {t('addExample')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void undo()}
            disabled={busy !== null}
            className={cn(smallButton, 'text-white/55 hover:bg-white/10 hover:text-white')}
          >
            <Undo2 className="h-3 w-3" />
            {t('undo')}
          </button>
        </div>
      )}
      {error && <p className="mt-1 text-[11px] text-red-200">{error}</p>}
    </li>
  );
}
