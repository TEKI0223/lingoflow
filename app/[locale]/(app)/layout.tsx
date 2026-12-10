import { redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { getCurrentUser } from '@/lib/auth/current-user';

export default async function AppLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  // The cookie may name a user that no longer exists.
  if (!(await getCurrentUser())) redirect(`/${(await params).locale}/`);
  return <AppShell>{children}</AppShell>;
}
