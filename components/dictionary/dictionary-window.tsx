'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { BookOpen, ChevronsRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePocketDictionary } from './dictionary-provider';
import { DictionaryBrowser } from './dictionary-browser';

interface Geometry {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const STORAGE_KEY = 'lingo-dictionary-window';
const MIN_W = 300;
const MIN_H = 260;
const MARGIN = 8;

function defaultGeometry(): Geometry {
  const w = Math.min(440, window.innerWidth - 2 * MARGIN);
  const h = Math.min(600, window.innerHeight - 96);
  return { x: window.innerWidth - w - 24, y: 64, w, h };
}

function clampGeometry(g: Geometry): Geometry {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(Math.max(g.w, MIN_W), vw - 2 * MARGIN);
  const h = Math.min(Math.max(g.h, MIN_H), vh - 2 * MARGIN);
  const x = Math.min(Math.max(g.x, MARGIN), vw - w - MARGIN);
  const y = Math.min(Math.max(g.y, MARGIN), vh - h - MARGIN);
  return { x, y, w, h };
}

function loadGeometry(): Geometry {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Geometry | null;
    if (saved && [saved.x, saved.y, saved.w, saved.h].every(Number.isFinite)) {
      return clampGeometry(saved);
    }
  } catch {
    /* ignore */
  }
  return clampGeometry(defaultGeometry());
}

const EDGE_HANDLES: { edge: Edge; className: string }[] = [
  { edge: 'n', className: 'inset-x-3 -top-1 h-2 cursor-ns-resize' },
  { edge: 's', className: 'inset-x-3 -bottom-1 h-2 cursor-ns-resize' },
  { edge: 'e', className: 'inset-y-3 -right-1 w-2 cursor-ew-resize' },
  { edge: 'w', className: 'inset-y-3 -left-1 w-2 cursor-ew-resize' },
  { edge: 'nw', className: '-left-1 -top-1 h-3 w-3 cursor-nwse-resize' },
  { edge: 'ne', className: '-right-1 -top-1 h-3 w-3 cursor-nesw-resize' },
  { edge: 'sw', className: '-bottom-1 -left-1 h-3 w-3 cursor-nesw-resize' },
  { edge: 'se', className: '-bottom-1 -right-1 h-3 w-3 cursor-nwse-resize' },
];

const subscribeNever = () => () => {};

/** Renders the window on the client only: its size and place come from localStorage. */
export function DictionaryWindow() {
  const isClient = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  return isClient ? <FloatingDictionary /> : null;
}

/**
 * The pocket dictionary's floating window: drag by the title bar, resize from
 * any edge, and dock it into a tab on the right edge of the screen (D toggles).
 */
