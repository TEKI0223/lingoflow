'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { Loader2, Scissors, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ResegmentRequestError,
  resegmentTranscript,
  saveEnhancedTranscript,
} from '@/lib/api/transcripts';
import { SubtitleEnhanceModal } from './subtitle-enhance-modal';
import type { Feedback } from './feedback-banner';
import type { TranscriptSegment } from '@/types/transcript';

interface TranscriptToolsProps {
  videoId: string;
  videoUrl: string;
  segments: TranscriptSegment[];
  onEnhanced: (segments: TranscriptSegment[]) => void;
  onFeedback: (feedback: Feedback) => void;
}

/** Header buttons for fixing the transcript: polish with a copied prompt, re-cut by word timings. */
export function TranscriptTools({
  videoId,
  videoUrl,
  segments,
  onEnhanced,
  onFeedback,
}: TranscriptToolsProps) {
  const t = useTranslations('studyRoom');
  const [showEnhance, setShowEnhance] = useState(false);
  const [isResegmenting, setIsResegmenting] = useState(false);
  // "Re-enhance from the original" starts from the lines the page opened with.
  const [rawSegments] = useState(segments);
  const canResegment = /(?:youtube\.com|youtu\.be)\//.test(videoUrl);

  const handleSaveEnhanced = async (enhanced: TranscriptSegment[]) => {
    await saveEnhancedTranscript(videoId, enhanced);
    onEnhanced(enhanced);
    setShowEnhance(false);
    onFeedback({ tone: 'success', text: t('enhanceSaveSuccess') });
  };

  const handleResegment = async () => {
    if (isResegmenting || !window.confirm(t('resegmentConfirm'))) return;
    setIsResegmenting(true);
    try {
      const result = await resegmentTranscript(videoId);
      onFeedback({
        tone: 'success',
        text: t('resegmentSuccess', { from: result.previousCount, to: result.segments.length }),
      });
      // Reload so the page picks up the new lines and the moved lookups.
      window.setTimeout(() => window.location.reload(), 1200);
    } catch (error) {
      const noWords = error instanceof ResegmentRequestError && error.code === 'no_word_timings';
      onFeedback({ tone: 'error', text: t(noWords ? 'resegmentNoWords' : 'resegmentFailed') });
      setIsResegmenting(false);
    }
  };

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setShowEnhance(true)}
        title={t('enhanceSubtitles')}
        className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
      >
        <Wand2 className="h-3.5 w-3.5" />
        <span className="hidden xl:inline">{t('enhanceSubtitles')}</span>
      </Button>
      {canResegment && (
        <Button
          variant="ghost"
          size="sm"
          onClick={handleResegment}
          disabled={isResegmenting}
          title={t('resegmentHint')}
          className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
        >
          {isResegmenting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Scissors className="h-3.5 w-3.5" />
          )}
          <span className="hidden xl:inline">{t('resegment')}</span>
        </Button>
      )}
      {/* The header blurs its backdrop, which would trap a fixed modal inside it. */}
      {showEnhance &&
        createPortal(
          <SubtitleEnhanceModal
            visible
            segments={segments}
            rawSegments={rawSegments}
            onCancel={() => setShowEnhance(false)}
            onSave={handleSaveEnhanced}
          />,
          document.body,
        )}
    </>
  );
}
