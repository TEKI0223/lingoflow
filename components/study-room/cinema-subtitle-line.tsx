'use client';

import { memo } from 'react';
import { cn } from '@/lib/utils';
import { positionKey, splitSegmentTokens, type TokenPosition } from '@/lib/utils/subtitle-tokens';
import type { WordPointerModifiers } from '@/hooks/use-cinema-lookup';
import type { WordLookup } from '@/types/lookup';

interface CinemaSubtitleLineProps {
  text: string;
  segmentIndex: number;
  isActive: boolean;
  selectionKeys: Set<string>;
  activeKeys: Set<string>;
  lookupByPosition: Map<string, WordLookup>;
  onWordPointerDown: (pos: TokenPosition, mods: WordPointerModifiers) => void;
  onWordPointerEnter: (pos: TokenPosition) => void;
}

/** One subtitle line rendered as selectable words, with saved lookups underlined. */
export const CinemaSubtitleLine = memo(function CinemaSubtitleLine({
  text,
  segmentIndex,
  isActive,
  selectionKeys,
  activeKeys,
  lookupByPosition,
  onWordPointerDown,
  onWordPointerEnter,
}: CinemaSubtitleLineProps) {
  let wordIndex = 0;

  return (
    <p
      className={cn(
        'select-none rounded bg-black/55 px-2.5 py-1 leading-relaxed shadow-[0_2px_10px_rgba(0,0,0,0.65)] [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]',
        isActive
          ? 'text-base font-semibold text-white sm:text-lg'
          : 'text-sm text-white/70 sm:text-base',
      )}
    >
      {splitSegmentTokens(text).map((token, i) => {
        if (!token || /^\s+$/.test(token)) return <span key={i}>{token}</span>;

        const pos = { s: segmentIndex, w: wordIndex++ };
        const key = positionKey(pos.s, pos.w);
        const saved = lookupByPosition.get(key);
        const isSelected = selectionKeys.has(key);
        const isActiveLookup = activeKeys.has(key);

        return (
          <span
            key={i}
            data-word-pos={key}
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
                  : 'hover:bg-white/15',
              saved && 'underline decoration-indigo-300 decoration-2 underline-offset-[5px]',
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
