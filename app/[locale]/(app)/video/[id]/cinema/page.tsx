import { CinemaRoom } from '@/components/study-room/cinema-room';
import { listLookupsForVideo } from '@/lib/db/lookups';
import { loadStudyVideoData } from '@/lib/study-room/study-video-data';

export default async function CinemaPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { locale, id } = await params;
  const { t } = await searchParams;
  const startTime =
    t !== undefined && Number.isFinite(Number(t)) ? Math.max(0, Number(t)) : undefined;
  const [{ videoMeta, videoUrl, segments }, lookups] = await Promise.all([
    loadStudyVideoData(id, locale),
    listLookupsForVideo(id),
  ]);

  return (
    <CinemaRoom
      key={id}
      videoId={id}
      title={videoMeta.title}
      videoUrl={videoUrl}
      segments={segments}
      initialLookups={lookups}
      startTime={startTime}
    />
  );
}
