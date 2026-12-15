import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { createClient, type Client } from '@libsql/client';
import { migrate } from '@/lib/db/migrate';
import { MIGRATIONS } from '@/lib/db/schema';

let db: Client;

beforeEach(async () => {
  db = createClient({ url: ':memory:' });
  await db.execute('PRAGMA foreign_keys = ON');
  await migrate(db);
  await db.batch(
    [
      `INSERT INTO users (id, name) VALUES ('u1', 'A')`,
      `INSERT INTO videos (id, url, source_type, video_ext_id) VALUES ('v1', 'https://youtu.be/x', 'youtube', 'x')`,
      `INSERT INTO transcripts (id, video_id) VALUES ('t1', 'v1')`,
      `INSERT INTO user_vocabulary (id, user_id, canonical_form, explanation) VALUES ('voc1', 'u1', 'set the scene', '…')`,
      `INSERT INTO user_lookups (id, user_id, video_id, transcript_id, vocabulary_id, selected_text, tokens,
         start_time, end_time, sentence, canonical_form, explanation)
       VALUES ('l1', 'u1', 'v1', 't1', 'voc1', 'set', '[]', 1, 2, 's', 'set the scene', '…')`,
    ],
    'write',
  );
});

const count = async (table: string) =>
  Number((await db.execute(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0].n);

describe('schema migrations', () => {
  test('versions are unique and ascending, and re-running migrate is a no-op', async () => {
    const versions = MIGRATIONS.map((m) => m.version);
    assert.deepEqual(
      versions,
      [...versions].sort((a, b) => a - b),
    );
    assert.equal(new Set(versions).size, versions.length);
    await migrate(db);
    assert.equal(await count('schema_migrations'), MIGRATIONS.length);
  });

  test('deleting a video removes its transcripts and lookups', async () => {
    await db.execute(`DELETE FROM videos WHERE id = 'v1'`);
    assert.equal(await count('transcripts'), 0);
    assert.equal(await count('user_lookups'), 0);
    assert.equal(await count('user_vocabulary'), 1); // the user's word list stays
  });

  test('deleting a vocabulary entry unlinks rather than deletes lookups', async () => {
    await db.execute(`DELETE FROM user_vocabulary WHERE id = 'voc1'`);
    const row = (await db.execute(`SELECT vocabulary_id FROM user_lookups WHERE id = 'l1'`))
      .rows[0];
    assert.equal(row.vocabulary_id, null);
  });

  test('one vocabulary row per user and canonical form', async () => {
    await assert.rejects(
      db.execute(
        `INSERT INTO user_vocabulary (id, user_id, canonical_form, explanation) VALUES ('voc2', 'u1', 'set the scene', 'x')`,
      ),
      /UNIQUE/,
    );
  });

  test('check constraints reject unknown source types and qualities', async () => {
    await assert.rejects(
      db.execute(
        `INSERT INTO videos (id, url, source_type, video_ext_id) VALUES ('v2', 'u', 'vimeo', 'y')`,
      ),
      /CHECK/,
    );
    await assert.rejects(
      db.execute(
        `INSERT INTO transcripts (id, video_id, language, quality) VALUES ('t2', 'v1', 'ja', 'great')`,
      ),
      /CHECK/,
    );
  });

  test('lookups need an existing user and video', async () => {
    await assert.rejects(
      db.execute(
        `INSERT INTO user_lookups (id, user_id, video_id, selected_text, tokens, start_time, end_time, sentence, canonical_form, explanation)
         VALUES ('l2', 'nobody', 'v1', 's', '[]', 0, 1, 's', 'c', 'e')`,
      ),
      /FOREIGN KEY/,
    );
  });

  test('senses: deleting an entry removes its senses and their events; lookups are unlinked', async () => {
    await db.batch(
      [
        `INSERT INTO user_senses (id, user_id, vocabulary_id, definition) VALUES ('s1', 'u1', 'voc1', 'd')`,
        `UPDATE user_lookups SET sense_id = 's1' WHERE id = 'l1'`,
        `INSERT INTO user_sense_events (id, user_id, sense_id, kind, video_id, lookup_id)
         VALUES ('e1', 'u1', 's1', 'forgot', 'v1', 'l1')`,
      ],
      'write',
    );
    await db.execute(`DELETE FROM user_vocabulary WHERE id = 'voc1'`);
    assert.equal(await count('user_senses'), 0);
    assert.equal(await count('user_sense_events'), 0);
    const row = (await db.execute(`SELECT sense_id FROM user_lookups WHERE id = 'l1'`)).rows[0];
    assert.equal(row.sense_id, null);
  });

  test('sense events outlive the lookup they came from, and only known kinds are allowed', async () => {
    await db.batch(
      [
        `INSERT INTO user_senses (id, user_id, vocabulary_id) VALUES ('s1', 'u1', 'voc1')`,
        `INSERT INTO user_sense_events (id, user_id, sense_id, kind, lookup_id) VALUES ('e1', 'u1', 's1', 'remembered', 'l1')`,
      ],
      'write',
    );
    await db.execute(`DELETE FROM user_lookups WHERE id = 'l1'`);
    const row = (await db.execute(`SELECT lookup_id FROM user_sense_events`)).rows[0];
    assert.equal(row.lookup_id, null);
    await assert.rejects(
      db.execute(
        `INSERT INTO user_sense_events (id, user_id, sense_id, kind) VALUES ('e2', 'u1', 's1', 'liked')`,
      ),
      /CHECK/,
    );
  });

  test('an event made from an example moves with it to another sense, and survives the old one', async () => {
    await db.batch(
      [
        `INSERT INTO user_senses (id, user_id, vocabulary_id) VALUES ('s1', 'u1', 'voc1'), ('s2', 'u1', 'voc1')`,
        `UPDATE user_lookups SET sense_id = 's1' WHERE id = 'l1'`,
        `INSERT INTO user_sense_events (id, user_id, sense_id, kind, lookup_id) VALUES ('e1', 'u1', 's1', 'forgot', 'l1')`,
        `INSERT INTO user_sense_events (id, user_id, sense_id, kind) VALUES ('e2', 'u1', 's1', 'remembered')`,
      ],
      'write',
    );
    await db.execute(`UPDATE user_lookups SET sense_id = 's2' WHERE id = 'l1'`);
    await db.execute(`DELETE FROM user_senses WHERE id = 's1'`);
    const rows = (await db.execute(`SELECT id, sense_id FROM user_sense_events ORDER BY id`)).rows;
    assert.deepEqual(
      rows.map((r) => [r.id, r.sense_id]),
      [['e1', 's2']],
    );
  });

  test('familiarity events come from the hint unless said otherwise, and only known sources', async () => {
    await db.batch(
      [
        `INSERT INTO user_senses (id, user_id, vocabulary_id) VALUES ('s1', 'u1', 'voc1')`,
        `INSERT INTO user_sense_events (id, user_id, sense_id, kind) VALUES ('e1', 'u1', 's1', 'forgot')`,
      ],
      'write',
    );
    const row = (await db.execute(`SELECT source FROM user_sense_events`)).rows[0];
    assert.equal(row.source, 'hint');
    await assert.rejects(
      db.execute(
        `INSERT INTO user_sense_events (id, user_id, sense_id, kind, source) VALUES ('e2', 'u1', 's1', 'forgot', 'game')`,
      ),
      /CHECK/,
    );
  });

  test('writing: one topic per title key; deleting a topic removes its versions', async () => {
    await db.batch(
      [
        `INSERT INTO user_writing_topics (id, user_id, title, title_key) VALUES ('w1', 'u1', 'My Trip', 'my trip')`,
        `INSERT INTO user_writing_versions (id, topic_id, number) VALUES ('v1', 'w1', 1)`,
      ],
      'write',
    );
    await assert.rejects(
      db.execute(
        `INSERT INTO user_writing_topics (id, user_id, title, title_key) VALUES ('w2', 'u1', 'MY TRIP', 'my trip')`,
      ),
      /UNIQUE/,
    );
    await assert.rejects(
      db.execute(`INSERT INTO user_writing_versions (id, topic_id, number) VALUES ('v2', 'w1', 1)`),
      /UNIQUE/,
    );
    await db.execute(`DELETE FROM user_writing_topics WHERE id = 'w1'`);
    assert.equal(await count('user_writing_versions'), 0);
  });

  test('writing events belong to a version and go with it; kinds and sources are checked', async () => {
    await db.batch(
      [
        `INSERT INTO user_senses (id, user_id, vocabulary_id) VALUES ('s1', 'u1', 'voc1')`,
        `INSERT INTO user_writing_topics (id, user_id, title, title_key) VALUES ('w1', 'u1', 'T', 't')`,
        `INSERT INTO user_writing_versions (id, topic_id, number) VALUES ('v1', 'w1', 1)`,
        `INSERT INTO user_sense_events (id, user_id, sense_id, kind, source, writing_version_id)
         VALUES ('e1', 'u1', 's1', 'used', 'writing', 'v1')`,
        `INSERT INTO user_sense_events (id, user_id, sense_id, kind) VALUES ('e2', 'u1', 's1', 'forgot')`,
      ],
      'write',
    );
    await assert.rejects(
      db.execute(
        `INSERT INTO user_sense_events (id, user_id, sense_id, kind) VALUES ('e3', 'u1', 's1', 'liked')`,
      ),
      /CHECK/,
    );
    await db.execute(`DELETE FROM user_writing_versions WHERE id = 'v1'`);
    const left = (await db.execute(`SELECT id FROM user_sense_events`)).rows.map((r) => r.id);
    assert.deepEqual(left, ['e2']);
  });

  test('migration 2 keeps only vocabulary that lookups use', async () => {
    const old = createClient({ url: ':memory:' });
    await old.execute('PRAGMA foreign_keys = ON');
    // Bring a database up to version 1, as it was before the watch-mode merge.
    await old.execute(
      `CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT)`,
    );
    for (const m of MIGRATIONS.filter((m) => m.version === 1)) {
      await old.batch(
        [
          ...m.statements,
          {
            sql: 'INSERT INTO schema_migrations (version, name) VALUES (?, ?)',
            args: [m.version, m.name],
          },
        ],
        'write',
      );
    }
    await old.batch(
      [
        `INSERT INTO users (id, name) VALUES ('u1', 'A')`,
        `INSERT INTO videos (id, url, source_type, video_ext_id) VALUES ('v1', 'u', 'youtube', 'x')`,
        `INSERT INTO transcripts (id, video_id) VALUES ('t1', 'v1')`,
        `INSERT INTO user_vocabulary (id, user_id, canonical_form, explanation) VALUES ('kept', 'u1', 'a', '…')`,
        `INSERT INTO user_vocabulary (id, user_id, canonical_form, explanation) VALUES ('cc', 'u1', 'b', '…')`,
        `INSERT INTO user_lookups (id, user_id, video_id, vocabulary_id, selected_text, tokens, start_time, end_time, sentence, canonical_form, explanation)
         VALUES ('l1', 'u1', 'v1', 'kept', 'a', '[]', 0, 1, 's', 'a', '…')`,
        `INSERT INTO user_annotations (id, user_id, transcript_id, vocabulary_id, selected_text, annotation_type)
         VALUES ('a1', 'u1', 't1', 'cc', 'b', 'note')`,
      ],
      'write',
    );

    await migrate(old);

    const ids = (await old.execute('SELECT id FROM user_vocabulary')).rows.map((r) => r.id);
    assert.deepEqual(ids, ['kept']);
    const tables = (
      await old.execute(`SELECT name FROM sqlite_master WHERE type = 'table'`)
    ).rows.map((r) => r.name);
    assert.ok(!tables.includes('user_annotations'));
    assert.ok(!tables.includes('user_dictations'));
  });
});
