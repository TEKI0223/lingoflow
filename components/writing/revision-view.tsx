'use client';

import { Fragment, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { saveRevision, WritingRequestError } from '@/lib/api/writing';
import { segmentText } from '@/lib/writing/revision';
import type { Revision, RevisionStatus } from '@/types/writing';
import { KIND_STYLES, RevisionCard } from './revision-card';

interface Props {
  versionId: string;
  revision: Revision;
  onSaved: (result: { body: string; revision: Revision; used: number[] }) => void;
  onClose: () => void;
}

/**
 * Reviewing the AI's revision: the changes marked on the text (old words struck through, new
 * words beside them) and explained one by one on the right, each accepted or not; the senses the
 * learner used rightly are underlined. Saving makes the accepted changes and records the uses.
 */
export function RevisionView({ versionId, revision, onSaved, onClose }: Props) {
  const t = useTranslations('writing');
  const [statuses, setStatuses] = useState<Record<string, RevisionStatus>>(() =>
    Object.fromEntries(revision.changes.map((c) => [c.id, c.status])),
  );
  const [selected, setSelected] = useState<string | null>(revision.changes[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changes = revision.changes;
  const accepted = changes.filter((c) => statuses[c.id] === 'accepted').length;
  const segments = segmentText(revision.body, changes, revision.used);
  const decide = (id: string, status: RevisionStatus) =>
    setStatuses((current) => ({ ...current, [id]: status }));

  function select(id: string, scrollTo: 'card' | 'mark') {
    setSelected(id);
    document
      .getElementById(scrollTo === 'card' ? `card-${id}` : `mark-${id}`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveRevision(versionId, statuses));
    } catch (err) {
      setError(
        err instanceof WritingRequestError && err.message === 'text_changed'
          ? t('revisionTextChanged')
          : t('error', { message: err instanceof Error ? err.message : String(err) }),
      );
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="flex flex-col gap-3">
        <div className="whitespace-pre-wrap rounded-xl border border-border bg-card px-6 py-5 text-[17px] leading-9">
          {segments.map((segment, i) => {
            if (segment.changeId) {
              const change = changes.find((c) => c.id === segment.changeId)!;
              const status = statuses[change.id];
              const style = KIND_STYLES[change.kind];
              return (
                <span
                  key={i}
                  id={`mark-${change.id}`}
                  onClick={() => select(change.id, 'card')}
                  className={`cursor-pointer rounded ${selected === change.id ? 'ring-2 ring-foreground/30' : ''}`}
                >
                  {status === 'rejected' ? (
                    <span className="underline decoration-muted-foreground/50 decoration-dashed underline-offset-4">
                      {segment.text}
                    </span>
                  ) : (
                    <>
                      <span className={`line-through ${style.strike} text-muted-foreground`}>
                        {segment.text}
                      </span>{' '}
                      <span
                        className={`rounded px-0.5 ${style.mark} ${status === 'accepted' ? 'font-medium' : ''}`}
                      >
                        {change.replacement}
                      </span>
                    </>
                  )}
                </span>
              );
            }
            if (segment.senseId) {
              return (
                <span
                  key={i}
                  title={t('usedSense')}
                  className="underline decoration-emerald-500 decoration-2 underline-offset-4"
                >
                  {segment.text}
                </span>
              );
            }
            return <Fragment key={i}>{segment.text}</Fragment>;
          })}
        </div>
        <div className="flex flex-wrap gap-3 px-1 text-xs text-muted-foreground">
          {(['fix', 'chinese', 'recall'] as const).map((kind) => (
            <span key={kind} className="flex items-center gap-1">
              <span className={`h-2.5 w-2.5 rounded-sm ${KIND_STYLES[kind].mark}`} />
              {t(`revisionKind.${kind}`)}
            </span>
          ))}
          <span className="flex items-center gap-1">
            <span className="h-0.5 w-3 bg-emerald-500" />
            {t('usedSense')}
          </span>
        </div>
      </div>

      <aside className="flex max-h-[80vh] flex-col rounded-xl border border-border bg-muted/30 xl:sticky xl:top-0">
        <div className="flex items-center gap-2 border-b border-border/60 px-4 py-2.5">
          <h2 className="text-sm font-semibold">{t('revisionTitle', { count: changes.length })}</h2>
          {changes.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setStatuses(Object.fromEntries(changes.map((c) => [c.id, 'accepted'])))
              }
              className="ml-auto text-xs text-muted-foreground hover:text-foreground"
            >
              {t('acceptAll')}
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto">
          {revision.used.length > 0 && (
            <section className="border-b border-border/60 px-4 py-3">
              <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">
                {t('usedTitle', { count: revision.used.length })}
              </h3>
              <ul className="flex flex-col gap-1">
                {revision.used.map((u) => (
                  <li key={u.senseId} className="text-xs leading-5">
                    <Check className="mr-1 inline h-3 w-3 text-emerald-600" />
                    <span className="font-semibold">{u.expression}</span>
                    {u.hinted && (
                      <span className="ml-1.5 rounded bg-muted px-1 text-[10px] text-muted-foreground">
                        {t('usedHinted')}
                      </span>
                    )}
                    <span className="text-muted-foreground"> · {u.definition}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {changes.length === 0 ? (
            <p className="px-4 py-4 text-sm text-muted-foreground">{t('revisionNone')}</p>
          ) : (
            <ul className="flex flex-col gap-1 p-2">
              {changes.map((change) => (
                <RevisionCard
                  key={change.id}
                  change={change}
                  status={statuses[change.id]}
                  body={revision.body}
                  selected={selected === change.id}
                  onSelect={() => select(change.id, 'mark')}
                  onDecide={(status) => decide(change.id, status)}
                />
              ))}
            </ul>
          )}
        </div>
        {error && <p className="px-4 pt-2 text-xs text-destructive">{error}</p>}
        <div className="flex items-center gap-2 border-t border-border/60 px-3 py-2.5">
          <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={onClose}>
            {t('revisionBack')}
          </Button>
          <Button size="sm" className="ml-auto" onClick={() => void save()} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            {t('revisionSave', { count: accepted })}
          </Button>
        </div>
      </aside>
    </div>
  );
}
