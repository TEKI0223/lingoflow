'use client';

import { useEffect } from 'react';
import type { useSubtitleLookup } from '@/hooks/use-subtitle-lookup';
import type { UseVideoPlayerReturn } from '@/hooks/use-video-player';

interface WatchShortcutOptions {
  lookup: ReturnType<typeof useSubtitleLookup>;
  player: UseVideoPlayerReturn;
  /** Seconds that ←/→ jump. */
  seekStep: number;
  onToggleLoop: () => void;
  /** ↑/↓ while paused (theater layout only): show earlier/later lines. */
  onShiftRows?: (delta: number) => void;
  /** E: edit the current subtitle line. */
  onEditLine?: () => void;
  /** Off while something covers the video (the daily quiz). */
  disabled?: boolean;
}

/**
 * Watch-mode keys: Esc closes or cancels a lookup, Enter looks up / saves an adjusted selection,
 * L loops the current line, E edits it, Space plays/pauses, ←/→ seek, ↑/↓ page the overlaid lines.
 */
export function useWatchShortcuts({
  lookup,
  player,
  seekStep,
  onToggleLoop,
  onShiftRows,
  onEditLine,
  disabled,
}: WatchShortcutOptions) {
  useEffect(() => {
    if (disabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = document.activeElement as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey;

      if (e.key === 'Escape' && lookup.adjusting) {
        e.preventDefault();
        lookup.cancelAdjust();
        return;
      }
      if (e.key === 'Escape' && lookup.isOpen) {
        e.preventDefault();
        lookup.dismiss();
        return;
      }
      if (
        e.key === 'Enter' &&
        lookup.adjusting &&
        lookup.selection.length > 0 &&
        lookup.status !== 'loading'
      ) {
        e.preventDefault();
        void lookup.saveAdjust();
        return;
      }
      if (
        e.key === 'Enter' &&
        lookup.selection.length > 0 &&
        !lookup.activeLookup &&
        lookup.status !== 'loading'
      ) {
        e.preventDefault();
        void lookup.runLookup();
        return;
      }

      if (e.key.toLowerCase() === 'l' && plain && !e.shiftKey && !e.repeat) {
        e.preventDefault();
        onToggleLoop();
        return;
      }

      if (e.key.toLowerCase() === 'e' && plain && !e.shiftKey && !e.repeat && onEditLine) {
        e.preventDefault();
        onEditLine();
        return;
      }

      if (
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        plain &&
        onShiftRows &&
        player.playerState !== 'playing'
      ) {
        e.preventDefault();
        onShiftRows(e.key === 'ArrowUp' ? -1 : 1);
        return;
      }

      if (e.code === 'Space' && plain && !e.shiftKey) {
        e.preventDefault();
        player.togglePlay();
        return;
      }

      if (plain && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        player.seekBy(e.key === 'ArrowLeft' ? -seekStep : seekStep);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [disabled, lookup, onEditLine, onShiftRows, onToggleLoop, player, seekStep]);
}
