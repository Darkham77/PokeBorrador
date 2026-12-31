-- Migration: 20261230180000_pokemon_league_v2.sql
-- Description: Extend hall_of_fame for modes, mutators, turns, MVP, full serialized teams, and ghost challenger RPC.

ALTER TABLE public.hall_of_fame
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'classic'
    CHECK (mode IN ('classic', 'title_defense', 'draft')),
  ADD COLUMN IF NOT EXISTS mutators JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS turns_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mvp_species_id TEXT,
  ADD COLUMN IF NOT EXISTS serialized_team JSONB;

DROP FUNCTION IF EXISTS public.record_hall_of_fame(TEXT, JSONB);

CREATE OR REPLACE FUNCTION public.record_hall_of_fame(
  p_tier TEXT,
  p_team_data JSONB,
  p_mode TEXT DEFAULT 'classic',
  p_mutators JSONB DEFAULT '[]'::jsonb,
  p_turns_count INTEGER DEFAULT 0,
  p_mvp_species_id TEXT DEFAULT NULL,
  p_serialized_team JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_mode TEXT := COALESCE(p_mode, 'classic');
  v_trainer_name TEXT;
  v_run_number INTEGER;
  v_id TEXT := gen_random_uuid()::TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No autenticado.');
  END IF;

  IF p_tier NOT IN ('initial', 'rematch', 'free') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Tier inválido.');
  END IF;

  IF v_mode NOT IN ('classic', 'title_defense', 'draft') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Modo inválido.');
  END IF;

  IF p_team_data IS NULL OR jsonb_typeof(p_team_data) <> 'array'
     OR jsonb_array_length(p_team_data) < 1 OR jsonb_array_length(p_team_data) > 6 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'team_data inválido.');
  END IF;

  IF octet_length(p_team_data::text) > 8192
     OR (p_serialized_team IS NOT NULL AND octet_length(p_serialized_team::text) > 65536) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'team_data demasiado grande.');
  END IF;

  SELECT COALESCE(username, 'Entrenador')
    INTO v_trainer_name
    FROM public.profiles
   WHERE id = v_user_id;

  SELECT COALESCE(MAX(run_number), 0) + 1
    INTO v_run_number
    FROM public.hall_of_fame
   WHERE user_id = v_user_id;

  INSERT INTO public.hall_of_fame (
    id, user_id, trainer_name, tier, mode, mutators, turns_count,
    mvp_species_id, run_number, team_data, serialized_team, inducted_at
  ) VALUES (
    v_id, v_user_id, COALESCE(v_trainer_name, 'Entrenador'), p_tier, v_mode,
    COALESCE(p_mutators, '[]'::jsonb), GREATEST(0, COALESCE(p_turns_count, 0)),
    p_mvp_species_id, v_run_number, p_team_data, p_serialized_team, NOW()
  );

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'run_number', v_run_number);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_league_ghost_challengers(
  p_limit INTEGER DEFAULT 10
)
RETURNS TABLE (
  id TEXT,
  trainer_name TEXT,
  mode TEXT,
  serialized_team JSONB,
  inducted_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT h.id, h.trainer_name, h.mode, h.serialized_team, h.inducted_at
  FROM public.hall_of_fame h
  WHERE h.serialized_team IS NOT NULL
    AND (auth.uid() IS NULL OR h.user_id <> auth.uid())
  ORDER BY h.inducted_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 20);
$$;

REVOKE ALL ON FUNCTION public.record_hall_of_fame(TEXT, JSONB, TEXT, JSONB, INTEGER, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_hall_of_fame(TEXT, JSONB, TEXT, JSONB, INTEGER, TEXT, JSONB) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_league_ghost_challengers(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_league_ghost_challengers(INTEGER) TO authenticated, service_role;

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261230180000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
