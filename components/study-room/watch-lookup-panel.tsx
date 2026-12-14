'use client';

import { useLocale } from 'next-intl';
import { PriorLookupHint } from '@/components/dictionary/prior-lookup-hint';
import type { useLineEdit } from '@/hooks/use-line-edit';
import { useLookupRequery } from '@/hooks/use-lookup-requery';
import { useSubtitleFix } from '@/hooks/use-subtitle-fix';
import type { useSubtitleLookup } from '@/hooks/use-subtitle-lookup';
import { useWordEdit } from '@/hooks/use-word-edit';
import type { TranscriptSegment } from '@/types/transcript';
import { LookupCard } from './lookup-card';
import { LookupCompare } from './lookup-compare';

interface WatchLookupPanelProps {
  lookup: ReturnType<typeof useSubtitleLookup>;
  lineEdit: ReturnType<typeof useLineEdit>;
  segments: TranscriptSegment[];
  videoId: string;
  onSeek: (time: number) => void;
}

/**
 * Everything shown while a lookup is open: the "looked up before" hint, then the lookup card, or
 * a re-query's result next to the saved lookup.
 */
export function WatchLookupPanel({
  lookup,
  lineEdit,
  segments,
  videoId,
  onSeek,
}: WatchLookupPanelProps) {
  const locale = useLocale();
  const wordEdit = useWordEdit({ lookup, segments, lineEdit });
  const requery = useLookupRequery({ lookup, videoId, locale });
  const subtitleFix = useSubtitleFix({ lookup, requery, segments, lineEdit });

  return (
    <>
      <PriorLookupHint
        selectionText={lookup.selectionText}
        selection={lookup.selection}
        activeLookup={lookup.activeLookup}
        videoExtId={videoId}
        onExampleAdded={lookup.showNewLookup}
      />
      {requery.preview && lookup.activeLookup ? (
        <LookupCompare
          original={lookup.activeLookup}
          next={requery.preview}
          subtitleFix={subtitleFix}
          onAcceptNew={requery.acceptNew}
          onKeepOriginal={requery.keepOriginal}
          onClose={lookup.dismiss}
        />
      ) : (
        <LookupCard
          selectionText={lookup.selectionText}
          lookup={lookup.activeLookup}
          status={lookup.status}
          error={lookup.error}
          modelId={lookup.modelId}
          onModelChange={lookup.setModelId}
          onQuery={() => void lookup.runLookup()}
          question={lookup.question}
          onQuestionChange={lookup.setQuestion}
          onClose={lookup.dismiss}
          onSave={lookup.saveEdit}
          onDelete={lookup.deleteActive}
          adjusting={lookup.adjusting}
          correctedFrom={lookup.correction?.originalText ?? null}
          splitLookups={lookup.splitLookups}
          onOpenLookup={lookup.openLookup}
          onStartAdjust={lookup.startAdjust}
          onCancelAdjust={lookup.cancelAdjust}
          onSaveAdjust={lookup.saveAdjust}
          onRequeryAdjust={lookup.requeryAdjust}
          onUndoCorrection={lookup.undoCorrection}
          requery={requery}
          onEditSubtitle={() => lineEdit.start(lookup.selectedLine)}
          wordEdit={wordEdit}
          subtitleFix={subtitleFix}
          onSeek={onSeek}
        />
      )}
    </>
  );
}
