'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { regenerateTopicTitle, updateTopic, WritingRequestError } from '@/lib/api/writing';

interface Props {
  topicId: string;
  title: string;
  brief: string;
  onChange: (changes: { title?: string; brief?: string }) => void;
}

/** The topic's English title (edited in place, unique) and its overview, folded away. */
export function TopicHeader({ topicId, title, brief, onChange }: Props) {
  const t = useTranslations('writing');
  const [titleDraft, setTitleDraft] = useState(title);
  const [briefDraft, setBriefDraft] = useState(brief);
  const [briefOpen, setBriefOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Follow a title or overview changed from outside (a new title from the AI).
  const [shown, setShown] = useState({ title, brief });
  if (shown.title !== title || shown.brief !== brief) {
    setShown({ title, brief });
    setTitleDraft(title);
    setBriefDraft(brief);
  }

  function explain(err: unknown): string {
    if (err instanceof WritingRequestError && err.message === 'duplicate_title') {
      return t('titleTaken');
    }
    return t('error', { message: err instanceof Error ? err.message : String(err) });
  }

  async function saveTitle() {
    const next = titleDraft.trim();
    if (next === title) return;
    if (!next) {
      setTitleDraft(title);
      setError(t('titleEmpty'));
      return;
    }
    try {
      const saved = await updateTopic(topicId, { title: next });
      setError(null);
      onChange({ title: saved.title });
    } catch (err) {
      setTitleDraft(title);
      setError(explain(err));
    }
  }

  async function saveBrief() {
    if (briefDraft.trim() === brief) return;
    try {
      const saved = await updateTopic(topicId, { brief: briefDraft });
      setError(null);
      onChange({ brief: saved.brief });
    } catch (err) {
      setError(explain(err));
    }
  }

  async function regenerate() {
    setBusy(true);
    try {
      await saveBrief();
      onChange({ title: await regenerateTopicTitle(topicId) });
      setError(null);
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <input
        value={titleDraft}
        onChange={(e) => setTitleDraft(e.target.value)}
        onBlur={() => void saveTitle()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            setTitleDraft(title);
            e.currentTarget.blur();
          }
        }}
        aria-label={t('title')}
        className="-mx-1.5 rounded-md bg-transparent px-1.5 py-0.5 text-2xl font-semibold tracking-tight outline-none hover:bg-muted/60 focus-visible:bg-muted/60"
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <button
        type="button"
        onClick={() => setBriefOpen((open) => !open)}
        aria-expanded={briefOpen}
        className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform ${briefOpen ? '' : '-rotate-90'}`}
        />
        {t('brief')}
        {!briefOpen && (
          <span className="ml-1 max-w-md truncate text-muted-foreground/70">{brief}</span>
        )}
      </button>
      {briefOpen && (
        <div className="flex flex-col gap-2">
          <textarea
            value={briefDraft}
            onChange={(e) => setBriefDraft(e.target.value)}
            onBlur={() => void saveBrief()}
            rows={3}
            className="field-sizing-content min-h-20 w-full max-w-3xl rounded-lg border border-input bg-background px-3 py-2 text-sm leading-6 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => void regenerate()}
            disabled={busy || !briefDraft.trim()}
          >
            {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            {busy ? t('creating') : t('regenerateTitle')}
          </Button>
        </div>
      )}
    </div>
  );
}
