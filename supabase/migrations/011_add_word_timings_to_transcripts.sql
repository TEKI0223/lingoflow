-- Per-word timings for YouTube ASR captions, and a quality level for
-- transcripts re-cut into sentences from those timings.

-- Compact form: [[text, start_ms, end_ms], ...]. Only read when re-cutting.
ALTER TABLE transcripts
  ADD COLUMN IF NOT EXISTS words JSONB;

COMMENT ON COLUMN transcripts.words IS
  'Per-word timings from the YouTube ASR track as [text, start_ms, end_ms] arrays; NULL when unavailable.';

ALTER TABLE transcripts DROP CONSTRAINT IF EXISTS transcripts_quality_check;
ALTER TABLE transcripts
  ADD CONSTRAINT transcripts_quality_check
  CHECK (quality IN ('subtitle-raw', 'subtitle-aligned', 'subtitle-enhanced', 'audio-transcribed'));
