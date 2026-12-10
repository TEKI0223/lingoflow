'use client';

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Play } from 'lucide-react';
import { formatTime } from '@/lib/utils/format';
import type { TranscriptSegment } from '@/types/transcript';

// ── Types ────────────────────────────────────────────────────────────────────

export type HintLevel = 'none' | 'width' | 'reveal';

type FillToken =
  | { type: 'space'; value: string }
  | { type: 'word'; word: string; suffix: string; wordIdx: number };

export interface FillSegmentRowProps {
  segment: TranscriptSegment;
  isActive: boolean;
  onSeek: (time: number) => void;
  hintLevel: HintLevel;
  /** wordIdx → typed value */
  answers: Map<number, string>;
  onAnswerChange: (wordIdx: number, value: string) => void;
  isChecked: boolean;
  onCheck: () => void;
  onRetry: () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const PUNCT_SUFFIX = /[.,!?;:'"()[\]{}<>]+$/;

function tokenizeForFill(text: string): FillToken[] {
  let wordIdx = 0;
  return text.split(/(\s+)/).map((token): FillToken => {
    if (/^\s+$/.test(token)) return { type: 'space', value: token };
    const suffixMatch = token.match(PUNCT_SUFFIX);
    const suffix = suffixMatch?.[0] ?? '';
    const word = suffix ? token.slice(0, -suffix.length) : token;
    return { type: 'word', word, suffix, wordIdx: wordIdx++ };
  });
}

/** Strip punctuation, lowercase, trim — for loose answer comparison. */
function normalise(s: string): string {
  return s
    .replace(/[.,!?;:'"()[\]{}<>]+/g, '')
    .toLowerCase()
    .trim();
}

function checkAnswer(input: string, original: string): boolean {
  return normalise(input) === normalise(original);
}

// ── Component ──────────────────────────────────────────────────────────────────

export function FillSegmentRow({
  segment,
  isActive,
  onSeek,
  hintLevel,
  answers,
  onAnswerChange,
  isChecked,
  onCheck,
  onRetry,
}: FillSegmentRowProps) {
  const t = useTranslations('studyRoom');
  const rowRef = useRef<HTMLDivElement>(null);
  const tokens = tokenizeForFill(segment.text);

  // Determine if any input has been filled (to activate the Check button)
  const hasAnyInput = Array.from(answers.values()).some((v) => v.trim() !== '');

  // Collect word tokens for tab navigation refs
  const inputRefs = useRef<Map<number, HTMLInputElement>>(new Map());

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, wordIdx: number) => {
    if (e.key === 'Tab') {
      // Find next word input in this segment
      const wordCount = tokens.filter((t) => t.type === 'word').length;
      const dir = e.shiftKey ? -1 : 1;
      const next = wordIdx + dir;
      if (next >= 0 && next < wordCount) {
        e.preventDefault();
        inputRefs.current.get(next)?.focus();
      }
    } else if (e.key === 'Enter' && hasAnyInput && !isChecked) {
      e.preventDefault();
      onCheck();
    }
  };

  return (
    <div
      ref={rowRef}
      className={`
        group flex gap-4 rounded-lg px-4 py-3 transition-all duration-200
        ${isActive ? 'bg-primary/10 ring-1 ring-inset ring-primary/20' : 'hover:bg-muted/50'}
      `}
    >
      {/* Timestamp & play button */}
      <div className="mt-1 flex flex-col items-center gap-1 w-10 shrink-0">
        <span
          className={`
            font-mono text-[10px] tabular-nums transition-colors
            ${isActive ? 'text-primary font-bold' : 'text-muted-foreground/50 group-hover:text-muted-foreground'}
          `}
        >
          {formatTime(segment.start_time)}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSeek(segment.start_time);
          }}
          aria-label={`Seek to ${formatTime(segment.start_time)}`}
          className={`transition-all duration-200 rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary ${
            isActive
              ? 'opacity-100 scale-100'
              : 'opacity-0 scale-75 group-hover:opacity-100 group-hover:scale-100'
          }`}
        >
          <Play
            className={`h-3 w-3 ${isActive ? 'fill-primary text-primary' : 'text-muted-foreground'}`}
          />
        </button>
      </div>

      {/* Fill area */}
      <div className="flex-1 min-w-0">
        <p className="text-sm leading-relaxed flex flex-wrap items-baseline gap-y-1">
          {tokens.map((token, i) => {
            if (token.type === 'space') {
              return <span key={i}>&nbsp;</span>;
            }

            const { word, suffix, wordIdx } = token;

            if (!isChecked) {
              // ── Input mode ────────────────────────────────────────────────
              const inputWidth = hintLevel === 'none' ? '4ch' : `${Math.max(3, word.length)}ch`;
              const placeholder = hintLevel === 'reveal' ? word : '';

              return (
                <span key={i} className="inline-flex items-baseline">
                  <input
                    ref={(el) => {
                      if (el) inputRefs.current.set(wordIdx, el);
                      else inputRefs.current.delete(wordIdx);
                    }}
                    type="text"
                    value={answers.get(wordIdx) ?? ''}
                    onChange={(e) => onAnswerChange(wordIdx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, wordIdx)}
                    placeholder={placeholder}
                    style={{ width: inputWidth }}
                    className="
                      inline-block border-b-2 border-muted-foreground/30
                      bg-transparent text-sm text-center outline-none
                      placeholder:text-muted-foreground/40
                      focus:border-primary transition-colors
                      min-w-[2ch] px-0.5
                    "
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                  {suffix && <span className="text-muted-foreground">{suffix}</span>}
                </span>
              );
            } else {
              // ── Checked / revealed mode ──────────────────────────────────
              const typed = answers.get(wordIdx) ?? '';
              const correct = checkAnswer(typed, word);

              return (
                <span key={i} className="inline-flex flex-col items-center">
                  <span
                    className={`rounded px-0.5 ${
                      correct
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'border-b-2 border-red-400 text-red-500 dark:text-red-400'
                    }`}
                  >
                    {word}
                  </span>
                  {!correct && typed.trim() !== '' && (
                    <span className="text-[10px] text-red-400 line-through leading-none">
                      {typed}
                    </span>
                  )}
                  {suffix && <span className="self-baseline text-muted-foreground">{suffix}</span>}
                </span>
              );
            }
          })}
        </p>

        {/* Action buttons row */}
        <div className="mt-2 flex items-center gap-2">
          {!isChecked ? (
            <button
              type="button"
              disabled={!hasAnyInput}
              onClick={onCheck}
              className="
                text-xs px-2.5 py-1 rounded-md font-medium transition-colors
                bg-primary/10 text-primary hover:bg-primary/20
                disabled:opacity-30 disabled:cursor-not-allowed
              "
            >
              {t('fillCheck')}
            </button>
          ) : (
            <button
              type="button"
              onClick={onRetry}
              className="
                text-xs px-2.5 py-1 rounded-md font-medium transition-colors
                bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground
              "
            >
              {t('fillRetry')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
