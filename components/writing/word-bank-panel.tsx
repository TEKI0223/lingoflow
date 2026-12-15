'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { BookOpen, Check, Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { generateWordBank } from '@/lib/api/writing';
import type { WordBank } from '@/types/writing';

interface Props {
  versionId: string;
  wordBank: WordBank | null;
  used: number[];
  /** Only the newest version can get a (new) word bank. */
  canGenerate: boolean;
  onGenerated: (wordBank: WordBank, used: number[]) => void;
}

/**
 * Expressions to use in this version: from the learner's dictionary (marked) and a few common ones.
 * Those found in the text are ticked.
 */
export function WordBankPanel({ versionId, wordBank, used, canGenerate, onGenerated }: Props) {
  const t = useTranslations('writing');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const result = await generateWordBank(versionId);
      onGenerated(result.wordBank, result.used);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const usedSet = new Set(used);
  return (
    <div className="flex min-h-0 flex-col">
      {wordBank && wordBank.items.length > 0 ? (
        <>
          <p className="px-4 pt-3 text-xs text-muted-foreground">
            {t('wordBankUsed', { used: usedSet.size, total: wordBank.items.length })}
          </p>
          <ul className="flex flex-col gap-0.5 overflow-y-auto px-2 py-2">
            {wordBank.items.map((item, i) => (
              <li
                key={item.expression}
                className={`rounded-lg px-2 py-2 ${usedSet.has(i) ? 'bg-emerald-500/8' : ''}`}
              >
                <div className="flex items-center gap-1.5">
                  {usedSet.has(i) ? (
                    <Check
                      className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                      aria-label={t('wordBankUsedOne')}
                    />
                  ) : (
                    <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-border" />
                  )}
                  <span className="text-sm font-semibold">{item.expression}</span>
                  {item.senseId && (
                    <BookOpen
                      className="h-3 w-3 shrink-0 text-muted-foreground"
                      aria-label={t('wordBankFromDictionary')}
                    />
                  )}
                  <span className="ml-auto truncate pl-2 text-xs text-muted-foreground">
                    {item.meaning}
                  </span>
                </div>
                <p className="mt-0.5 pl-5 text-xs leading-5 text-muted-foreground">
                  {item.definition}
                </p>
                {item.hint && (
                  <p className="pl-5 text-xs italic leading-5 text-foreground/70">{item.hint}</p>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="px-4 py-4 text-sm text-muted-foreground">
          {canGenerate ? t('wordBankEmpty') : t('wordBankNone')}
        </p>
      )}
      {error && (
        <p className="px-4 pb-2 text-xs text-destructive">{t('error', { message: error })}</p>
      )}
      {canGenerate && (
        <div className="border-t border-border/60 px-3 py-2.5">
          <Button
            size="sm"
            variant={wordBank ? 'ghost' : 'default'}
            className={wordBank ? 'text-muted-foreground' : ''}
            onClick={() => void generate()}
            disabled={busy}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {busy ? t('wordBankGenerating') : wordBank ? t('wordBankAgain') : t('wordBankGenerate')}
          </Button>
        </div>
      )}
    </div>
  );
}
