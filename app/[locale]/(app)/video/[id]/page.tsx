import { StudyRoom } from '@/components/study-room/study-room';
import { WatchRoom } from '@/components/study-room/watch-room';
import { listLookupsForVideo } from '@/lib/db/lookups';
import { loadStudyVideoData } from '@/lib/study-room/study-video-data';
import { parseStudyMode } from '@/lib/study-room/study-mode-routing';

/** `/video/{id}` is watch mode; `?mode=scribe|fill` opens the study room. */
export default async function VideoPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ mode?: string; t?: string }>;
}) {
  const { locale, id } = await params;
  const { mode, t } = await searchParams;
  const studyMode = parseStudyMode(mode);

  if (studyMode) {
    const { videoMeta, videoUrl, segments } = await loadStudyVideoData(id, locale);
    return (
      <StudyRoom
        videoId={id}
        videoMeta={videoMeta}
        videoUrl={videoUrl}
        segments={segments}
        defaultMode={studyMode}
      />
    );
  }

  const startTime =
    t !== undefined && Number.isFinite(Number(t)) ? Math.max(0, Number(t)) : undefined;
  const [{ videoMeta, videoUrl, segments, transcriptSource }, lookups] = await Promise.all([
    loadStudyVideoData(id, locale),
    listLookupsForVideo(id),
  ]);

  return (
    <WatchRoom
      key={id}
      videoId={id}
      title={videoMeta.title}
      videoUrl={videoUrl}
      segments={segments}
      transcriptSource={transcriptSource}
      initialLookups={lookups}
      startTime={startTime}
    />
  );
}
