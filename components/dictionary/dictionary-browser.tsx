'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { BookOpen, Loader2, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  entryToShowOnOpen,
  groupEntries,
  searchEntries,
  type DictionaryEntry,
  type DictionaryGroupMode,
} from '@/lib/dictionary/entries';
import { usePocketDictionary } from './dictionary-provider';
import { DictionaryEntryDetail } from './dictionary-entry-detail';

const GROUP_STORAGE_KEY = 'lingo-dictionary-group';
const GROUP_MODES: DictionaryGroupMode[] = ['recent', 'alpha', 'video'];
/** Window width from which the list and the entry show side by side. */
const SPLIT_WIDTH = 600;

interface DictionaryBrowserProps {
  width: number;
  searchRef: RefObject<HTMLInputElement | null>;
}

export function DictionaryBrowser({ width, searchRef }: DictionaryBrowserProps) {
  const t = useTranslations('dictionary');
  const tKinds = useTranslations('lookup.kinds');
  const dict = usePocketDictionary()!;
  const [query, setQuery] = useState('');
  // Rendered on the client only (the window waits for its saved geometry).
  const [groupMode, setGroupMode] = useState<DictionaryGroupMode>(() => {
    const saved = localStorage.getItem(GROUP_STORAGE_KEY) as DictionaryGroupMode | null;
    return saved && GROUP_MODES.includes(saved) ? saved : 'recent';
  });

  const changeGroupMode = (mode: DictionaryGroupMode) => {
    setGroupMode(mode);
    localStorage.setItem(GROUP_STORAGE_KEY, mode);
  };

  const results = useMemo(() => searchEntries(dict.entries, query), [dict.entries, query]);
  const groups = useMemo(
    () => (query.trim() ? null : groupEntries(results, groupMode)),
    [groupMode, query, results],
  );
  const selected = useMemo(
    () => dict.entries.find((e) => e.key === dict.selectedKey) ?? null,
    [dict.entries, dict.selectedKey],
  );

  // Bring the selected entry into view (e.g. when opened from the lookup hint).
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!dict.selectedKey) return;
    listRef.current
      ?.querySelector(`[data-entry-key="${CSS.escape(dict.selectedKey)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [dict.selectedKey, groupMode]);

  // Opening the window after new lookups were made: show them first (the newest one open, not
  // the entry read last time). With nothing new, the list stays where it was left.
  useEffect(() => {
    if (dict.openCount === 0 || dict.freshKeys.size === 0) return;
    const next = entryToShowOnOpen(dict.entries, dict.freshKeys, dict.selectedKey);
    if (next !== dict.selectedKey) dict.selectEntry(next);
    const list = listRef.current;
    if (!list) return;
    if (groupMode === 'recent' && !query.trim()) {
      list.scrollTop = 0;
    } else {
      list.querySelector('[data-fresh]')?.scrollIntoView({ block: 'center' });
    }
    // Only when the window opens, not as the list changes underneath.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dict.openCount]);

  const split = width >= SPLIT_WIDTH;
  const showList = split || !selected;
  const showDetail = split || !!selected;

  const groupLabel = (mode: DictionaryGroupMode, label: string) => {
    if (mode === 'recent') return t(`recent.${label}`);
    if (mode === 'video') return label || t('untitledVideo');
    return label;
  };

  const renderRow = (entry: DictionaryEntry, groupId: string) => {
    const latest = entry.occurrences[0];
    const isSelected = entry.key === dict.selectedKey;
    const isFresh = dict.freshKeys.has(entry.key);
    return (
      <li
        key={`${groupId}-${entry.key}`}
        data-entry-key={entry.key}
        data-fresh={isFresh || undefined}
      >
        <button
          type="button"
          onClick={() => dict.selectEntry(entry.key)}
          className={cn(
            'block w-full border-b border-border/60 px-3 py-2 text-left transition-colors hover:bg-muted/70',
            isFresh && 'bg-amber-500/10',
            isSelected && 'bg-muted',
          )}
        >
          <div className="flex items-baseline gap-1.5">
            {isFresh && (
              <span className="shrink-0 self-center rounded bg-amber-500/20 px-1 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                {t('freshBadge')}
              </span>
            )}
            <span className="truncate font-medium">{entry.canonicalForm}</span>
            {entry.seenAs.length > 0 && (
              <span className="truncate text-xs text-muted-foreground">
                {entry.seenAs.slice(0, 2).join(', ')}
              </span>
            )}
            {entry.kind !== 'word' && (
              <span className="shrink-0 rounded bg-indigo-500/10 px-1 text-[10px] text-indigo-600 dark:text-indigo-300">
                {tKinds(entry.kind)}
              </span>
            )}
            {entry.occurrences.length > 1 && (
              <span className="ml-auto shrink-0 text-[11px] tabular-nums text-muted-foreground">
                ×{entry.occurrences.length}
              </span>
            )}
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {latest.explanation || latest.sense?.definition}
          </p>
        </button>
      </li>
    );
  };

  const renderList = () => {
    if (dict.loadState === 'loading' && dict.entries.length === 0) {
      return (
        <div className="flex flex-1 items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      );
    }
    if (dict.loadState === 'error' && dict.entries.length === 0) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-4 text-sm text-muted-foreground">
          <p>{t('loadFailed')}</p>
          <button
            type="button"
            onClick={dict.reload}
            className="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-muted"
          >
            {t('retry')}
          </button>
        </div>
      );
    }
    if (dict.entries.length === 0) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          <BookOpen className="h-6 w-6 text-muted-foreground/60" />
          <p className="text-sm font-medium">{t('emptyTitle')}</p>
          <p className="text-xs text-muted-foreground">{t('emptyBody')}</p>
        </div>
      );
    }
    if (results.length === 0) {
      return (
        <p className="p-4 text-center text-sm text-muted-foreground">
          {t('noResults', { query: query.trim() })}
        </p>
      );
    }
    return (
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
        {groups ? (
          groups.map((group) => (
            <section key={group.id}>
              <h3 className="sticky top-0 z-[1] truncate bg-popover/95 px-3 pb-1 pt-2 text-[11px] font-medium text-muted-foreground backdrop-blur">
                {groupLabel(groupMode, group.label)}
                <span className="ml-1.5 tabular-nums opacity-70">{group.entries.length}</span>
              </h3>
              <ul>{group.entries.map((entry) => renderRow(entry, group.id))}</ul>
            </section>
          ))
        ) : (
          <ul>{results.map((entry) => renderRow(entry, 'search'))}</ul>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {showList && (
        <div className="shrink-0 space-y-2 border-b border-border p-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && results[0]) dict.selectEntry(results[0].key);
                if (e.key === 'Escape' && query) {
                  e.stopPropagation();
                  setQuery('');
                }
              }}
              placeholder={t('searchPlaceholder')}
              className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-7 text-sm outline-none placeholder:text-muted-foreground focus:border-indigo-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t('clearSearch')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {!query.trim() && dict.entries.length > 0 && (
            <div className="flex gap-1 text-xs">
              {GROUP_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => changeGroupMode(mode)}
                  className={cn(
                    'rounded-md px-2 py-0.5 transition-colors',
                    groupMode === mode
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {t(`groups.${mode}`)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className={cn('flex min-h-0 flex-1', split ? 'flex-row' : 'flex-col')}>
        {showList && (
          <div
            className={cn(
              'flex min-h-0 flex-col',
              split ? 'w-[15rem] shrink-0 border-r border-border' : 'flex-1',
            )}
          >
            {renderList()}
          </div>
        )}
        {showDetail && (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {selected ? (
              <DictionaryEntryDetail
                entry={selected}
                entries={dict.entries}
                showBack={!split}
                onBack={() => dict.selectEntry(null)}
                onSelect={dict.selectEntry}
                onJump={dict.jumpTo}
              />
            ) : (
              dict.entries.length > 0 && (
                <p className="m-auto p-6 text-center text-xs text-muted-foreground">
                  {t('selectHint')}
                </p>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
}