function FloatingDictionary() {
  const t = useTranslations('dictionary');
  const dict = usePocketDictionary();
  const [geometry, setGeometry] = useState<Geometry>(loadGeometry);
  const [interacting, setInteracting] = useState(false);
  const windowRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const gestureRef = useRef<{
    edge: Edge | 'move';
    startX: number;
    startY: number;
    start: Geometry;
  } | null>(null);

  const isOpen = dict?.isOpen ?? false;

  useEffect(() => {
    const onResize = () => setGeometry((g) => clampGeometry(g));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Focus the search box when the window comes out; let go of focus when it docks.
  useEffect(() => {
    if (isOpen) {
      const id = setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 60);
      return () => clearTimeout(id);
    }
    if (windowRef.current?.contains(document.activeElement)) {
      (document.activeElement as HTMLElement | null)?.blur();
    }
  }, [isOpen]);

  const beginGesture = useCallback(
    (edge: Edge | 'move') => (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      if (edge === 'move' && (e.target as HTMLElement).closest('button, input, select')) return;
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      gestureRef.current = { edge, startX: e.clientX, startY: e.clientY, start: geometry };
      setInteracting(true);
    },
    [geometry],
  );

  const onGestureMove = useCallback((e: React.PointerEvent) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    const dx = e.clientX - gesture.startX;
    const dy = e.clientY - gesture.startY;
    const { x, y, w, h } = gesture.start;
    if (gesture.edge === 'move') {
      setGeometry(clampGeometry({ x: x + dx, y: y + dy, w, h }));
      return;
    }
    const next = { x, y, w, h };
    const edge = gesture.edge;
    if (edge.includes('e')) next.w = Math.max(MIN_W, w + dx);
    if (edge.includes('s')) next.h = Math.max(MIN_H, h + dy);
    if (edge.includes('w')) {
      next.w = Math.max(MIN_W, w - dx);
      next.x = x + w - next.w;
    }
    if (edge.includes('n')) {
      next.h = Math.max(MIN_H, h - dy);
      next.y = y + h - next.h;
    }
    setGeometry(clampGeometry(next));
  }, []);

  const endGesture = useCallback(() => {
    if (!gestureRef.current) return;
    gestureRef.current = null;
    setInteracting(false);
    setGeometry((g) => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(g));
      return g;
    });
  }, []);

  if (!dict) return null;

  const gestureHandlers = {
    onPointerMove: onGestureMove,
    onPointerUp: endGesture,
    onPointerCancel: endGesture,
  };

  return (
    <>
      {/* Docked: a tab peeking from the right edge of the screen. */}
      <button
        type="button"
        onClick={dict.open}
        aria-label={t('open')}
        title={t('open')}
        className={cn(
          'fixed right-0 top-1/2 z-[60] flex -translate-y-1/2 flex-col items-center gap-1.5 rounded-l-lg border border-r-0 border-border bg-popover/85 px-1.5 py-2.5 text-muted-foreground shadow-md backdrop-blur transition-all duration-200 hover:bg-popover hover:pr-2.5 hover:text-foreground',
          isOpen
            ? 'pointer-events-none translate-x-full opacity-0'
            : 'opacity-70 hover:opacity-100',
        )}
      >
        <BookOpen className="h-4 w-4" />
        <span className="text-[11px] font-medium [writing-mode:vertical-rl]">{t('tab')}</span>
        <kbd className="rounded border border-border px-1 font-mono text-[10px] leading-4">D</kbd>
      </button>

      <div
        ref={windowRef}
        role="dialog"
        aria-label={t('title')}
        inert={!isOpen}
        style={{
          left: geometry.x,
          top: geometry.y,
          width: geometry.w,
          height: geometry.h,
          transform: isOpen ? undefined : `translateX(${window.innerWidth - geometry.x + 16}px)`,
        }}
        className={cn(
          'fixed z-[60] flex flex-col rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl',
          !interacting && 'transition-[transform,opacity] duration-200 ease-out',
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        <div
          className="flex h-10 shrink-0 cursor-grab touch-none select-none items-center gap-2 border-b border-border px-3 active:cursor-grabbing"
          onPointerDown={beginGesture('move')}
          {...gestureHandlers}
        >
          <BookOpen className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-semibold">{t('title')}</span>
          {dict.entries.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {t('entriesCount', { count: dict.entries.length })}
            </span>
          )}
          <span className="ml-auto hidden text-[11px] text-muted-foreground sm:inline">
            {t('shortcutHint')}
          </span>
          <button
            type="button"
            onClick={dict.dock}
            aria-label={t('minimize')}
            title={t('minimize')}
            className="-mr-1 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronsRight className="h-4 w-4" />
          </button>
        </div>

        <DictionaryBrowser width={geometry.w} searchRef={searchRef} />

        {EDGE_HANDLES.map(({ edge, className }) => (
          <div
            key={edge}
            aria-hidden
            className={cn('absolute touch-none', className)}
            onPointerDown={beginGesture(edge)}
            {...gestureHandlers}
          />
        ))}
      </div>
    </>
  );
}
