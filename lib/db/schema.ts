/**
 * Database schema, as numbered migrations applied in order on startup
 * (lib/db/client.ts). Never edit a migration that has shipped; add a new one.
 *
 * Conventions (SQLite): ids are UUID text, times are ISO-8601 UTC text
 * (`2026-12-10T01:56:31.341Z`, which sorts correctly as text), JSON values
 * and arrays are JSON text, booleans are 0/1.
 *
 * Shared by everyone: videos, transcripts. Per user: user_*.
 */

const NOW = `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial schema (ported from Supabase migrations 001–011)',
    statements: [
      `CREATE TABLE users (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        created_at  TEXT NOT NULL DEFAULT ${NOW}
      )`,

      `CREATE TABLE videos (
        id            TEXT PRIMARY KEY,
        user_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
        url           TEXT NOT NULL UNIQUE,
        source_type   TEXT NOT NULL CHECK (source_type IN ('youtube', 'bilibili', 'local')),
        video_ext_id  TEXT NOT NULL,
        title         TEXT,
        channel_name  TEXT,
        thumbnail_url TEXT,
        duration      INTEGER,
        language      TEXT DEFAULT 'en',
        created_at    TEXT NOT NULL DEFAULT ${NOW},
        updated_at    TEXT NOT NULL DEFAULT ${NOW}
      )`,
      `CREATE INDEX idx_videos_ext_id ON videos(video_ext_id)`,
      `CREATE INDEX idx_videos_created ON videos(created_at)`,

      `CREATE TABLE transcripts (
        id            TEXT PRIMARY KEY,
        video_id      TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
        language      TEXT NOT NULL DEFAULT 'en',
        segments      TEXT NOT NULL DEFAULT '[]',
        raw_response  TEXT,
        quality       TEXT CHECK (quality IN ('subtitle-raw', 'subtitle-aligned', 'subtitle-enhanced', 'audio-transcribed')),
        status        TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
        error_message TEXT,
        -- Per-word timings from the YouTube ASR track: [[text, start_ms, end_ms], ...]
        words         TEXT,
        created_at    TEXT NOT NULL DEFAULT ${NOW},
        updated_at    TEXT NOT NULL DEFAULT ${NOW},
        UNIQUE (video_id, language)
      )`,

      `CREATE TABLE user_vocabulary (
        id              TEXT PRIMARY KEY,
        user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        canonical_form  TEXT NOT NULL,
        explanation     TEXT NOT NULL,
        kind            TEXT NOT NULL DEFAULT 'word'
                        CHECK (kind IN ('word', 'phrase', 'phrasal_verb', 'idiom')),
        -- Lemmas of the words in a multi-word expression (JSON array).
        components      TEXT NOT NULL DEFAULT '[]',
        created_at      TEXT NOT NULL DEFAULT ${NOW},
        UNIQUE (user_id, canonical_form)
      )`,

      `CREATE TABLE user_annotations (
        id               TEXT PRIMARY KEY,
        user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        transcript_id    TEXT NOT NULL REFERENCES transcripts(id) ON DELETE CASCADE,
        vocabulary_id    TEXT REFERENCES user_vocabulary(id) ON DELETE SET NULL,
        selected_text    TEXT NOT NULL,
        segment_index    INTEGER,
        start_char       INTEGER,
        end_char         INTEGER,
        annotation_type  TEXT NOT NULL CHECK (annotation_type IN ('highlight', 'bookmark', 'note')),
        note_text        TEXT,
        color            TEXT DEFAULT 'yellow',
        -- 'cc' (closed-caption word selection) or 'scribe' (dictation highlight)
        source_mode      TEXT NOT NULL DEFAULT 'scribe' CHECK (source_mode IN ('cc', 'scribe')),
        -- CC selections: inclusive word-index range within segment_index
        start_word_index INTEGER,
        end_word_index   INTEGER,
        created_at       TEXT NOT NULL DEFAULT ${NOW}
      )`,
      `CREATE INDEX idx_user_annotations_user_transcript ON user_annotations(user_id, transcript_id)`,
      `CREATE INDEX idx_user_annotations_cc_position
        ON user_annotations(user_id, transcript_id, source_mode, segment_index, start_word_index, end_word_index)`,
      `CREATE INDEX idx_user_annotations_vocabulary ON user_annotations(vocabulary_id)`,

      `CREATE TABLE user_progress (
        id                     TEXT PRIMARY KEY,
        user_id                TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        video_id               TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
        last_position          REAL DEFAULT 0,
        shadow_count           INTEGER DEFAULT 0,
        total_practice_seconds INTEGER DEFAULT 0,
        segments_practiced     TEXT DEFAULT '[]',
        completed              INTEGER DEFAULT 0,
        updated_at             TEXT NOT NULL DEFAULT ${NOW},
        UNIQUE (user_id, video_id)
      )`,

      `CREATE TABLE user_dictations (
        id                   TEXT PRIMARY KEY,
        user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        video_id             TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
        source_transcript_id TEXT REFERENCES transcripts(id) ON DELETE SET NULL,
        language             TEXT NOT NULL DEFAULT 'en',
        content_html         TEXT,
        content_text         TEXT,
        segments             TEXT NOT NULL DEFAULT '[]',
        created_at           TEXT NOT NULL DEFAULT ${NOW},
        updated_at           TEXT NOT NULL DEFAULT ${NOW},
        UNIQUE (user_id, video_id, language)
      )`,

      `CREATE TABLE user_lookups (
        id              TEXT PRIMARY KEY,
        user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        video_id        TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
        transcript_id   TEXT REFERENCES transcripts(id) ON DELETE SET NULL,
        vocabulary_id   TEXT REFERENCES user_vocabulary(id) ON DELETE SET NULL,
        selected_text   TEXT NOT NULL,
        -- [{"s": segment, "w": word index, "t": token text}, ...]
        tokens          TEXT NOT NULL,
        start_time      REAL NOT NULL,
        end_time        REAL NOT NULL,
        sentence        TEXT NOT NULL,
        context_before  TEXT,
        context_after   TEXT,
        canonical_form  TEXT NOT NULL,
        kind            TEXT NOT NULL DEFAULT 'word'
                        CHECK (kind IN ('word', 'phrase', 'phrasal_verb', 'idiom')),
        part_of_speech  TEXT,
        explanation     TEXT NOT NULL,
        usage_note      TEXT,
        components      TEXT NOT NULL DEFAULT '[]',
        model           TEXT,
        locale          TEXT NOT NULL DEFAULT 'zh',
        -- 1 once edited by hand; AI results must not overwrite it
        user_edited     INTEGER NOT NULL DEFAULT 0,
        created_at      TEXT NOT NULL DEFAULT ${NOW},
        updated_at      TEXT NOT NULL DEFAULT ${NOW}
      )`,
      `CREATE INDEX idx_user_lookups_user_video ON user_lookups(user_id, video_id, start_time)`,
      `CREATE INDEX idx_user_lookups_user_created ON user_lookups(user_id, created_at)`,
      `CREATE INDEX idx_user_lookups_vocabulary ON user_lookups(vocabulary_id)`,
    ],
  },
  {
    version: 2,
    name: 'drop CC/Scribe annotations, dictations and the vocabulary only they used',
    // 12-10: the merged watch mode keeps only lookups. Old CC/Scribe word lists had no
    // video or sentence to go back to, so they were dropped rather than migrated
    // (snapshot: lingoflow-before-phase1.db in the backup folder).
    statements: [
      `DROP TABLE user_annotations`,
      `DROP TABLE user_dictations`,
      `DELETE FROM user_vocabulary
       WHERE id NOT IN (SELECT vocabulary_id FROM user_lookups WHERE vocabulary_id IS NOT NULL)`,
    ],
  },
  {
    version: 3,
    name: 'subtitle fix suggested by a lookup',
    // JSON {wrong, correct}: a transcription error the AI noticed while looking a word up.
    // Cleared when the user dismisses it; hidden once the wrong words are gone from the line.
    statements: [`ALTER TABLE user_lookups ADD COLUMN subtitle_fix TEXT`],
  },
  {
    version: 4,
    name: 'question asked with a lookup',
    // The learner's own question sent with the lookup; the explanation answers it.
    statements: [`ALTER TABLE user_lookups ADD COLUMN question TEXT`],
  },
  {
    version: 5,
    name: 'collocations of a lookup',
    // Common expressions built on the looked-up word: [{"phrase", "meaning"}, ...] (JSON).
    statements: [`ALTER TABLE user_lookups ADD COLUMN collocations TEXT NOT NULL DEFAULT '[]'`],
  },
  {
    version: 6,
    name: 'senses of an entry, and familiarity events',
    // 12-14 (wip/topics/2026-12-14-senses.md): entry (user_vocabulary) → sense → example (each
    // lookup). A sense has a one-sentence English definition written by the AI, and the
    // collocations; a lookup keeps what it meant in its own sentence. Familiarity is computed
    // from events on a sense, never stored as a number.
    statements: [
      `CREATE TABLE user_senses (
        id              TEXT PRIMARY KEY,
        user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        vocabulary_id   TEXT NOT NULL REFERENCES user_vocabulary(id) ON DELETE CASCADE,
        part_of_speech  TEXT,
        -- Learner's-dictionary style, in English; '' until written (a sense made by hand).
        definition      TEXT NOT NULL DEFAULT '',
        -- [{"phrase", "meaning"}, ...] (JSON), given when the sense is created.
        collocations    TEXT NOT NULL DEFAULT '[]',
        source          TEXT NOT NULL DEFAULT 'ai' CHECK (source IN ('ai', 'user')),
        -- An outside dictionary's sense id, if one is ever used.
        source_ref      TEXT,
        -- 1 once the definition was edited by hand; the AI must not overwrite it
        user_edited     INTEGER NOT NULL DEFAULT 0,
        created_at      TEXT NOT NULL DEFAULT ${NOW},
        updated_at      TEXT NOT NULL DEFAULT ${NOW}
      )`,
      `CREATE INDEX idx_user_senses_vocabulary ON user_senses(vocabulary_id)`,
      `ALTER TABLE user_lookups ADD COLUMN sense_id TEXT REFERENCES user_senses(id) ON DELETE SET NULL`,
      `CREATE INDEX idx_user_lookups_sense ON user_lookups(sense_id)`,
      `CREATE TABLE user_sense_events (
        id          TEXT PRIMARY KEY,
        user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sense_id    TEXT NOT NULL REFERENCES user_senses(id) ON DELETE CASCADE,
        kind        TEXT NOT NULL CHECK (kind IN ('forgot', 'remembered')),
        video_id    TEXT REFERENCES videos(id) ON DELETE SET NULL,
        lookup_id   TEXT REFERENCES user_lookups(id) ON DELETE SET NULL,
        created_at  TEXT NOT NULL DEFAULT ${NOW}
      )`,
      `CREATE INDEX idx_user_sense_events_sense ON user_sense_events(user_id, sense_id, created_at)`,
    ],
  },
  {
    version: 7,
    name: 'where a familiarity event happened',
    // The words the learner had selected ([{"s", "w"}, ...], JSON), with video_id: the place to
    // go back to, and what "add as example" saves.
    statements: [`ALTER TABLE user_sense_events ADD COLUMN tokens TEXT`],
  },
  {
    version: 8,
    name: 'playback progress in the database',
    // Progress used to live in the browser (localStorage). `last_position` is where to resume,
    // `watched_at` when it was last saved (the home page sorts by it), `duration` the player's
    // (some videos have none), `completed` the hand-set "finished" mark.
    statements: [
      `ALTER TABLE user_progress ADD COLUMN watched_at TEXT`,
      `ALTER TABLE user_progress ADD COLUMN duration REAL`,
      `CREATE INDEX idx_user_progress_watched ON user_progress(user_id, watched_at)`,
    ],
  },
  {
    version: 9,
    name: 'familiarity events follow their example to another sense',
    // An event made with "add as example" belongs to that lookup. When the lookup moves to another
    // sense (changed by hand, or by a re-query), the event moves too, before the old sense may be
    // deleted as empty (which would delete the event with it).
    statements: [
      `CREATE TRIGGER user_lookups_sense_moved
       AFTER UPDATE OF sense_id ON user_lookups
       WHEN NEW.sense_id IS NOT NULL AND NEW.sense_id IS NOT OLD.sense_id
       BEGIN
         UPDATE user_sense_events SET sense_id = NEW.sense_id WHERE lookup_id = NEW.id;
       END`,
    ],
  },
  {
    version: 10,
    name: 'daily quiz prompt',
    // The local date (YYYY-MM-DD) the quiz last popped up on the first play of the day.
    statements: [`ALTER TABLE users ADD COLUMN quiz_prompted_on TEXT`],
  },
  {
    version: 11,
    name: 'where a familiarity event came from',
    // 'hint': the looked-up-before hint while watching; 'quiz': an answer in the quiz.
    statements: [
      `ALTER TABLE user_sense_events ADD COLUMN source TEXT NOT NULL DEFAULT 'hint'
         CHECK (source IN ('hint', 'quiz'))`,
    ],
  },
  {
    version: 12,
    name: 'writing topics and versions',
    // A topic: an English title (unique per user, compared by `title_key`) and the learner's own
    // overview (usually Chinese). Versions are numbered drafts of it, all kept.
    statements: [
      `CREATE TABLE user_writing_topics (
        id          TEXT PRIMARY KEY,
        user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title       TEXT NOT NULL,
        title_key   TEXT NOT NULL,
        brief       TEXT NOT NULL DEFAULT '',
        created_at  TEXT NOT NULL DEFAULT ${NOW},
        updated_at  TEXT NOT NULL DEFAULT ${NOW},
        UNIQUE (user_id, title_key)
      )`,
      `CREATE TABLE user_writing_versions (
        id          TEXT PRIMARY KEY,
        topic_id    TEXT NOT NULL REFERENCES user_writing_topics(id) ON DELETE CASCADE,
        number      INTEGER NOT NULL,
        body        TEXT NOT NULL DEFAULT '',
        created_at  TEXT NOT NULL DEFAULT ${NOW},
        updated_at  TEXT NOT NULL DEFAULT ${NOW},
        UNIQUE (topic_id, number)
      )`,
    ],
  },
  {
    version: 13,
    name: 'word bank of a writing version',
    // JSON { generatedAt, items: [{ expression, definition, meaning, hint, senseId }] } or NULL.
    statements: [`ALTER TABLE user_writing_versions ADD COLUMN word_bank TEXT`],
  },
  {
    version: 14,
    name: 'familiarity from writing, and the AI revision of a version',
    // Events gain two kinds from writing: "used" (the learner wrote the sense themselves) and
    // "used_hinted" (they used it from the version's word bank), with source 'writing' and the
    // version they belong to. The CHECKs can only change by rebuilding the table; every event is
    // copied as it is. The trigger of migration 9 is dropped and made again around the rebuild.
    // A version keeps its last AI revision (JSON) and whether it started as a copy of the last.
    statements: [
      `DROP TRIGGER user_lookups_sense_moved`,
      `CREATE TABLE user_sense_events_new (
        id                  TEXT PRIMARY KEY,
        user_id             TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sense_id            TEXT NOT NULL REFERENCES user_senses(id) ON DELETE CASCADE,
        kind                TEXT NOT NULL
                            CHECK (kind IN ('forgot', 'remembered', 'used', 'used_hinted')),
        video_id            TEXT REFERENCES videos(id) ON DELETE SET NULL,
        lookup_id           TEXT REFERENCES user_lookups(id) ON DELETE SET NULL,
        created_at          TEXT NOT NULL DEFAULT ${NOW},
        tokens              TEXT,
        source              TEXT NOT NULL DEFAULT 'hint'
                            CHECK (source IN ('hint', 'quiz', 'writing')),
        writing_version_id  TEXT REFERENCES user_writing_versions(id) ON DELETE CASCADE
      )`,
      `INSERT INTO user_sense_events_new
         (id, user_id, sense_id, kind, video_id, lookup_id, created_at, tokens, source)
       SELECT id, user_id, sense_id, kind, video_id, lookup_id, created_at, tokens, source
       FROM user_sense_events`,
      `DROP TABLE user_sense_events`,
      `ALTER TABLE user_sense_events_new RENAME TO user_sense_events`,
      `CREATE INDEX idx_user_sense_events_sense ON user_sense_events(user_id, sense_id, created_at)`,
      `CREATE INDEX idx_user_sense_events_writing ON user_sense_events(writing_version_id)`,
      `CREATE TRIGGER user_lookups_sense_moved
       AFTER UPDATE OF sense_id ON user_lookups
       WHEN NEW.sense_id IS NOT NULL AND NEW.sense_id IS NOT OLD.sense_id
       BEGIN
         UPDATE user_sense_events SET sense_id = NEW.sense_id WHERE lookup_id = NEW.id;
       END`,
      `ALTER TABLE user_writing_versions ADD COLUMN revision TEXT`,
      `ALTER TABLE user_writing_versions ADD COLUMN copied INTEGER NOT NULL DEFAULT 0`,
    ],
  },
];
