'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { UserRound, Plus, Loader2 } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { createUserAction, selectUserAction } from '@/app/actions/users';
import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { ThemeSwitcher } from '@/components/layout/theme-switcher';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import type { AppUser } from '@/lib/auth/current-user';

/** Start page: pick who is studying (no passwords; home network only). */
export function StartPage({ users }: { users: AppUser[] }) {
  const t = useTranslations('landing');
  const router = useRouter();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const enter = (action: () => Promise<{ ok: boolean; error?: string }>, id: string) => {
    setError(null);
    setPendingId(id);
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        router.replace('/dashboard');
        router.refresh();
      } else {
        setError(result.error ?? t('users.failed'));
        setPendingId(null);
      }
    });
  };

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="border-b border-border bg-background/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6">
          <span className="text-lg font-bold tracking-tight">LingoFlow</span>
          <div className="flex items-center gap-1">
            <ThemeSwitcher />
            <LocaleSwitcher />
          </div>
        </div>
      </header>

      {/* Main — two-column on lg, stacked on mobile */}
      <main className="flex flex-1 flex-col lg:flex-row">
        {/* Left — product intro */}
        <div className="flex flex-col justify-center px-8 py-16 lg:w-1/2 lg:px-16 xl:px-24">
          <div className="max-w-md">
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl leading-tight">
              {t('title')}
            </h1>
            <p className="mt-3 text-xl text-muted-foreground font-medium">{t('subtitle')}</p>
            <p className="mt-4 text-base text-muted-foreground leading-relaxed">
              {t('description')}
            </p>

            {/* Feature list */}
            <div className="mt-10 space-y-4">
              {(['shadow', 'transcript', 'annotation'] as const).map((feature) => (
                <div key={feature} className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">
                    ✓
                  </div>
                  <div>
                    <p className="font-medium text-sm">{t(`features.${feature}.title`)}</p>
                    <p className="text-sm text-muted-foreground">
                      {t(`features.${feature}.description`)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Divider (visible on lg) */}
        <div className="hidden lg:block w-px bg-border self-stretch my-8" />

        {/* Right — choose a user */}
        <div className="flex flex-col justify-center px-8 py-16 lg:w-1/2 lg:px-16 xl:px-24">
          <div className="w-full max-w-sm mx-auto space-y-6">
            <div>
              <h2 className="text-2xl font-bold">{t('users.title')}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t('users.subtitle')}</p>
            </div>

            {users.length > 0 ? (
              <ul className="space-y-2">
                {users.map((user) => (
                  <li key={user.id}>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => enter(() => selectUserAction(user.id), user.id)}
                      className="flex w-full items-center gap-3 rounded-lg border border-border px-4 py-3 text-left transition-colors hover:bg-muted disabled:opacity-60"
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <UserRound className="h-4 w-4" />
                      </span>
                      <span className="flex-1 font-medium">{user.name}</span>
                      {pendingId === user.id && <Loader2 className="h-4 w-4 animate-spin" />}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t('users.empty')}</p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim()) enter(() => createUserAction(name), 'new');
              }}
              className="flex gap-2"
            >
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('users.namePlaceholder')}
                maxLength={40}
                aria-label={t('users.namePlaceholder')}
              />
              <Button type="submit" variant="outline" disabled={isPending || !name.trim()}>
                {pendingId === 'new' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                {t('users.create')}
              </Button>
            </form>

            {error && (
              <p className="text-sm text-destructive rounded-md bg-destructive/10 px-3 py-2">
                {error}
              </p>
            )}
            <p className="text-xs text-muted-foreground">{t('users.localOnly')}</p>
          </div>
        </div>
      </main>
    </div>
  );
}
