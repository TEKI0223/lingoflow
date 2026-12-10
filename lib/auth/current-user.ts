import 'server-only';

import { cookies } from 'next/headers';
import { newId, queryAll, queryOne, run } from '@/lib/db/client';
import { USER_COOKIE, USER_COOKIE_MAX_AGE } from '@/lib/auth/constants';

/**
 * Who is using the app. There are no passwords: the app runs on the home
 * network only, and the current user is picked on the start page and kept in
 * a cookie. To add real sign-in later, change only where the id comes from.
 */

export interface AppUser {
  id: string;
  name: string;
}

export async function getCurrentUser(): Promise<AppUser | null> {
  const id = (await cookies()).get(USER_COOKIE)?.value;
  if (!id) return null;
  return queryOne<AppUser>('SELECT id, name FROM users WHERE id = ?', [id]);
}

export async function getCurrentUserId(): Promise<string | null> {
  return (await getCurrentUser())?.id ?? null;
}

export function listUsers(): Promise<AppUser[]> {
  return queryAll<AppUser>('SELECT id, name FROM users ORDER BY created_at, name');
}

export async function createUser(name: string): Promise<AppUser> {
  const user = { id: newId(), name: name.trim().slice(0, 40) };
  if (!user.name) throw new Error('Name is required');
  await run('INSERT INTO users (id, name) VALUES (?, ?)', [user.id, user.name]);
  return user;
}

export async function setCurrentUser(id: string | null): Promise<void> {
  const store = await cookies();
  if (!id) {
    store.delete(USER_COOKIE);
    return;
  }
  store.set(USER_COOKIE, id, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: USER_COOKIE_MAX_AGE,
  });
}
