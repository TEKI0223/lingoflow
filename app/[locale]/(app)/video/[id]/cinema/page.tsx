import { CinemaRoom } from '@/components/study-room/cinema-room';
import { listLookupsForVideo } from '@/lib/db/lookups';
import { loadStudyVideoData } from '@/lib/study-room/study-video-data';

export default async function CinemaPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  const [{ videoMeta, videoUrl, segments }, lookups] = await Promise.all([
    loadStudyVideoData(id, locale),
    listLookupsForVideo(id),
  ]);

  return (
    <CinemaRoom
      videoId={id}
      title={videoMeta.title}
      videoUrl={videoUrl}
      segments={segments}
      initialLookups={lookups}
    />
  );
}
