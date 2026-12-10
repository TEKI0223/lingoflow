import { redirect } from 'next/navigation';
import { buildVideoModeHref } from '@/lib/study-room/study-mode-routing';

/** Old cinema-mode address: watch mode lives at /video/{id} now. */
export default async function CinemaRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { locale, id } = await params;
  const { t } = await searchParams;
  const startTime = t !== undefined && Number.isFinite(Number(t)) ? Number(t) : undefined;
  redirect(`/${locale}${buildVideoModeHref(id, 'watch', startTime)}`);
}
