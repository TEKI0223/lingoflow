'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { format } from 'date-fns';
import { ChevronRight, Copy, FilePlus, Plus, Trash2 } from 'lucide-react';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { addVersion, deleteVersion } from '@/lib/api/writing';
import type { WritingTopicSummary } from '@/types/writing';
import { useWriting } from './writing-context';

/** The writing sidebar: every topic, and under the open one (or any unfolded) its versions. */
export function WritingSidebar() {
  const t = useTranslations('writing');
  const { topics, error } = useWriting();
  const pathname = usePathname();
  const activeId = pathname.match(/^\/writing\/([^/]+)/)?.[1] ?? null;

  return (
    <nav className="flex flex-col gap-1 p-3">
      <Link
        href="/writing"
        className={`mb-2 flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium transition-colors ${
          activeId ? 'text-muted-foreground hover:bg-muted hover:text-foreground' : 'bg-muted'
        }`}
      >
        <Plus className="h-4 w-4" />
        {t('newTitle')}
      </Link>
      {error && <p className="px-2 text-xs text-destructive">{t('error', { message: error })}</p>}
      {topics?.length === 0 && (
        <p className="px-2 text-xs text-muted-foreground">{t('listEmpty')}</p>
      )}
      {topics?.map((topic) => (
        <TopicItem key={topic.id} topic={topic} active={topic.id === activeId} />
      ))}
    </nav>
  );
}

function TopicItem({ topic, active }: { topic: WritingTopicSummary; active: boolean }) {
  const t = useTranslations('writing');
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const { refresh, saveRef } = useWriting();
  const [unfolded, setUnfolded] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const open = active || unfolded;
  const last = topic.versions.at(-1);
  const selected = active ? Number(params.get('v')) || last?.number : null;

  async function newVersion(copyLast: boolean) {
    setBusy(true);
    try {
      await saveRef.current?.();
      const version = await addVersion(topic.id, copyLast);
      await refresh();
      setChoosing(false);
      router.push(`/writing/${topic.id}?v=${version.number}`);
    } finally {
      setBusy(false);
    }
  }

  async function removeLast() {
    if (!last || !window.confirm(t('deleteVersionConfirm', { number: last.number }))) return;
    await deleteVersion(last.id);
    await refresh();
    if (active) router.push(`/writing/${topic.id}?v=${last.number - 1}`);
  }

  return (
    <div className={`rounded-lg ${active ? 'bg-muted/60' : ''}`}>
      <div className="flex items-start">
        <button
          type="button"
          onClick={() => setUnfolded((u) => !u)}
          aria-expanded={open}
          aria-label={topic.title}
          disabled={active}
          className="mt-1.5 shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-40"
        >
          <ChevronRight className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
        <Link
          href={`/writing/${topic.id}`}
          className={`min-w-0 flex-1 rounded-md px-1.5 py-1.5 text-sm leading-snug ${
            active ? 'font-semibold' : 'text-foreground/85 hover:text-foreground'
          }`}
        >
          <span className="line-clamp-2">{topic.title}</span>
        </Link>
      </div>
      {open && (
        <ul className="pb-1.5 pl-6 pr-1">
          {topic.versions.map((v) => (
            <li key={v.id} className="group flex items-center">
              <Link
                href={`/writing/${topic.id}?v=${v.number}`}
                className={`flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-[13px] ${
                  v.number === selected
                    ? 'bg-background font-medium shadow-xs'
                    : 'text-muted-foreground hover:bg-background/70 hover:text-foreground'
                }`}
              >
                <span className="tabular-nums">v{v.number}</span>
                <span className="ml-auto text-[11px] text-muted-foreground/80">
                  {format(new Date(v.updatedAt), locale === 'en' ? 'MMM d' : 'M/d')}
                </span>
              </Link>
              {v === last && topic.versions.length > 1 && (
                <button
                  type="button"
                  onClick={() => void removeLast()}
                  aria-label={t('deleteVersion')}
                  title={t('deleteVersion')}
                  className="ml-0.5 rounded p-1 text-muted-foreground/60 opacity-0 hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
          <li className="mt-0.5">
            {choosing ? (
              <div className="flex flex-col gap-0.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void newVersion(false)}
                  className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] hover:bg-background/70"
                >
                  <FilePlus className="h-3.5 w-3.5" />
                  {t('fromBlank')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void newVersion(true)}
                  className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] hover:bg-background/70"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {t('copyLast')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setChoosing(true)}
                className="flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-[13px] text-muted-foreground hover:bg-background/70 hover:text-foreground"
              >
                <Plus className="h-3.5 w-3.5" />
                {t('newVersion')}
              </button>
            )}
          </li>
        </ul>
      )}
    </div>
  );
}
