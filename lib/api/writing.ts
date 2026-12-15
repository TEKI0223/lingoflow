import type {
  CreateTopicResult,
  Revision,
  RevisionStatus,
  WordBank,
  WritingTopic,
  WritingTopicSummary,
  WritingVersion,
} from '@/types/writing';

/** A failed writing request; `message` is the server's error ("duplicate_title", …). */
export class WritingRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function send<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new WritingRequestError(data.error ?? res.statusText, res.status);
  return data as T;
}

export async function fetchTopics(): Promise<WritingTopicSummary[]> {
  return (await send<{ topics: WritingTopicSummary[] }>('/api/writing/topics', 'GET')).topics;
}

export async function fetchTopic(id: string): Promise<WritingTopic> {
  return (await send<{ topic: WritingTopic }>(`/api/writing/topics/${id}`, 'GET')).topic;
}

export function createTopic(brief: string, notDuplicate = false): Promise<CreateTopicResult> {
  return send('/api/writing/topics', 'POST', { brief, notDuplicate });
}

export function updateTopic(
  id: string,
  changes: { title?: string; brief?: string },
): Promise<{ title: string; brief: string }> {
  return send(`/api/writing/topics/${id}`, 'PATCH', changes);
}

export async function regenerateTopicTitle(id: string): Promise<string> {
  return (await send<{ title: string }>(`/api/writing/topics/${id}/title`, 'POST')).title;
}

export async function deleteTopic(id: string): Promise<void> {
  await send(`/api/writing/topics/${id}`, 'DELETE');
}

export async function addVersion(topicId: string, copyLast: boolean): Promise<WritingVersion> {
  return (
    await send<{ version: WritingVersion }>(`/api/writing/topics/${topicId}/versions`, 'POST', {
      copyLast,
    })
  ).version;
}

/** Saves a version's text; returns which word bank items it uses. */
export function saveVersionBody(
  versionId: string,
  body: string,
): Promise<{ updatedAt: string; used: number[] }> {
  return send(`/api/writing/versions/${versionId}`, 'PUT', { body });
}

/** Asks the AI for a word bank for the newest version (replacing the one before). */
export function generateWordBank(
  versionId: string,
): Promise<{ wordBank: WordBank; used: number[] }> {
  return send(`/api/writing/versions/${versionId}/word-bank`, 'POST');
}

export async function deleteVersion(versionId: string): Promise<void> {
  await send(`/api/writing/versions/${versionId}`, 'DELETE');
}

/** Asks the AI to revise the newest version (the text does not change until it is saved). */
export async function generateRevision(versionId: string): Promise<Revision> {
  return (await send<{ revision: Revision }>(`/api/writing/versions/${versionId}/revision`, 'POST'))
    .revision;
}

/** Saves the reviewed revision: the accepted changes go into the text. */
export function saveRevision(
  versionId: string,
  decisions: Record<string, RevisionStatus>,
): Promise<{ body: string; revision: Revision; used: number[] }> {
  return send(`/api/writing/versions/${versionId}/revision`, 'PUT', { decisions });
}
