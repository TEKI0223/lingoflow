import { redirect } from 'next/navigation';
import { getCurrentUser, listUsers } from '@/lib/auth/current-user';
import { StartPage } from '@/components/auth/start-page';

export default async function LandingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (await getCurrentUser()) redirect(`/${locale}/dashboard`);
  return <StartPage users={await listUsers()} />;
}
