'use client';
import { useRouter } from '@/i18n/navigation';
import { switchUserAction } from '@/app/actions/users';
import { Button } from '@/components/ui/button';
import { useTranslations } from 'next-intl';

/** Back to the start page to pick another user. */
export function LogoutButton() {
  const router = useRouter();
  const t = useTranslations('nav');

  async function handleSwitch() {
    await switchUserAction();
    router.replace('/');
    router.refresh();
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={handleSwitch}
      className="rounded-full px-3 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {t('logout')}
    </Button>
  );
}
