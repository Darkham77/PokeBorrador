-- Migration: 20261224001000_harden_war_points_rpc.sql
-- Description: Server-authoritative war points hardening: atomic daily cap table,
--              replace vulnerable add_war_points in-place, add atomic claim_guardian
--              (exempt from 300 PT map cap), reset_my_war_points_for_faction_change,
--              and revoke direct client writes on war ledger tables.

CREATE TABLE IF NOT EXISTS public.war_user_daily_cap (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  map_id TEXT NOT NULL,
  cap_date TEXT NOT NULL,
  points_earned INTEGER NOT NULL DEFAULT 0 CHECK (points_earned >= 0 AND points_earned <= 300),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, map_id, cap_date)
);

ALTER TABLE public.war_user_daily_cap ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read own war daily cap" ON public.war_user_daily_cap;
CREATE POLICY "Read own war daily cap"
  ON public.war_user_daily_cap FOR SELECT
  USING ((select auth.uid()) = user_id);

GRANT SELECT ON public.war_user_daily_cap TO authenticated, service_role;
REVOKE INSERT, UPDATE, DELETE ON public.war_user_daily_cap FROM PUBLIC, anon, authenticated;

-- Ensure unique (user_id, spawn_id) for non-null global guardian claims
CREATE UNIQUE INDEX IF NOT EXISTS idx_guardian_captures_unique_user_spawn
  ON public.guardian_captures (user_id, spawn_id)
  WHERE spawn_id IS NOT NULL;

-- Ensure unique (user_id, map_id, week_id) for war_user_points upsert
CREATE UNIQUE INDEX IF NOT EXISTS idx_war_user_points_unique_user_map_week
  ON public.war_user_points (user_id, map_id, week_id);

-- Revoke direct client writes on war ledger tables (writes flow strictly through SECURITY DEFINER RPCs)
DROP POLICY IF EXISTS "Upsert autenticado" ON public.war_points;
DROP POLICY IF EXISTS "Update autenticado" ON public.war_points;
REVOKE INSERT, UPDATE, DELETE ON public.war_points FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Modificación de propio puntos de guerra de usuario" ON public.war_user_points;
REVOKE INSERT, UPDATE, DELETE ON public.war_user_points FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Insert autenticado" ON public.guardian_captures;
REVOKE INSERT, UPDATE, DELETE ON public.guardian_captures FROM PUBLIC, anon, authenticated;

