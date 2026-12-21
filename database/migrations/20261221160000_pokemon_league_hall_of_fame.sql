-- Migration: 20261221160000_pokemon_league_hall_of_fame.sql
-- Description: Expansion Plan 02 — Kanto Pokémon League Hall of Fame table and RLS policies.

CREATE TABLE IF NOT EXISTS public.hall_of_fame (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  trainer_name TEXT NOT NULL,
  tier TEXT NOT NULL,
  run_number INTEGER NOT NULL DEFAULT 1,
  team_data JSONB NOT NULL,
  inducted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hall_of_fame_user_id
  ON public.hall_of_fame (user_id, inducted_at DESC);

ALTER TABLE public.hall_of_fame ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hall_of_fame_select_authenticated" ON public.hall_of_fame;
CREATE POLICY "hall_of_fame_select_authenticated"
  ON public.hall_of_fame FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "hall_of_fame_insert_own" ON public.hall_of_fame;
CREATE POLICY "hall_of_fame_insert_own"
  ON public.hall_of_fame FOR INSERT
  WITH CHECK (auth.uid() = user_id);

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261221160000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
