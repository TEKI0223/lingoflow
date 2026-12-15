'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { format } from 'date-fns';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { deleteTopic, fetchTopic } from '@/lib/api/writing';
import type { WritingTopic, WritingVersion } from '@/types/writing';
import { TopicHeader } from './topic-header';
import { VersionEditor } from './version-editor';
import { WordBankPanel } from './word-bank-panel';
import { useWriting } from './writing-context';

/**
 * One topic: the title and overview, and the version picked in the sidebar (?v=number, the newest
 * by default). Only the newest version can be edited; while writing it, the one before can stay
 * open beside it.
 */
export function WritingTopicView({ topicId }: { topicId: string }) {
  const t = useTranslations('writing');
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const { topics, refresh } = useWriting();
  const [topic, setTopic] = useState<WritingTopic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [side, setSide] = useState<'words' | 'previous'>('words');
  const [sideOpen, setSideOpen] = useState(true);

  // Load the topic, and again when the sidebar adds or removes one of its versions.
  const versionKey = topics
    ?.find((s) => s.id === topicId)
    ?.versions.map((v) => v.id)
    .join(',');
  const loadedKey = topic?.versions.map((v) => v.id).join(',');
  const stale = !topic || topic.id !== topicId || (versionKey != null && versionKey !== loadedKey);
  useEffect(() => {
    if (!stale) return;
    fetchTopic(topicId)
      .then((loaded) => {
        setTopic(loaded);
        setError(null);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, [topicId, stale]);

  if (error) return <p className="text-sm text-destructive">{t('error', { message: error })}</p>;
  if (!topic || topic.id !== topicId) {
    return <p className="text-sm text-muted-foreground">{t('loading')}</p>;
  }

  const versions = topic.versions;
  const latest = versions.at(-1)!;
  const selected = versions.find((v) => v.number === Number(params.get('v'))) ?? latest;
  const isLatest = selected.id === latest.id;
  const previous = isLatest && versions.length > 1 ? versions.at(-2)! : null;

  function patchVersion(versionId: string, changes: Partial<WritingVersion>) {
    setTopic(
      (current) =>
        current && {
          ...current,
          versions: current.versions.map((v) => (v.id === versionId ? { ...v, ...changes } : v)),
        },
    );
  }
  const tab = side === 'previous' && previous ? 'previous' : 'words';

  async function removeTopic() {
    if (!topic || !window.confirm(t('deleteTopicConfirm', { title: topic.title }))) return;
    await deleteTopic(topicId);
    await refresh();
    router.push('/writing');
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <TopicHeader
            topicId={topicId}
            title={topic.title}
            brief={topic.brief}
            onChange={(changes) => {
              setTopic((current) => current && { ...current, ...changes });
              if (changes.title) void refresh();
            }}
          />
        </div>
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={removeTopic}>
          {t('deleteTopic')}
        </Button>
      </div>

      <div className="flex items-center gap-2 border-b border-border pb-2 text-sm">
        <span className="font-medium tabular-nums">v{selected.number}</span>
        <span className="text-xs text-muted-foreground">
          {format(new Date(selected.createdAt), locale === 'en' ? 'MMM d, yyyy' : 'yyyy/M/d')}
        </span>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto text-muted-foreground"
          onClick={() => setSideOpen((open) => !open)}
        >
          {sideOpen ? <PanelRightClose /> : <PanelRightOpen />}
          {sideOpen ? t('hideSide') : t('showSide')}
        </Button>
      </div>

      <div className={`grid gap-5 ${sideOpen ? 'xl:grid-cols-[minmax(0,1fr)_360px]' : ''}`}>
        <VersionEditor
          key={selected.id}
          versionId={selected.id}
          body={selected.body}
          readOnly={!isLatest}
          onChange={(body) => patchVersion(selected.id, { body })}
          onSaved={(used) => patchVersion(selected.id, { used })}
        />
        {sideOpen && (
          <aside className="-order-1 flex max-h-[75vh] flex-col rounded-xl border border-border bg-muted/30 xl:sticky xl:top-0 xl:order-none">
            <div className="flex items-center gap-1 border-b border-border/60 px-2 py-1.5">
              {(['words', 'previous'] as const)
                .filter((key) => key === 'words' || previous)
                .map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSide(key)}
                    aria-pressed={tab === key}
                    className={`h-7 rounded-md px-2.5 text-xs font-medium ${
                      tab === key
                        ? 'bg-background shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {key === 'words' ? t('wordBank') : t('previous', { number: previous!.number })}
                  </button>
                ))}
            </div>
            {tab === 'words' ? (
              <WordBankPanel
                versionId={selected.id}
                wordBank={selected.wordBank}
                used={selected.used}
                canGenerate={isLatest}
                onGenerated={(wordBank, used) => patchVersion(selected.id, { wordBank, used })}
              />
            ) : (
              <p className="overflow-y-auto whitespace-pre-wrap px-4 py-3 text-sm leading-7 text-muted-foreground">
                {previous!.body}
              </p>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
