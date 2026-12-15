'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { format } from 'date-fns';
import { Loader2, PanelRightClose, PanelRightOpen, Wand2 } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { deleteTopic, fetchTopic, generateRevision } from '@/lib/api/writing';
import type { WritingTopic, WritingVersion } from '@/types/writing';
import { TopicHeader } from './topic-header';
import { RevisionView } from './revision-view';
import { VersionEditor } from './version-editor';
import { WordBankPanel } from './word-bank-panel';
import { useWriting } from './writing-context';

/**
 * One topic: the title and overview, and the version picked in the sidebar (?v=number, the newest
 * by default). Only the newest version can be edited; while writing it, the one before can stay
 * open beside it, and the AI can revise it (reviewed in its own view, `RevisionView`).
 */
export function WritingTopicView({ topicId }: { topicId: string }) {
  const t = useTranslations('writing');
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const { topics, refresh, saveRef } = useWriting();
  const [topic, setTopic] = useState<WritingTopic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [side, setSide] = useState<'words' | 'previous'>('words');
  const [sideOpen, setSideOpen] = useState(true);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [revising, setRevising] = useState(false);
  const [reviseError, setReviseError] = useState<string | null>(null);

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
  const revision = selected.revision;
  const unsavedRevision = revision && !revision.savedAt && revision.body === selected.body;

  async function revise() {
    setRevising(true);
    setReviseError(null);
    try {
      await saveRef.current?.();
      const result = await generateRevision(selected.id);
      patchVersion(selected.id, { revision: result });
      setReviewing(selected.id);
    } catch (err) {
      setReviseError(err instanceof Error ? err.message : String(err));
    } finally {
      setRevising(false);
    }
  }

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
        {revision?.savedAt && reviewing !== selected.id && (
          <span className="truncate text-xs text-muted-foreground">
            ·{' '}
            {t('revisionSummary', {
              accepted: revision.changes.filter((c) => c.status === 'accepted').length,
              total: revision.changes.length,
              used: revision.used.length,
            })}
          </span>
        )}
        {reviewing !== selected.id && (
          <span className="ml-auto flex items-center gap-1">
            {isLatest && (
              <Button
                size="sm"
                variant={unsavedRevision ? 'default' : 'outline'}
                onClick={() => (unsavedRevision ? setReviewing(selected.id) : void revise())}
                disabled={revising || !selected.body.trim()}
              >
                {revising ? <Loader2 className="animate-spin" /> : <Wand2 />}
                {revising
                  ? t('revising')
                  : unsavedRevision
                    ? t('reviseContinue')
                    : revision?.savedAt
                      ? t('reviseAgain')
                      : t('revise')}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => setSideOpen((open) => !open)}
            >
              {sideOpen ? <PanelRightClose /> : <PanelRightOpen />}
              {sideOpen ? t('hideSide') : t('showSide')}
            </Button>
          </span>
        )}
      </div>
      {reviseError && (
        <p className="-mt-3 text-sm text-destructive">{t('error', { message: reviseError })}</p>
      )}

      {reviewing === selected.id && revision ? (
        <RevisionView
          versionId={selected.id}
          revision={revision}
          onSaved={(result) => {
            patchVersion(selected.id, {
              body: result.body,
              revision: result.revision,
              used: result.used,
            });
            setReviewing(null);
          }}
          onClose={() => setReviewing(null)}
        />
      ) : (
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
                      {key === 'words'
                        ? t('wordBank')
                        : t('previous', { number: previous!.number })}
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
      )}
    </div>
  );
}
