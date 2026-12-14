import { FillRoom } from '@/components/study-room/fill-room';
import { WatchRoom } from '@/components/study-room/watch-room';
import { listLookupsForVideo } from '@/lib/db/lookups';
import { getResumePosition } from '@/lib/db/progress';
import { loadStudyVideoData } from '@/lib/study-room/study-video-data';
import { parseVideoEntryMode } from '@/lib/study-room/study-mode-routing';

/** `/video/{id}` is watch mode; `?mode=fill` opens the fill-in exercise. */
export default async function VideoPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ mode?: string; t?: string }>;
}) {
  const { locale, id } = await params;
  const { mode, t } = await searchParams;
  if (parseVideoEntryMode(mode) === 'fill') {
    const [{ videoMeta, videoUrl, segments }, initialPosition] = await Promise.all([
      loadStudyVideoData(id, locale),
      getResumePosition(id),
    ]);
    return (
      <FillRoom
        videoId={id}
        initialPosition={initialPosition}
        videoMeta={videoMeta}
        videoUrl={videoUrl}
        segments={segments}
      />
    );
  }

  const startTime =
    t !== undefined && Number.isFinite(Number(t)) ? Math.max(0, Number(t)) : undefined;
  const [{ videoMeta, videoUrl, segments, transcriptSource }, lookups, initialPosition] =
    await Promise.all([
      loadStudyVideoData(id, locale),
      listLookupsForVideo(id),
      getResumePosition(id),
    ]);

  return (
    <WatchRoom
      key={id}
      videoId={id}
      initialPosition={initialPosition}
      title={videoMeta.title}
      videoUrl={videoUrl}
      segments={segments}
      transcriptSource={transcriptSource}
      initialLookups={lookups}
      startTime={startTime}
    />
  );
}
