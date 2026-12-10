import { CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

export type Feedback = { tone: 'success' | 'error' | 'info'; text: string };

const TONE_STYLES = {
  success:
    'border-emerald-300/70 bg-emerald-50 text-emerald-700 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200',
  error:
    'border-red-300/70 bg-red-50 text-red-700 dark:border-red-700/60 dark:bg-red-950/40 dark:text-red-200',
  info: 'border-sky-300/70 bg-sky-50 text-sky-700 dark:border-sky-700/60 dark:bg-sky-950/40 dark:text-sky-200',
};

const TONE_ICONS = { success: CheckCircle2, error: TriangleAlert, info: Info };

/** A one-line notice under the video page header. */
export function FeedbackBanner({
  feedback,
  className,
}: {
  feedback: Feedback;
  className?: string;
}) {
  const Icon = TONE_ICONS[feedback.tone];
  return (
    <div className={className}>
      <div
        role="status"
        className={cn(
          'flex items-start gap-2 rounded-lg border px-4 py-3 text-sm',
          TONE_STYLES[feedback.tone],
        )}
      >
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{feedback.text}</span>
      </div>
    </div>
  );
}
