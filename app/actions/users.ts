'use server';

import { createUser, listUsers, setCurrentUser } from '@/lib/auth/current-user';

/** Start page: continue as an existing user. */
export async function selectUserAction(id: string): Promise<{ ok: boolean }> {
  const users = await listUsers();
  if (!users.some((u) => u.id === id)) return { ok: false };
  await setCurrentUser(id);
  return { ok: true };
}

/** Start page: add a user and continue as them. */
export async function createUserAction(name: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const user = await createUser(name);
    await setCurrentUser(user.id);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Header: go back to the start page to pick another user. */
export async function switchUserAction(): Promise<void> {
  await setCurrentUser(null);
}
