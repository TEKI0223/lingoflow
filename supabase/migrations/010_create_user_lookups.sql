-- Word/phrase lookups made from subtitles (cinema mode), one row per occurrence.
--
-- Additive only: existing user_vocabulary rows keep working for CC/Scribe mode.
-- user_vocabulary becomes the per-user lexeme list (one row per canonical form);
-- user_lookups records every place a lexeme was looked up, with its own
-- context-specific explanation, so meanings from different videos never overwrite
-- each other.

ALTER TABLE user_vocabulary
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'word'
    CHECK (kind IN ('word', 'phrase', 'phrasal_verb', 'idiom')),
  ADD COLUMN IF NOT EXISTS components TEXT[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN user_vocabulary.kind IS
  'word | phrase | phrasal_verb | idiom';
COMMENT ON COLUMN user_vocabulary.components IS
  'Lemmas of the words making up a multi-word expression, e.g. {run,out,of}. Lets a word''s card list the expressions that contain it.';

CREATE INDEX IF NOT EXISTS idx_user_vocabulary_components
  ON user_vocabulary USING GIN (components);

CREATE TABLE user_lookups (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  video_id        UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  transcript_id   UUID REFERENCES transcripts(id) ON DELETE SET NULL,
  vocabulary_id   UUID REFERENCES user_vocabulary(id) ON DELETE SET NULL,

  -- What was selected and where.
  selected_text   TEXT NOT NULL,
  tokens          JSONB NOT NULL,          -- [{"s": segIdx, "w": wordIdx, "t": "token"}, ...]
  start_time      DOUBLE PRECISION NOT NULL,
  end_time        DOUBLE PRECISION NOT NULL,
  sentence        TEXT NOT NULL,
  context_before  TEXT,
  context_after   TEXT,

  -- The explanation for this occurrence.
  canonical_form  TEXT NOT NULL,
  kind            TEXT NOT NULL DEFAULT 'word'
    CHECK (kind IN ('word', 'phrase', 'phrasal_verb', 'idiom')),
  part_of_speech  TEXT,
  explanation     TEXT NOT NULL,
  usage_note      TEXT,
  components      TEXT[] NOT NULL DEFAULT '{}',

  model           TEXT,
  locale          TEXT NOT NULL DEFAULT 'zh',
  user_edited     BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE user_lookups IS
  'Each AI lookup of a word/expression at a specific place in a video, with its context-specific explanation.';
COMMENT ON COLUMN user_lookups.tokens IS
  'Selected word positions: segment index, index among non-whitespace tokens, and token text (used to re-locate after transcript changes).';
COMMENT ON COLUMN user_lookups.user_edited IS
  'True once the user edited this lookup by hand; AI results must not overwrite it.';

CREATE INDEX idx_user_lookups_user_video ON user_lookups(user_id, video_id, start_time);
CREATE INDEX idx_user_lookups_vocabulary ON user_lookups(vocabulary_id);

ALTER TABLE user_lookups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can CRUD own lookups"
  ON user_lookups FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
