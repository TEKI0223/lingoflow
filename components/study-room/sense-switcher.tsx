'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Loader2, Plus, Shuffle } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { EntrySense, WordLookup } from '@/types/lookup';

interface SenseSwitcherProps {
  lookup: WordLookup;
  /** Moves the lookup to another sense of its entry, or to a new one ('new'). */
  onChoose: (senseId: string) => Promise<unknown>;
}

/** "Change sense": lists the senses of the lookup's entry to file the lookup under another. */
export function SenseSwitcher({ lookup, onChoose }: SenseSwitcherProps) {
  const t = useTranslations('lookup');
  const [senses, setSenses] = useState<EntrySense[] | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const currentId = lookup.sense?.id;

  const toggle = async () => {
    if (open) return setOpen(false);
    setOpen(true);
    setError(null);
    try {
      const res = await fetch(`/api/lookups/${lookup.id}/senses`);
      const data = (await res.json()) as { senses?: EntrySense[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? res.statusText);
      setSenses(data.senses ?? []);
    } catch (err) {
      setError(`${t('senseLoadFailed')}: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const choose = async (senseId: string) => {
    setBusy(senseId);
    setError(null);
    try {
      await onChoose(senseId);
      setOpen(false);
      setSenses(null);
    } catch (err) {
      setError(`${t('saveFailed')}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void toggle()}
        aria-expanded={open}
        title={t('senseSwitch')}
        className="inline-flex shrink-0 items-center gap-1 rounded px-1 py-0.5 text-[11px] text-white/50 transition-colors hover:bg-white/10 hover:text-white"
      >
        <Shuffle className="h-3 w-3" />
        {t('senseSwitch')}
      </button>
      {open && (
        <div className="basis-full space-y-1 rounded-md bg-white/[0.06] p-2 ring-1 ring-white/10">
          <p className="text-[11px] text-white/45">{t('senseSwitchTitle')}</p>
          {!senses && !error && <Loader2 className="h-3.5 w-3.5 animate-spin text-white/60" />}
          {senses?.map((sense) => {
            const current = sense.id === currentId;
            return (
              <button
                key={sense.id}
                type="button"
                disabled={current || busy !== null}
                onClick={() => void choose(sense.id)}
                className={cn(
                  'flex w-full items-start gap-2 rounded px-1.5 py-1 text-left text-xs transition-colors',
                  current ? 'bg-emerald-500/15 text-white' : 'text-white/85 hover:bg-white/10',
                )}
              >
                <span lang="en" className="min-w-0 flex-1 leading-relaxed">
                  {sense.partOfSpeech && (
                    <span className="mr-1 italic text-white/50">{sense.partOfSpeech}</span>
                  )}
                  {sense.definition || t('senseNoDefinition')}
                </span>
                <span className="shrink-0 text-[10px] text-white/45">
                  {current ? t('senseCurrent') : t('senseExamples', { count: sense.examples })}
                </span>
                {busy === sense.id ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                ) : (
                  current && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                )}
              </button>
            );
          })}
          {senses && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void choose('new')}
              className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-xs text-white/70 transition-colors hover:bg-white/10"
            >
              {busy === 'new' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {t('senseAsNew')}
            </button>
          )}
          {error && <p className="text-xs text-red-200">{error}</p>}
        </div>
      )}
    </>
  );
}
