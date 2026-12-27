-- ============================================================================
-- Migration 053: Add weight_kg to player_wellness_checkins & player lookup indexes
-- ============================================================================

ALTER TABLE public.player_wellness_checkins
  ADD COLUMN IF NOT EXISTS weight_kg NUMERIC(5,2);

CREATE INDEX IF NOT EXISTS idx_player_wellness_checkins_player_date
  ON public.player_wellness_checkins (player_id, date DESC);

CREATE INDEX IF NOT EXISTS idx_rpe_entries_player_created
  ON public.rpe_entries (player_id, created_at DESC);
