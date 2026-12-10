'use client';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Paragraph from '@tiptap/extension-paragraph';
import { Markdown } from 'tiptap-markdown';

// ── Custom extensions ─────────────────────────────────────────────
const TimestampedParagraph = Paragraph.extend({
  addAttributes() {
    return {
      timestamp: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-timestamp'),
        renderHTML: (attrs) => (attrs.timestamp ? { 'data-timestamp': attrs.timestamp } : {}),
      },
    };
  },
});

// ── Props ──────────────────────────────────────────────────────────────────
export interface EchoEditorProps {
  onCommit: () => void;
  currentTime: number;
  /** localStorage key suffix for draft persistence. Omit to disable autosave. */
  draftKey?: string;
  className?: string;
}
// ── localStorage helpers ───────────────────────────────────────────────────
const DRAFT_PREFIX = 'echo-draft-';
function loadDraft(key: string): string | object | null {
  try {
    const raw = localStorage.getItem(DRAFT_PREFIX + key);
    // Try parsing JSON first (for backwards compatibility),
    // but if it fails or it's a raw string, return standard string HTML.
    if (raw?.startsWith('{')) {
      return JSON.parse(raw);
    }
    return raw;
  } catch {
    return null;
  }
}
function saveDraft(key: string, data: string | object) {
  try {
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    localStorage.setItem(DRAFT_PREFIX + key, payload);
  } catch {
    // If storage is full, fail silently
  }
}
function debounce<T extends (...args: Parameters<T>) => void>(fn: T, ms: number) {
  let timer: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}
// ── Component ──────────────────────────────────────────────────────────────
/** Free-typing dictation box: new paragraphs get the video time; drafts stay in localStorage. */
export function EchoEditor({ onCommit, currentTime, draftKey, className }: EchoEditorProps) {
  const t = useTranslations('scribe');

  const onCommitRef = useRef(onCommit);
  const currentTimeRef = useRef(currentTime);
  const draftKeyRef = useRef(draftKey);
  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);
  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);
  useEffect(() => {
    draftKeyRef.current = draftKey;
  }, [draftKey]);
  // Debounced save — writes to localStorage at most once per 1.5s
  const debouncedSave = useRef(
    debounce((key: string, data: string | object) => saveDraft(key, data), 1500),
  ).current;
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ paragraph: false }),
      TimestampedParagraph,
      Placeholder.configure({ placeholder: t('editorPlaceholder') }),
      Markdown.configure({ transformPastedText: true }),
    ],
    // Restore draft content on mount (only if draftKey is provided)
    content: draftKey ? (loadDraft(draftKey) ?? undefined) : undefined,
    editorProps: {
      attributes: {
        class:
          'prose prose-sm dark:prose-invert max-w-none focus:outline-none min-h-[400px] h-full px-4 py-4',
      },
      handleKeyDown: (view, event) => {
        // Shift+Enter → resume video, blur editor
        if (event.key === 'Enter' && event.shiftKey) {
          event.preventDefault();
          (view.dom as HTMLElement).blur();
          onCommitRef.current();
          return true;
        }
        return false;
      },
    },
    onUpdate({ editor: e }) {
      // Timestamp new paragraphs
      const node = e.state.selection.$from.parent;
      if (node.type.name === 'paragraph' && node.attrs.timestamp === null) {
        e.commands.updateAttributes('paragraph', {
          timestamp: currentTimeRef.current,
        });
      }
      // Debounced draft save (TipTap HTML) — only when draftKey is set
      // Saving pure HTML is much cleaner in localStorage
      if (draftKeyRef.current) {
        debouncedSave(draftKeyRef.current, e.getHTML());
      }
    },
  });

  return (
    <div
      className={`rounded-xl border border-border bg-background shadow-inner overflow-hidden flex flex-col ${className ?? ''}`}
    >
      {/* Hint bar */}
      <div className="bg-muted/30 px-4 py-2 text-[10px] text-muted-foreground border-b border-border flex items-center justify-between select-none">
        <span className="font-mono font-semibold tracking-widest">{t('editorMode')}</span>
        <span>{t('editorHint')}</span>
      </div>
      {/* Editor */}
      <div className="flex-1 overflow-y-auto custom-scrollbar relative">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
