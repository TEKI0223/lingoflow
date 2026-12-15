'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeft, Copy, FilePlus, PanelRightClose, PanelRightOpen, Plus } from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import {
  addVersion,
  deleteTopic,
  deleteVersion,
  fetchTopic,
  saveVersionBody,
} from '@/lib/api/writing';
import type { WritingTopic } from '@/types/writing';
import { TopicHeader } from './topic-header';
import { VersionEditor } from './version-editor';

/**
 * One topic: the title and overview, a tab per version, and the selected version's text. Only the
 * newest version can be edited; while writing it, the one before can stay open beside it.
 */
export function WritingTopicView({ topicId }: { topicId: string }) {
  const t = useTranslations('writing');
  const router = useRouter();
  const [topic, setTopic] = useState<WritingTopic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [showPrevious, setShowPrevious] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchTopic(topicId)
      .then((loaded) => {
        setTopic(loaded);
        setSelectedId(loaded.versions.at(-1)?.id ?? null);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, [topicId]);

  if (error) return <p className="text-sm text-destructive">{t('error', { message: error })}</p>;
  if (!topic) return <p className="text-sm text-muted-foreground">{t('loading')}</p>;

  const versions = topic.versions;
  const latest = versions.at(-1)!;
  const selected = versions.find((v) => v.id === selectedId) ?? latest;
  const isLatest = selected.id === latest.id;
  const previous = isLatest && versions.length > 1 ? versions.at(-2)! : null;

  function setBody(versionId: string, body: string) {
    setTopic(
      (current) =>
        current && {
          ...current,
          versions: current.versions.map((v) => (v.id === versionId ? { ...v, body } : v)),
        },
    );
  }

  async function newVersion(copyLast: boolean) {
    setBusy(true);
    try {
      await saveVersionBody(latest.id, latest.body);
      const version = await addVersion(topicId, copyLast);
      setTopic((current) => current && { ...current, versions: [...current.versions, version] });
      setSelectedId(version.id);
      setChoosing(false);
      setShowPrevious(!copyLast);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function removeLatest() {
    if (!window.confirm(t('deleteVersionConfirm', { number: latest.number }))) return;
    await deleteVersion(latest.id);
    setTopic((current) => current && { ...current, versions: current.versions.slice(0, -1) });
    setSelectedId(versions.at(-2)?.id ?? null);
  }

  async function removeTopic() {
    if (!topic || !window.confirm(t('deleteTopicConfirm', { title: topic.title }))) return;
    await deleteTopic(topicId);
    router.push('/writing');
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <Link
            href="/writing"
            className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('allTopics')}
          </Link>
          <TopicHeader
            topicId={topicId}
            title={topic.title}
            brief={topic.brief}
            onChange={(changes) => setTopic((current) => current && { ...current, ...changes })}
          />
        </div>
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={removeTopic}>
          {t('deleteTopic')}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-border pb-2">
        {versions.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => setSelectedId(v.id)}
            aria-pressed={v.id === selected.id}
            className={`h-7 rounded-md px-2.5 text-sm tabular-nums transition-colors ${
              v.id === selected.id
                ? 'bg-foreground text-background'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            v{v.number}
          </button>
        ))}
        {choosing ? (
          <span className="ml-1 flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void newVersion(false)}
              disabled={busy}
            >
              <FilePlus />
              {t('fromBlank')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void newVersion(true)}
              disabled={busy}
            >
              <Copy />
              {t('copyLast')}
            </Button>
          </span>
        ) : (
          <Button size="sm" variant="ghost" className="ml-1" onClick={() => setChoosing(true)}>
            <Plus />
            {t('newVersion')}
          </Button>
        )}
        <span className="ml-auto flex items-center gap-1">
          {isLatest && versions.length > 1 && (
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={removeLatest}
            >
              {t('deleteVersion')}
            </Button>
          )}
          {previous && (
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => setShowPrevious((open) => !open)}
            >
              {showPrevious ? <PanelRightClose /> : <PanelRightOpen />}
              {showPrevious ? t('hidePrevious') : t('showPrevious')}
            </Button>
          )}
        </span>
      </div>

      <div
        className={`grid gap-5 ${previous && showPrevious ? 'md:grid-cols-[minmax(0,1fr)_280px] lg:grid-cols-[minmax(0,1fr)_360px]' : ''}`}
      >
        <VersionEditor
          key={selected.id}
          versionId={selected.id}
          body={selected.body}
          readOnly={!isLatest}
          onChange={(body) => setBody(selected.id, body)}
        />
        {previous && showPrevious && (
          <aside className="flex max-h-[75vh] flex-col rounded-xl border border-border bg-muted/30">
            <h2 className="border-b border-border/60 px-4 py-2.5 text-xs font-medium text-muted-foreground">
              {t('previous', { number: previous.number })}
            </h2>
            <p className="overflow-y-auto whitespace-pre-wrap px-4 py-3 text-sm leading-7 text-muted-foreground">
              {previous.body}
            </p>
          </aside>
        )}
      </div>
    </div>
  );
}
