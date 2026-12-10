'use client';

import { memo, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { diffLineWords, type LineWordChange } from '@/lib/utils/line-edit';
import { positionKey, splitSegmentTokens, type TokenPosition } from '@/lib/utils/subtitle-tokens';
import type { WordPointerModifiers } from '@/hooks/use-subtitle-lookup';
import type { WordLookup } from '@/types/lookup';

interface SubtitleWordLineProps {
  text: string;
  /** The line's text before it was edited by hand: changed words are marked. */
  originalText?: string;
  /** `overlay`: white text on the video (theater). `list`: a row of the transcript list. */
  variant?: 'overlay' | 'list';
  segmentIndex: number;
  isActive: boolean;
  /** Outlined: the line ↑/↓ moved to while paused (theater). */
  marked?: boolean;
  selectionKeys: Set<string>;
  activeKeys: Set<string>;
  lookupByPosition: Map<string, WordLookup>;
  onWordPointerDown: (pos: TokenPosition, mods: WordPointerModifiers) => void;
  onWordPointerEnter: (pos: TokenPosition) => void;
}

const LINE_STYLES = {
  overlay: {
    line: 'rounded bg-black/55 px-2.5 py-1 shadow-[0_2px_10px_rgba(0,0,0,0.65)] [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]',
    active: 'text-base font-semibold text-white sm:text-lg',
    inactive: 'text-sm text-white/70 sm:text-base',
    hover: 'hover:bg-white/15',
    underline: 'decoration-indigo-300',
    changed: 'text-amber-200',
  },
  list: {
    line: 'text-[15px]',
    active: 'text-foreground',
    inactive: 'text-foreground/75',
    hover: 'hover:bg-primary/10',
    underline: 'decoration-indigo-400',
    changed: 'text-amber-700 dark:text-amber-300',
  },
} as const;

/** One subtitle line rendered as selectable words, with saved lookups underlined. */
export const SubtitleWordLine = memo(function SubtitleWordLine({
  text,
  originalText,
  variant = 'overlay',
  segmentIndex,
  isActive,
  marked = false,
  selectionKeys,
  activeKeys,
  lookupByPosition,
  onWordPointerDown,
  onWordPointerEnter,
}: SubtitleWordLineProps) {
  const t = useTranslations('transcript');
  let wordIndex = 0;
  const style = LINE_STYLES[variant];
  // Word index → the hand edit it is part of.
  const changeByWord = useMemo(() => {
    const map = new Map<number, LineWordChange>();
    if (!originalText) return map;
    for (const change of diffLineWords(originalText, text)) {
      for (let w = change.from; w <= change.to; w++) map.set(w, change);
    }
    return map;
  }, [originalText, text]);

  return (
    <p
      className={cn(
        'select-none leading-relaxed',
        style.line,
        isActive ? style.active : style.inactive,
        marked && 'ring-2 ring-indigo-300/80',
      )}
    >
      {splitSegmentTokens(text).map((token, i) => {
        if (!token || /^\s+$/.test(token)) return <span key={i}>{token}</span>;

        const pos = { s: segmentIndex, w: wordIndex++ };
        const key = positionKey(pos.s, pos.w);
        const saved = lookupByPosition.get(key);
        const isSelected = selectionKeys.has(key);
        const isActiveLookup = activeKeys.has(key);
        const change = changeByWord.get(pos.w);

        return (
          <span
            key={i}
            data-word-pos={key}
            data-changed={change ? '' : undefined}
            title={
              change
                ? change.original
                  ? t('originalText', { text: change.original })
                  : t('addedWords')
                : undefined
            }
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              e.stopPropagation();
              onWordPointerDown(pos, {
                shiftKey: e.shiftKey,
                metaKey: e.metaKey,
                ctrlKey: e.ctrlKey,
              });
            }}
            onPointerEnter={() => onWordPointerEnter(pos)}
            className={cn(
              'cursor-pointer rounded-sm px-[1px] transition-colors',
              isSelected
                ? 'bg-indigo-500/80 text-white'
                : isActiveLookup
                  ? 'bg-indigo-400/35'
                  : style.hover,
              change && !isSelected && style.changed,
              saved && 'underline decoration-2 underline-offset-[5px]',
              saved && style.underline,
              saved && saved.tokens.length > 1 && 'decoration-dashed',
            )}
          >
            {token}
          </span>
        );
      })}
    </p>
  );
});