-- Remove vulnerable legacy signature accepting raw client p_points / p_faction
DO $$
BEGIN
  IF to_regprocedure('public.add_war_points(text,text,text,integer)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.add_war_points(TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.add_war_points(TEXT, TEXT, TEXT, INTEGER);

-- Canonical server-side add_war_points (replaces legacy signature in-place)
CREATE OR REPLACE FUNCTION public.add_war_points(
  p_map_id TEXT,
  p_event_type TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID;
  v_faction TEXT;
  v_local_now TIMESTAMP;
  v_isodow INT;
  v_today TEXT;
  v_week_id TEXT;
  v_raw_points INT;
  v_prev_points INT;
  v_new_points INT;
  v_added INT;
  v_daily_cap CONSTANT INT := 300;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.';
  END IF;

  IF p_map_id IS NULL OR length(trim(p_map_id)) = 0 OR p_map_id IN ('indigo_plateau', 'safari_zone', 'stadium') THEN
    RETURN jsonb_build_object('success', false, 'points_added', 0, 'daily_remaining', 0, 'reason', 'invalid_map');
  END IF;

  v_local_now := NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_isodow := EXTRACT(ISODOW FROM v_local_now)::INT;
  IF v_isodow < 1 OR v_isodow > 5 THEN
    RETURN jsonb_build_object('success', false, 'points_added', 0, 'daily_remaining', 0, 'reason', 'not_dispute_phase');
  END IF;

  v_today := to_char(v_local_now, 'YYYY-MM-DD');
  v_week_id := to_char(v_local_now, 'IYYY-"W"IW');

  SELECT wf.faction INTO v_faction
  FROM public.war_factions wf
  WHERE wf.user_id = v_user_id
  LIMIT 1;

  IF v_faction IS NULL OR v_faction NOT IN ('union', 'poder') THEN
    RETURN jsonb_build_object('success', false, 'points_added', 0, 'daily_remaining', 0, 'reason', 'no_faction');
  END IF;

  v_raw_points := CASE p_event_type
    WHEN 'SHINY_CAPTURE' THEN 40
    WHEN 'TRAINER_WIN' THEN 8
    WHEN 'CAPTURE' THEN 5
    WHEN 'FISHING' THEN 4
    WHEN 'WILD_WIN' THEN 1
    ELSE 0
  END;

  IF v_raw_points <= 0 THEN
    RETURN jsonb_build_object('success', false, 'points_added', 0, 'daily_remaining', 0, 'reason', 'invalid_event_type');
  END IF;

  INSERT INTO public.war_user_daily_cap (user_id, map_id, cap_date, points_earned, updated_at)
  VALUES (v_user_id, p_map_id, v_today, 0, NOW())
  ON CONFLICT (user_id, map_id, cap_date) DO NOTHING;

  SELECT points_earned INTO v_prev_points
  FROM public.war_user_daily_cap
  WHERE user_id = v_user_id AND map_id = p_map_id AND cap_date = v_today
  FOR UPDATE;

  v_new_points := LEAST(v_daily_cap, COALESCE(v_prev_points, 0) + v_raw_points);
  v_added := GREATEST(0, v_new_points - COALESCE(v_prev_points, 0));

  IF v_added <= 0 THEN
    RETURN jsonb_build_object('success', true, 'points_added', 0, 'daily_remaining', 0, 'reason', 'daily_cap_reached');
  END IF;

  UPDATE public.war_user_daily_cap
  SET points_earned = v_new_points, updated_at = NOW()
  WHERE user_id = v_user_id AND map_id = p_map_id AND cap_date = v_today;

  INSERT INTO public.war_points (week_id, map_id, faction, points, updated_at)
  VALUES (v_week_id, p_map_id, v_faction, v_added, NOW())
  ON CONFLICT (week_id, map_id, faction) DO UPDATE SET
    points = public.war_points.points + EXCLUDED.points,
    updated_at = NOW();

  INSERT INTO public.war_user_points (user_id, map_id, week_id, points, faction, updated_at)
  VALUES (v_user_id, p_map_id, v_week_id, v_added, v_faction, NOW())
  ON CONFLICT (user_id, map_id, week_id) DO UPDATE SET
    points = public.war_user_points.points + EXCLUDED.points,
    faction = EXCLUDED.faction,
    updated_at = NOW();

  RETURN jsonb_build_object(
    'success', true,
    'points_added', v_added,
    'daily_remaining', GREATEST(0, v_daily_cap - v_new_points)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.add_war_points(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_war_points(TEXT, TEXT) TO authenticated, service_role;

-- Atomic global guardian claim RPC (exempt from DAILY_MAP_CAP = 300)
CREATE OR REPLACE FUNCTION public.claim_guardian(
  p_spawn_id TEXT,
  p_is_defeat BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID;
  v_spawn public.guardian_spawns;
  v_faction TEXT;
  v_local_now TIMESTAMP;
  v_isodow INT;
  v_today TEXT;
  v_week_id TEXT;
  v_pts_awarded INT;
  v_inserted INT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.';
  END IF;

  SELECT * INTO v_spawn
  FROM public.guardian_spawns
  WHERE id = p_spawn_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'points_added', 0, 'reason', 'spawn_not_found');
  END IF;

  v_local_now := NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_isodow := EXTRACT(ISODOW FROM v_local_now)::INT;
  v_today := to_char(v_local_now, 'YYYY-MM-DD');
  v_week_id := to_char(v_local_now, 'IYYY-"W"IW');

  SELECT wf.faction INTO v_faction
  FROM public.war_factions wf
  WHERE wf.user_id = v_user_id
  LIMIT 1;

  IF p_is_defeat THEN
    v_pts_awarded := FLOOR(v_spawn.pts * 0.7)::INT;
  ELSE
    v_pts_awarded := v_spawn.pts;
  END IF;

  INSERT INTO public.guardian_captures (
    capture_date, map_id, user_id, winner_faction, pts_awarded, spawn_id
  )
  VALUES (
    v_today, v_spawn.map_id, v_user_id, v_faction, v_pts_awarded, v_spawn.id
  )
  ON CONFLICT DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN jsonb_build_object('success', false, 'points_added', 0, 'reason', 'already_claimed');
  END IF;

  IF v_faction IN ('union', 'poder') AND v_isodow BETWEEN 1 AND 5 AND v_pts_awarded > 0 THEN
    INSERT INTO public.war_points (week_id, map_id, faction, points, updated_at)
    VALUES (v_week_id, v_spawn.map_id, v_faction, v_pts_awarded, NOW())
    ON CONFLICT (week_id, map_id, faction) DO UPDATE SET
      points = public.war_points.points + EXCLUDED.points,
      updated_at = NOW();

    INSERT INTO public.war_user_points (user_id, map_id, week_id, points, faction, updated_at)
    VALUES (v_user_id, v_spawn.map_id, v_week_id, v_pts_awarded, v_faction, NOW())
    ON CONFLICT (user_id, map_id, week_id) DO UPDATE SET
      points = public.war_user_points.points + EXCLUDED.points,
      faction = EXCLUDED.faction,
      updated_at = NOW();

    RETURN jsonb_build_object('success', true, 'points_added', v_pts_awarded, 'map_id', v_spawn.map_id);
  END IF;

  RETURN jsonb_build_object('success', true, 'points_added', 0, 'map_id', v_spawn.map_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_guardian(TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_guardian(TEXT, BOOLEAN) TO authenticated, service_role;

-- Safe RPC for resetting current week points when switching factions
CREATE OR REPLACE FUNCTION public.reset_my_war_points_for_faction_change()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID;
  v_week_id TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.';
  END IF;
  v_week_id := to_char(NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires', 'IYYY-"W"IW');

  DELETE FROM public.war_user_points
  WHERE user_id = v_user_id AND week_id = v_week_id;

  RETURN TRUE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reset_my_war_points_for_faction_change() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_my_war_points_for_faction_change() TO authenticated, service_role;

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261224001000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
