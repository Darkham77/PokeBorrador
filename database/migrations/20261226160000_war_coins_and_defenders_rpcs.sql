-- Migration: 20261226160000_war_coins_and_defenders_rpcs.sql
-- Description: Corte B1 — Single SSoT war_coins (+ balance/remainder/daily cap),
--              trainer_public_profiles join, war_weekly_claims, war_defender_daily_rewards,
--              war_defender_battle_log, war_defenders slot constraints,
--              0-arg deterministic get_or_create_active_guardian(), and atomic war/defender/shop RPCs.

-- 1. war_coins SSoT table (handles fresh DBs and existing DBs missing new columns)
CREATE TABLE IF NOT EXISTS public.war_coins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  total_earned INTEGER NOT NULL DEFAULT 0,
  total_spent INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.war_coins
  ADD COLUMN IF NOT EXISTS balance INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS points_remainder INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_coins_date TEXT,
  ADD COLUMN IF NOT EXISTS daily_coins_earned INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.war_coins'::regclass AND conname = 'war_coins_balance_nonneg') THEN
    ALTER TABLE public.war_coins ADD CONSTRAINT war_coins_balance_nonneg CHECK (balance >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.war_coins'::regclass AND conname = 'war_coins_remainder_range') THEN
    ALTER TABLE public.war_coins ADD CONSTRAINT war_coins_remainder_range CHECK (points_remainder >= 0 AND points_remainder < 10);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.war_coins'::regclass AND conname = 'war_coins_daily_cap_range') THEN
    ALTER TABLE public.war_coins ADD CONSTRAINT war_coins_daily_cap_range CHECK (daily_coins_earned >= 0 AND daily_coins_earned <= 50);
  END IF;
END $$;

ALTER TABLE public.war_coins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Lectura propia monedas" ON public.war_coins;
DROP POLICY IF EXISTS "Upsert propio monedas" ON public.war_coins;
DROP POLICY IF EXISTS "Update propio monedas" ON public.war_coins;
CREATE POLICY "Lectura propia monedas" ON public.war_coins
  FOR SELECT USING ((select auth.uid()) = user_id);
GRANT SELECT ON public.war_coins TO authenticated, service_role;
REVOKE INSERT, UPDATE, DELETE ON public.war_coins FROM PUBLIC, anon, authenticated;

-- Backfill existing war_coins rows before inserting missing accounts from game_saves
UPDATE public.war_coins
SET balance = GREATEST(0, COALESCE(total_earned, 0) - COALESCE(total_spent, 0))
WHERE balance = 0 AND COALESCE(total_earned, 0) > COALESCE(total_spent, 0);

-- Safe backfill of war_coins balance from game_saves (capped conservatively, never overwrites existing rows)
INSERT INTO public.war_coins (user_id, balance, total_earned, total_spent, updated_at)
SELECT
  gs.user_id,
  LEAST(100000, GREATEST(0, CASE
    WHEN (public._safe_unwrap_jsonb(gs.save_data)->>'warCoins') ~ '^[0-9]+(\.[0-9]+)?$'
      THEN FLOOR((public._safe_unwrap_jsonb(gs.save_data)->>'warCoins')::numeric)::INT
    ELSE 0
  END)),
  LEAST(100000, GREATEST(0, CASE
    WHEN (public._safe_unwrap_jsonb(gs.save_data)->>'warCoins') ~ '^[0-9]+(\.[0-9]+)?$'
      THEN FLOOR((public._safe_unwrap_jsonb(gs.save_data)->>'warCoins')::numeric)::INT
    ELSE 0
  END)),
  0,
  NOW()
FROM public.game_saves gs
WHERE gs.user_id IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

-- Update trainer_public_profiles view to project war_coins from public.war_coins SSoT
CREATE OR REPLACE VIEW public.trainer_public_profiles
WITH (security_invoker = false) AS
SELECT
  p.id,
  p.username,
  p.trainer_level,
  p.player_class,
  p.faction,
  p.avatar_style,
  p.nick_style,
  p.gender,
  p.role,
  p.elo_rating,
  p.pvp_wins,
  p.pvp_losses,
  p.pvp_draws,
  p.badges,
  p.playtime,
  p.created_at,
  p.last_played_at,
  p.ranked_max_elo,
  p.class_level,
  p.box_count,
  p.longest_streak,
  p.shiny_count,
  p.max_damage,
  p.total_battles,
  p.trade_volume,
  p.capture_attempts,
  p.capture_successes,
  COALESCE((s.save_data->>'classXP')::INTEGER, 0) AS class_xp,
  COALESCE(jsonb_array_length(s.save_data->'pokedex'), 0) AS pokedex_caught,
  COALESCE(jsonb_array_length(s.save_data->'seenPokedex'), 0) AS pokedex_seen,
  COALESCE((s.save_data->'stats'->>'trainersDefeated')::INTEGER, 0) AS trainers_defeated,
  COALESCE((s.save_data->'stats'->>'wins')::INTEGER, 0) AS wild_wins,
  COALESCE(wc.balance, 0) AS war_coins,
  COALESCE(s.save_data->'defeatedGyms', '[]'::jsonb) AS defeated_gyms
FROM public.profiles p
LEFT JOIN public.game_saves s ON p.id = s.user_id
LEFT JOIN public.war_coins wc ON p.id = wc.user_id;

GRANT SELECT ON public.trainer_public_profiles TO anon, authenticated, service_role;

-- 2. Weekly claim ledger, defender daily cap, and attacker/defender dedup log
CREATE TABLE IF NOT EXISTS public.war_weekly_claims (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  week_id TEXT NOT NULL,
  claim_type TEXT NOT NULL CHECK (claim_type IN ('milestone', 'defenders')),
  coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, week_id, claim_type)
);
ALTER TABLE public.war_weekly_claims ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Read own war weekly claims" ON public.war_weekly_claims;
CREATE POLICY "Read own war weekly claims" ON public.war_weekly_claims
  FOR SELECT USING ((select auth.uid()) = user_id);
GRANT SELECT ON public.war_weekly_claims TO authenticated, service_role;
REVOKE INSERT, UPDATE, DELETE ON public.war_weekly_claims FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.war_defender_daily_rewards (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reward_date TEXT NOT NULL,
  wins_count INTEGER NOT NULL DEFAULT 0 CHECK (wins_count >= 0),
  coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0 AND coins_awarded <= 10),
  PRIMARY KEY (user_id, reward_date)
);
ALTER TABLE public.war_defender_daily_rewards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Read own defender daily rewards" ON public.war_defender_daily_rewards;
CREATE POLICY "Read own defender daily rewards" ON public.war_defender_daily_rewards
  FOR SELECT USING ((select auth.uid()) = user_id);
GRANT SELECT ON public.war_defender_daily_rewards TO authenticated, service_role;
REVOKE INSERT, UPDATE, DELETE ON public.war_defender_daily_rewards FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.war_defender_battle_log (
  attacker_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  defender_id TEXT NOT NULL,
  reward_date TEXT NOT NULL,
  attacker_won BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (attacker_id, defender_id, reward_date)
);
ALTER TABLE public.war_defender_battle_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Read own defender battle log" ON public.war_defender_battle_log;
CREATE POLICY "Read own defender battle log" ON public.war_defender_battle_log
  FOR SELECT USING ((select auth.uid()) = attacker_id);
GRANT SELECT ON public.war_defender_battle_log TO authenticated, service_role;
REVOKE INSERT, UPDATE, DELETE ON public.war_defender_battle_log FROM PUBLIC, anon, authenticated;

-- 3. war_defenders slot_index & constraints
ALTER TABLE public.war_defenders
  ADD COLUMN IF NOT EXISTS slot_index INTEGER NOT NULL DEFAULT 0;

DELETE FROM public.war_defenders a
USING public.war_defenders b
WHERE a.ctid > b.ctid
  AND a.user_id = b.user_id
  AND a.week_id = b.week_id
  AND a.pokemon_uid = b.pokemon_uid;

WITH numbered AS (
  SELECT ctid, ROW_NUMBER() OVER (PARTITION BY user_id, week_id, map_id ORDER BY created_at ASC, ctid ASC) - 1 AS new_slot
  FROM public.war_defenders
)
UPDATE public.war_defenders wd
SET slot_index = LEAST(2, GREATEST(0, n.new_slot::INT))
FROM numbered n
WHERE wd.ctid = n.ctid;

DELETE FROM public.war_defenders a
USING public.war_defenders b
WHERE a.ctid > b.ctid
  AND a.user_id = b.user_id
  AND a.week_id = b.week_id
  AND a.map_id = b.map_id
  AND a.slot_index = b.slot_index;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.war_defenders'::regclass AND conname = 'war_defenders_slot_range') THEN
    ALTER TABLE public.war_defenders ADD CONSTRAINT war_defenders_slot_range CHECK (slot_index >= 0 AND slot_index <= 2);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.war_defenders'::regclass AND conname = 'war_defenders_faction_check') THEN
    ALTER TABLE public.war_defenders ADD CONSTRAINT war_defenders_faction_check CHECK (faction IN ('union', 'poder'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.war_defenders'::regclass AND conname = 'war_defenders_wins_nonneg') THEN
    ALTER TABLE public.war_defenders ADD CONSTRAINT war_defenders_wins_nonneg CHECK (wins_count >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.war_defenders'::regclass AND conname = 'war_defenders_unique_poke_week') THEN
    ALTER TABLE public.war_defenders ADD CONSTRAINT war_defenders_unique_poke_week UNIQUE (user_id, week_id, pokemon_uid);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.war_defenders'::regclass AND conname = 'war_defenders_unique_slot') THEN
    ALTER TABLE public.war_defenders ADD CONSTRAINT war_defenders_unique_slot UNIQUE (user_id, week_id, map_id, slot_index);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.war_points'::regclass AND conname = 'war_points_nonneg') THEN
    ALTER TABLE public.war_points ADD CONSTRAINT war_points_nonneg CHECK (points >= 0);
  END IF;
END $$;

-- 4. Internal helper: credit war coins from territory points (shared 50 WC/day cap + 0..9 remainder)
CREATE OR REPLACE FUNCTION public._credit_war_coins_from_points(
  p_user_id UUID,
  p_today TEXT,
  p_points_added INT
)
RETURNS TABLE (coins_added INT, new_balance INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_row public.war_coins;
  v_total_pts INT;
  v_raw_coins INT;
  v_rem INT;
  v_daily_earned INT;
  v_grant INT;
BEGIN
  INSERT INTO public.war_coins (user_id, balance, total_earned, total_spent, points_remainder, daily_coins_date, daily_coins_earned, updated_at)
  VALUES (p_user_id, 0, 0, 0, 0, p_today, 0, NOW())
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row FROM public.war_coins WHERE user_id = p_user_id FOR UPDATE;

  IF v_row.daily_coins_date IS NULL OR p_today > v_row.daily_coins_date THEN
    v_daily_earned := 0;
  ELSE
    v_daily_earned := v_row.daily_coins_earned;
  END IF;

  v_total_pts := v_row.points_remainder + GREATEST(0, p_points_added);
  v_raw_coins := v_total_pts / 10;
  v_rem := v_total_pts % 10;
  v_grant := LEAST(GREATEST(0, 50 - v_daily_earned), v_raw_coins);

  UPDATE public.war_coins
  SET
    balance = balance + v_grant,
    total_earned = total_earned + v_grant,
    points_remainder = v_rem,
    daily_coins_date = GREATEST(COALESCE(v_row.daily_coins_date, p_today), p_today),
    daily_coins_earned = v_daily_earned + v_grant,
    updated_at = NOW()
  WHERE user_id = p_user_id
  RETURNING balance INTO new_balance;

  coins_added := v_grant;
  RETURN NEXT;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._credit_war_coins_from_points(UUID, TEXT, INT) FROM PUBLIC, anon, authenticated;

-- 5. Internal helper: deterministic positive bigint hash from md5
CREATE OR REPLACE FUNCTION public._det_hash_bigint(p_input TEXT)
RETURNS BIGINT
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_catalog
AS $$
  SELECT abs(('x' || substr(md5(p_input), 1, 15))::bit(60)::bigint);
$$;

REVOKE EXECUTE ON FUNCTION public._det_hash_bigint(TEXT) FROM PUBLIC, anon, authenticated;

-- 6. Drop vulnerable 10-arg guardian RPC & replace with 0-arg server-deterministic RPC (no anon!)
DO $$
BEGIN
  IF to_regprocedure('public.get_or_create_active_guardian(text,text,integer,text,text,text,integer,integer,text,text)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.get_or_create_active_guardian(TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, INTEGER, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.get_or_create_active_guardian(TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, INTEGER, INTEGER, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.get_or_create_active_guardian()
RETURNS public.guardian_spawns
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_local_now TIMESTAMP;
  v_spawn_date TEXT;
  v_slot_index INT;
  v_spawn_id TEXT;
  v_start_local TIMESTAMP;
  v_starts_at TIMESTAMPTZ;
  v_ends_at TIMESTAMPTZ;
  v_map_count INT;
  v_map_id TEXT;
  v_species_seed BIGINT;
  v_rarity_rand INT;
  v_tier TEXT;
  v_pool_count INT;
  v_pool_row RECORD;
  v_row public.guardian_spawns;
BEGIN
  IF auth.uid() IS NULL AND COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '') != 'service_role' THEN
    RAISE EXCEPTION 'No autenticado.' USING ERRCODE = '42501';
  END IF;

  v_local_now := NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_spawn_date := to_char(v_local_now, 'YYYY-MM-DD');
  v_slot_index := LEAST(11, GREATEST(0, FLOOR(EXTRACT(HOUR FROM v_local_now) / 2.0)::INT));
  v_spawn_id := v_spawn_date || '#' || v_slot_index::text;

  SELECT * INTO v_row FROM public.guardian_spawns WHERE id = v_spawn_id LIMIT 1;
  IF FOUND THEN
    RETURN v_row;
  END IF;

  v_start_local := (v_spawn_date::date + make_interval(hours => v_slot_index * 2));
  v_starts_at := v_start_local AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_ends_at := v_starts_at + INTERVAL '2 hours';

  SELECT COUNT(*)::INT INTO v_map_count FROM public.territory_eligible_maps;
  IF v_map_count = 0 THEN
    RAISE EXCEPTION 'territory_eligible_maps está vacía.';
  END IF;

  SELECT map_id INTO v_map_id
  FROM public.territory_eligible_maps
  ORDER BY sort_order ASC
  OFFSET (public._det_hash_bigint(v_spawn_id || '#map') % v_map_count)
  LIMIT 1;

  v_species_seed := public._det_hash_bigint(v_spawn_id || '#' || v_map_id);
  v_rarity_rand := (v_species_seed % 100)::INT;
  IF v_rarity_rand >= 90 THEN
    v_tier := 'elite';
  ELSIF v_rarity_rand >= 60 THEN
    v_tier := 'rare';
  ELSE
    v_tier := 'common';
  END IF;

  SELECT COUNT(*)::INT INTO v_pool_count FROM public.guardian_pool WHERE tier = v_tier;
  SELECT species_id, level, pts INTO v_pool_row
  FROM public.guardian_pool
  WHERE tier = v_tier
  ORDER BY slot_order ASC
  OFFSET (v_species_seed % v_pool_count)
  LIMIT 1;

  INSERT INTO public.guardian_spawns (
    id, spawn_date, slot_index, map_id, species_id, tier, level, pts, starts_at, ends_at
  )
  VALUES (
    v_spawn_id, v_spawn_date, v_slot_index, v_map_id, v_pool_row.species_id,
    v_tier, v_pool_row.level, v_pool_row.pts, v_starts_at::text, v_ends_at::text
  )
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_row FROM public.guardian_spawns WHERE id = v_spawn_id LIMIT 1;
  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_active_guardian() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_or_create_active_guardian() TO authenticated, service_role;

-- 7. Harden add_war_points (allowlist territory_eligible_maps + server-side war_coins cap)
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
  v_user_id UUID := auth.uid();
  v_faction TEXT;
  v_local_now TIMESTAMP;
  v_isodow INT;
  v_today TEXT;
  v_week_id TEXT;
  v_raw_points INT;
  v_prev_points INT;
  v_new_points INT;
  v_added INT;
  v_coins_res RECORD;
  v_daily_cap CONSTANT INT := 300;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.territory_eligible_maps WHERE map_id = p_map_id) THEN
    RETURN jsonb_build_object('success', false, 'points_added', 0, 'daily_remaining', 0, 'reason', 'invalid_map');
  END IF;

  v_local_now := NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_isodow := EXTRACT(ISODOW FROM v_local_now)::INT;
  IF v_isodow < 1 OR v_isodow > 5 THEN
    RETURN jsonb_build_object('success', false, 'points_added', 0, 'daily_remaining', 0, 'reason', 'not_dispute_phase');
  END IF;

  v_today := to_char(v_local_now, 'YYYY-MM-DD');
  v_week_id := to_char(v_local_now, 'IYYY-"W"IW');

  SELECT wf.faction INTO v_faction FROM public.war_factions wf WHERE wf.user_id = v_user_id LIMIT 1;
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

  IF v_prev_points >= v_daily_cap THEN
    RETURN jsonb_build_object('success', false, 'points_added', 0, 'daily_remaining', 0, 'reason', 'daily_cap_reached');
  END IF;

  v_new_points := LEAST(v_daily_cap, v_prev_points + v_raw_points);
  v_added := v_new_points - v_prev_points;

  UPDATE public.war_user_daily_cap
  SET points_earned = v_new_points, updated_at = NOW()
  WHERE user_id = v_user_id AND map_id = p_map_id AND cap_date = v_today;

  INSERT INTO public.war_user_points (user_id, map_id, week_id, points, faction, updated_at)
  VALUES (v_user_id, p_map_id, v_week_id, v_added, v_faction, NOW())
  ON CONFLICT (user_id, map_id, week_id) DO UPDATE SET
    points = public.war_user_points.points + EXCLUDED.points,
    faction = EXCLUDED.faction,
    updated_at = NOW();

  INSERT INTO public.war_points (week_id, map_id, faction, points, updated_at)
  VALUES (v_week_id, p_map_id, v_faction, v_added, NOW())
  ON CONFLICT (week_id, map_id, faction) DO UPDATE SET
    points = public.war_points.points + EXCLUDED.points,
    updated_at = NOW();

  SELECT * INTO v_coins_res FROM public._credit_war_coins_from_points(v_user_id, v_today, v_added);

  RETURN jsonb_build_object(
    'success', true,
    'points_added', v_added,
    'daily_remaining', v_daily_cap - v_new_points,
    'coins_added', COALESCE(v_coins_res.coins_added, 0),
    'balance', COALESCE(v_coins_res.new_balance, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.add_war_points(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_war_points(TEXT, TEXT) TO authenticated, service_role;

-- 8. Harden claim_guardian (active window + 10 min grace evaluated against spawn start date)
CREATE OR REPLACE FUNCTION public.claim_guardian(
  p_spawn_id TEXT,
  p_is_defeat BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_spawn public.guardian_spawns;
  v_starts_at TIMESTAMPTZ;
  v_ends_at TIMESTAMPTZ;
  v_spawn_local TIMESTAMP;
  v_isodow INT;
  v_week_id TEXT;
  v_faction TEXT;
  v_pts_awarded INT;
  v_inserted INT := 0;
  v_coins_res RECORD;
  v_coins_added INT := 0;
  v_balance INT := NULL;
  v_points_added INT := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_spawn FROM public.guardian_spawns WHERE id = p_spawn_id LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'points_added', 0, 'reason', 'spawn_not_found');
  END IF;

  v_starts_at := v_spawn.starts_at::timestamptz;
  v_ends_at := v_spawn.ends_at::timestamptz;
  IF NOW() < v_starts_at OR NOW() > (v_ends_at + INTERVAL '10 minutes') THEN
    RETURN jsonb_build_object('success', false, 'points_added', 0, 'reason', 'spawn_expired');
  END IF;

  v_spawn_local := v_starts_at AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_isodow := EXTRACT(ISODOW FROM v_spawn_local)::INT;
  v_week_id := to_char(v_spawn_local, 'IYYY-"W"IW');

  SELECT wf.faction INTO v_faction FROM public.war_factions wf WHERE wf.user_id = v_user_id LIMIT 1;
  v_pts_awarded := CASE WHEN p_is_defeat THEN FLOOR(v_spawn.pts * 0.7)::INT ELSE v_spawn.pts END;

  INSERT INTO public.guardian_captures (capture_date, map_id, user_id, winner_faction, pts_awarded, spawn_id)
  VALUES (v_spawn.spawn_date, v_spawn.map_id, v_user_id, v_faction, v_pts_awarded, v_spawn.id)
  ON CONFLICT (user_id, spawn_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    RETURN jsonb_build_object('success', false, 'points_added', 0, 'reason', 'already_claimed');
  END IF;

  IF v_faction IN ('union', 'poder') AND v_isodow BETWEEN 1 AND 5 AND v_pts_awarded > 0 THEN
    INSERT INTO public.war_user_points (user_id, map_id, week_id, points, faction, updated_at)
    VALUES (v_user_id, v_spawn.map_id, v_week_id, v_pts_awarded, v_faction, NOW())
    ON CONFLICT (user_id, map_id, week_id) DO UPDATE SET
      points = public.war_user_points.points + EXCLUDED.points,
      faction = EXCLUDED.faction,
      updated_at = NOW();

    INSERT INTO public.war_points (week_id, map_id, faction, points, updated_at)
    VALUES (v_week_id, v_spawn.map_id, v_faction, v_pts_awarded, NOW())
    ON CONFLICT (week_id, map_id, faction) DO UPDATE SET
      points = public.war_points.points + EXCLUDED.points,
      updated_at = NOW();

    SELECT * INTO v_coins_res FROM public._credit_war_coins_from_points(v_user_id, v_spawn.spawn_date, v_pts_awarded);
    v_coins_added := COALESCE(v_coins_res.coins_added, 0);
    v_balance := v_coins_res.new_balance;
    v_points_added := v_pts_awarded;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'points_added', v_points_added,
    'map_id', v_spawn.map_id,
    'coins_added', v_coins_added,
    'balance', v_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_guardian(TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_guardian(TEXT, BOOLEAN) TO authenticated, service_role;

-- 9. Internal helper: clear onDefense flag in save_data JSONB
CREATE OR REPLACE FUNCTION public._set_pokemon_on_defense(
  p_save JSONB,
  p_uids TEXT[],
  p_flag BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_save JSONB := p_save;
  v_arr JSONB;
BEGIN
  IF jsonb_typeof(v_save->'team') = 'array' THEN
    SELECT COALESCE(jsonb_agg(
      CASE WHEN jsonb_typeof(e) = 'object' AND (e->>'uid') = ANY(p_uids)
        THEN jsonb_set(e, '{onDefense}', to_jsonb(p_flag))
        ELSE e
      END
    ), '[]'::jsonb) INTO v_arr FROM jsonb_array_elements(v_save->'team') e;
    v_save := jsonb_set(v_save, '{team}', v_arr);
  END IF;

  IF jsonb_typeof(v_save->'box') = 'array' THEN
    SELECT COALESCE(jsonb_agg(
      CASE WHEN jsonb_typeof(e) = 'object' AND (e->>'uid') = ANY(p_uids)
        THEN jsonb_set(e, '{onDefense}', to_jsonb(p_flag))
        ELSE e
      END
    ), '[]'::jsonb) INTO v_arr FROM jsonb_array_elements(v_save->'box') e;
    v_save := jsonb_set(v_save, '{box}', v_arr);
  END IF;

  RETURN v_save;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._set_pokemon_on_defense(JSONB, TEXT[], BOOLEAN) FROM PUBLIC, anon, authenticated;

-- 10. Atomic change_player_faction RPC (deterministic lock order: game_saves -> war_factions -> war_user_points -> war_points -> war_defenders)
CREATE OR REPLACE FUNCTION public.change_player_faction(p_new_faction TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_save_row public.game_saves;
  v_save JSONB;
  v_curr_faction TEXT;
  v_money BIGINT;
  v_week_id TEXT;
  v_new_save_id UUID := gen_random_uuid();
  v_pt_rec RECORD;
  v_def_uids TEXT[];
  v_change_cost CONSTANT BIGINT := 25000;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;

  IF p_new_faction NOT IN ('union', 'poder') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Facción inválida.');
  END IF;

  v_week_id := to_char(NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires', 'IYYY-"W"IW');

  SELECT * INTO v_save_row FROM public.game_saves WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Guardado no encontrado.');
  END IF;
  v_save := public._safe_unwrap_jsonb(v_save_row.save_data);

  SELECT faction INTO v_curr_faction FROM public.war_factions WHERE user_id = v_user_id FOR UPDATE;
  IF v_curr_faction = p_new_faction THEN
    RETURN jsonb_build_object('ok', true, 'faction', v_curr_faction, 'money', COALESCE((v_save->>'money')::BIGINT, 0), 'last_save_id', v_save_row.last_save_id);
  END IF;

  v_money := COALESCE((v_save->>'money')::BIGINT, 0);
  IF v_curr_faction IS NOT NULL THEN
    IF v_money < v_change_cost THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Necesitás ₽25.000 para cambiar de facción.');
    END IF;
    v_money := v_money - v_change_cost;
    v_save := jsonb_set(v_save, '{money}', to_jsonb(v_money));
  END IF;

  v_save := jsonb_set(v_save, '{faction}', to_jsonb(p_new_faction));

  INSERT INTO public.war_factions (user_id, faction, created_at)
  VALUES (v_user_id, p_new_faction, NOW())
  ON CONFLICT (user_id) DO UPDATE SET faction = EXCLUDED.faction;

  IF v_curr_faction IS NOT NULL THEN
    -- Lock all user point rows first before updating war_points (matches add_war_points lock order)
    PERFORM 1
    FROM public.war_user_points
    WHERE user_id = v_user_id AND week_id = v_week_id
    ORDER BY map_id ASC
    FOR UPDATE;

    FOR v_pt_rec IN
      SELECT map_id, points, faction
      FROM public.war_user_points
      WHERE user_id = v_user_id AND week_id = v_week_id
      ORDER BY map_id ASC
    LOOP
      UPDATE public.war_points
      SET points = GREATEST(0, points - v_pt_rec.points), updated_at = NOW()
      WHERE week_id = v_week_id AND map_id = v_pt_rec.map_id AND faction = v_pt_rec.faction;
    END LOOP;

    DELETE FROM public.war_user_points WHERE user_id = v_user_id AND week_id = v_week_id;

    SELECT array_agg(pokemon_uid) INTO v_def_uids
    FROM public.war_defenders
    WHERE user_id = v_user_id AND week_id = v_week_id;

    IF v_def_uids IS NOT NULL THEN
      v_save := public._set_pokemon_on_defense(v_save, v_def_uids, false);
    END IF;

    DELETE FROM public.war_defenders WHERE user_id = v_user_id AND week_id = v_week_id;
  END IF;

  UPDATE public.game_saves
  SET save_data = v_save, last_save_id = v_new_save_id, updated_at = NOW()
  WHERE user_id = v_user_id;

  UPDATE public.profiles SET faction = p_new_faction WHERE id = v_user_id;

  RETURN jsonb_build_object('ok', true, 'faction', p_new_faction, 'money', v_money, 'last_save_id', v_new_save_id);
END;
$$;

REVOKE ALL ON FUNCTION public.change_player_faction(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_player_faction(TEXT) TO authenticated, service_role;

-- 11. Internal week settlement helper + claim_weekly_war_rewards
CREATE OR REPLACE FUNCTION public._ensure_war_week_resolved(p_week_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_local_now TIMESTAMP := NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_curr_week TEXT := to_char(v_local_now, 'IYYY-"W"IW');
  v_isodow INT := EXTRACT(ISODOW FROM v_local_now)::INT;
BEGIN
  IF p_week_id > v_curr_week THEN
    RETURN;
  END IF;
  IF p_week_id = v_curr_week AND v_isodow BETWEEN 1 AND 5 THEN
    RETURN;
  END IF;

  INSERT INTO public.war_dominance (week_id, map_id, winner_faction, union_points, poder_points, resolved_at)
  SELECT
    p_week_id,
    wp.map_id,
    CASE
      WHEN SUM(CASE WHEN wp.faction = 'union' THEN wp.points ELSE 0 END) > SUM(CASE WHEN wp.faction = 'poder' THEN wp.points ELSE 0 END) THEN 'union'
      WHEN SUM(CASE WHEN wp.faction = 'poder' THEN wp.points ELSE 0 END) > SUM(CASE WHEN wp.faction = 'union' THEN wp.points ELSE 0 END) THEN 'poder'
      ELSE 'tie'
    END,
    SUM(CASE WHEN wp.faction = 'union' THEN wp.points ELSE 0 END)::INT,
    SUM(CASE WHEN wp.faction = 'poder' THEN wp.points ELSE 0 END)::INT,
    NOW()
  FROM public.war_points wp
  WHERE wp.week_id = p_week_id
  GROUP BY wp.map_id
  ON CONFLICT (week_id, map_id) DO NOTHING;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._ensure_war_week_resolved(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_weekly_war_rewards(p_week_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_curr_week TEXT := to_char(NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires', 'IYYY-"W"IW');
  v_user_pts INT := 0;
  v_user_faction TEXT;
  v_milestone_coins INT := 0;
  v_victory_bonus INT := 0;
  v_union_wins INT := 0;
  v_poder_wins INT := 0;
  v_def_wins INT := 0;
  v_def_coins INT := 0;
  v_total_granted INT := 0;
  v_ins INT := 0;
  v_balance INT := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;
  IF p_week_id IS NULL OR p_week_id >= v_curr_week THEN
    RETURN jsonb_build_object('ok', false, 'error', 'La semana aún no terminó.');
  END IF;

  PERFORM public._ensure_war_week_resolved(p_week_id);

  INSERT INTO public.war_coins (user_id, balance, total_earned, total_spent, updated_at)
  VALUES (v_user_id, 0, 0, 0, NOW())
  ON CONFLICT (user_id) DO NOTHING;

  -- 1. Milestone + Victory bonus (uses the faction recorded on war_user_points for that week)
  SELECT COALESCE(SUM(points), 0)::INT, MAX(faction)
  INTO v_user_pts, v_user_faction
  FROM public.war_user_points
  WHERE user_id = v_user_id AND week_id = p_week_id;

  IF v_user_pts > 0 THEN
    v_milestone_coins := CASE
      WHEN v_user_pts >= 1501 THEN 150
      WHEN v_user_pts >= 501 THEN 75
      WHEN v_user_pts >= 101 THEN 35
      ELSE 10
    END;

    SELECT
      COALESCE(SUM(CASE WHEN winner_faction = 'union' THEN 1 ELSE 0 END), 0)::INT,
      COALESCE(SUM(CASE WHEN winner_faction = 'poder' THEN 1 ELSE 0 END), 0)::INT
    INTO v_union_wins, v_poder_wins
    FROM public.war_dominance
    WHERE week_id = p_week_id;

    IF (v_user_faction = 'union' AND v_union_wins > v_poder_wins)
       OR (v_user_faction = 'poder' AND v_poder_wins > v_union_wins) THEN
      v_victory_bonus := 50;
    END IF;

    INSERT INTO public.war_weekly_claims (user_id, week_id, claim_type, coins_awarded, claimed_at)
    VALUES (v_user_id, p_week_id, 'milestone', v_milestone_coins + v_victory_bonus, NOW())
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_ins = ROW_COUNT;
    IF v_ins > 0 THEN
      v_total_granted := v_total_granted + v_milestone_coins + v_victory_bonus;
    END IF;
  END IF;

  -- 2. Defense wins bonus (min(100, SUM(wins_count) * 10))
  SELECT COALESCE(SUM(wins_count), 0)::INT INTO v_def_wins
  FROM public.war_defenders
  WHERE user_id = v_user_id AND week_id = p_week_id;

  IF v_def_wins > 0 THEN
    v_def_coins := LEAST(100, v_def_wins * 10);
    INSERT INTO public.war_weekly_claims (user_id, week_id, claim_type, coins_awarded, claimed_at)
    VALUES (v_user_id, p_week_id, 'defenders', v_def_coins, NOW())
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_ins = ROW_COUNT;
    IF v_ins > 0 THEN
      v_total_granted := v_total_granted + v_def_coins;
    END IF;
  END IF;

  UPDATE public.war_coins
  SET balance = balance + v_total_granted, total_earned = total_earned + v_total_granted, updated_at = NOW()
  WHERE user_id = v_user_id
  RETURNING balance INTO v_balance;

  RETURN jsonb_build_object(
    'ok', true,
    'milestone_coins', v_milestone_coins,
    'victory_bonus', v_victory_bonus,
    'defender_coins', v_def_coins,
    'coins_added', v_total_granted,
    'balance', v_balance
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_weekly_war_rewards(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_weekly_war_rewards(TEXT) TO authenticated, service_role;

-- 12. War Defenders RPCs: assign_war_defender, remove_war_defender, resolve_war_defender_battle
CREATE OR REPLACE FUNCTION public.assign_war_defender(
  p_map_id TEXT,
  p_pokemon_uid TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_local_now TIMESTAMP := NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_isodow INT := EXTRACT(ISODOW FROM v_local_now)::INT;
  v_week_id TEXT := to_char(v_local_now, 'IYYY-"W"IW');
  v_faction TEXT;
  v_winner TEXT;
  v_user_pts INT := 0;
  v_allowed_slots INT := 0;
  v_used_slots INT := 0;
  v_next_slot INT;
  v_save_row public.game_saves;
  v_save JSONB;
  v_poke JSONB;
  v_living_free INT := 0;
  v_in_team BOOLEAN := false;
  v_new_save_id UUID := gen_random_uuid();
  v_def_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;
  IF v_isodow BETWEEN 1 AND 5 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Solo podés asignar defensores durante el fin de semana de Dominancia.');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.territory_eligible_maps WHERE map_id = p_map_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ruta no válida.');
  END IF;

  PERFORM public._ensure_war_week_resolved(v_week_id);

  SELECT faction INTO v_faction FROM public.war_factions WHERE user_id = v_user_id LIMIT 1;
  SELECT winner_faction INTO v_winner FROM public.war_dominance WHERE week_id = v_week_id AND map_id = p_map_id LIMIT 1;
  IF v_faction IS NULL OR v_winner IS NULL OR v_winner != v_faction THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Tu facción no domina esta ruta.');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('def:' || v_user_id::text || ':' || v_week_id || ':' || p_map_id));

  SELECT COALESCE(points, 0)::INT INTO v_user_pts
  FROM public.war_user_points
  WHERE user_id = v_user_id AND week_id = v_week_id AND map_id = p_map_id;

  v_allowed_slots :=
    (CASE WHEN v_user_pts >= 75 THEN 1 ELSE 0 END) +
    (CASE WHEN v_user_pts >= 225 THEN 1 ELSE 0 END) +
    (CASE WHEN v_user_pts >= 450 THEN 1 ELSE 0 END);

  SELECT COUNT(*)::INT INTO v_used_slots
  FROM public.war_defenders
  WHERE user_id = v_user_id AND week_id = v_week_id AND map_id = p_map_id;

  IF v_used_slots >= v_allowed_slots THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No tenés slots disponibles en esta ruta.');
  END IF;

  SELECT s INTO v_next_slot
  FROM generate_series(0, 2) s
  WHERE NOT EXISTS (
    SELECT 1 FROM public.war_defenders
    WHERE user_id = v_user_id AND week_id = v_week_id AND map_id = p_map_id AND slot_index = s
  )
  ORDER BY s ASC
  LIMIT 1;

  SELECT * INTO v_save_row FROM public.game_saves WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Guardado no encontrado.');
  END IF;
  v_save := public._safe_unwrap_jsonb(v_save_row.save_data);

  SELECT e INTO v_poke FROM jsonb_array_elements(COALESCE(v_save->'team', '[]'::jsonb)) e
  WHERE jsonb_typeof(e) = 'object' AND e->>'uid' = p_pokemon_uid LIMIT 1;

  IF v_poke IS NOT NULL THEN
    v_in_team := true;
    SELECT COUNT(*)::INT INTO v_living_free
    FROM jsonb_array_elements(COALESCE(v_save->'team', '[]'::jsonb)) e
    WHERE jsonb_typeof(e) = 'object'
      AND e->>'uid' != p_pokemon_uid
      AND COALESCE((e->>'hp')::numeric, 0) > 0
      AND COALESCE((e->>'isEgg')::boolean, false) = false
      AND COALESCE((e->>'isIllegal')::boolean, false) = false
      AND COALESCE((e->>'onMission')::boolean, false) = false
      AND COALESCE((e->>'onEvent')::boolean, false) = false
      AND COALESCE((e->>'onDefense')::boolean, false) = false
      AND COALESCE((e->>'inDaycare')::boolean, false) = false;
    IF v_living_free < 1 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Debés conservar al menos 1 Pokémon activo en tu equipo.');
    END IF;
  ELSE
    SELECT e INTO v_poke FROM jsonb_array_elements(COALESCE(v_save->'box', '[]'::jsonb)) e
    WHERE jsonb_typeof(e) = 'object' AND e->>'uid' = p_pokemon_uid LIMIT 1;
  END IF;

  IF v_poke IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Pokémon no encontrado en tu cuenta.');
  END IF;

  IF COALESCE((v_poke->>'hp')::numeric, 0) <= 0
     OR COALESCE((v_poke->>'isEgg')::boolean, false)
     OR COALESCE((v_poke->>'isIllegal')::boolean, false)
     OR COALESCE((v_poke->>'onMission')::boolean, false)
     OR COALESCE((v_poke->>'onEvent')::boolean, false)
     OR COALESCE((v_poke->>'inDaycare')::boolean, false)
     OR COALESCE((v_poke->>'onDefense')::boolean, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Este Pokémon no está disponible para defender.');
  END IF;

  v_poke := jsonb_set(v_poke, '{onDefense}', 'true'::jsonb);
  INSERT INTO public.war_defenders (user_id, map_id, faction, pokemon_uid, pokemon_data, wins_count, week_id, slot_index, created_at)
  VALUES (v_user_id, p_map_id, v_faction, p_pokemon_uid, v_poke, 0, v_week_id, v_next_slot, NOW())
  RETURNING id INTO v_def_id;

  v_save := public._set_pokemon_on_defense(v_save, ARRAY[p_pokemon_uid], true);
  UPDATE public.game_saves SET save_data = v_save, last_save_id = v_new_save_id, updated_at = NOW()
  WHERE user_id = v_user_id;

  RETURN jsonb_build_object('ok', true, 'defender_id', v_def_id::text, 'slot_index', v_next_slot, 'last_save_id', v_new_save_id);
END;
$$;

REVOKE ALL ON FUNCTION public.assign_war_defender(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_war_defender(TEXT, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.remove_war_defender(
  p_map_id TEXT,
  p_pokemon_uid TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_week_id TEXT := to_char(NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires', 'IYYY-"W"IW');
  v_save_row public.game_saves;
  v_save JSONB;
  v_deleted INT := 0;
  v_new_save_id UUID := gen_random_uuid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.war_defenders
  WHERE user_id = v_user_id AND week_id = v_week_id AND map_id = p_map_id AND pokemon_uid = p_pokemon_uid;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  IF v_deleted = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Defensor no encontrado.');
  END IF;

  SELECT * INTO v_save_row FROM public.game_saves WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true, 'last_save_id', NULL);
  END IF;
  v_save := public._set_pokemon_on_defense(public._safe_unwrap_jsonb(v_save_row.save_data), ARRAY[p_pokemon_uid], false);
  UPDATE public.game_saves SET save_data = v_save, last_save_id = v_new_save_id, updated_at = NOW()
  WHERE user_id = v_user_id;

  RETURN jsonb_build_object('ok', true, 'last_save_id', v_new_save_id);
END;
$$;

REVOKE ALL ON FUNCTION public.remove_war_defender(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_war_defender(TEXT, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.resolve_war_defender_battle(
  p_defender_id TEXT,
  p_attacker_won BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_attacker_id UUID := auth.uid();
  v_local_now TIMESTAMP := NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_isodow INT := EXTRACT(ISODOW FROM v_local_now)::INT;
  v_today TEXT := to_char(v_local_now, 'YYYY-MM-DD');
  v_week_id TEXT := to_char(v_local_now, 'IYYY-"W"IW');
  v_defender public.war_defenders;
  v_attacker_faction TEXT;
  v_log_ins INT := 0;
  v_coins_added INT := 0;
  v_balance INT := NULL;
  v_daily_coins INT := 0;
BEGIN
  IF v_attacker_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;
  IF v_isodow BETWEEN 1 AND 5 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Los defensores solo se enfrentan los fines de semana.');
  END IF;
  IF p_defender_id !~ '^[0-9a-fA-F-]{36}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ID de defensor inválido.');
  END IF;

  SELECT * INTO v_defender FROM public.war_defenders WHERE id = p_defender_id::uuid FOR UPDATE;
  IF NOT FOUND OR v_defender.week_id != v_week_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Defensor no vigente.');
  END IF;
  IF v_defender.user_id = v_attacker_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No podés enfrentar a tu propio defensor.');
  END IF;

  SELECT faction INTO v_attacker_faction FROM public.war_factions WHERE user_id = v_attacker_id LIMIT 1;
  IF v_attacker_faction IS NULL OR v_attacker_faction = v_defender.faction THEN
    RETURN jsonb_build_object('ok', false, 'error', 'El defensor pertenece a tu facción.');
  END IF;

  INSERT INTO public.war_defender_battle_log (attacker_id, defender_id, reward_date, attacker_won, created_at)
  VALUES (v_attacker_id, p_defender_id, v_today, p_attacker_won, NOW())
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_log_ins = ROW_COUNT;

  IF v_log_ins = 0 THEN
    RETURN jsonb_build_object('ok', true, 'deduplicated', true, 'coins_added', 0);
  END IF;

  IF p_attacker_won THEN
    INSERT INTO public.war_defender_daily_rewards (user_id, reward_date, wins_count, coins_awarded)
    VALUES (v_attacker_id, v_today, 0, 0)
    ON CONFLICT DO NOTHING;

    SELECT coins_awarded INTO v_daily_coins
    FROM public.war_defender_daily_rewards
    WHERE user_id = v_attacker_id AND reward_date = v_today
    FOR UPDATE;

    IF v_daily_coins < 10 THEN
      v_coins_added := 1;
      UPDATE public.war_defender_daily_rewards
      SET wins_count = wins_count + 1, coins_awarded = coins_awarded + 1
      WHERE user_id = v_attacker_id AND reward_date = v_today;

      INSERT INTO public.war_coins (user_id, balance, total_earned, total_spent, updated_at)
      VALUES (v_attacker_id, v_coins_added, v_coins_added, 0, NOW())
      ON CONFLICT (user_id) DO UPDATE SET
        balance = public.war_coins.balance + v_coins_added,
        total_earned = public.war_coins.total_earned + v_coins_added,
        updated_at = NOW()
      RETURNING balance INTO v_balance;
    ELSE
      SELECT COALESCE(balance, 0) INTO v_balance FROM public.war_coins WHERE user_id = v_attacker_id;
    END IF;
  ELSE
    UPDATE public.war_defenders SET wins_count = wins_count + 1 WHERE id = v_defender.id;
  END IF;

  RETURN jsonb_build_object('ok', true, 'deduplicated', false, 'coins_added', v_coins_added, 'balance', v_balance);
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_war_defender_battle(TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_war_defender_battle(TEXT, BOOLEAN) TO authenticated, service_role;

-- 13. Atomic War Shop purchase RPC
CREATE OR REPLACE FUNCTION public.purchase_war_shop_item(
  p_item_id TEXT,
  p_qty INTEGER DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_cat public.war_shop_catalog;
  v_total_cost INT;
  v_save_row public.game_saves;
  v_save JSONB;
  v_trainer_lv INT;
  v_inv JSONB;
  v_cur_qty INT;
  v_new_balance INT;
  v_new_spent INT;
  v_new_save_id UUID := gen_random_uuid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;
  IF p_qty IS NULL OR p_qty < 1 OR p_qty > 99 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Cantidad inválida.');
  END IF;

  SELECT * INTO v_cat FROM public.war_shop_catalog WHERE item_id = p_item_id LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Objeto no disponible en la Tienda de Guerra.');
  END IF;

  SELECT * INTO v_save_row FROM public.game_saves WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Guardado no encontrado.');
  END IF;
  v_save := public._safe_unwrap_jsonb(v_save_row.save_data);
  v_trainer_lv := COALESCE((v_save->>'trainerLevel')::INT, 1);

  IF v_trainer_lv < v_cat.unlock_lv THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Nivel de entrenador insuficiente.');
  END IF;

  v_total_cost := v_cat.war_price * p_qty;

  UPDATE public.war_coins
  SET balance = balance - v_total_cost, total_spent = total_spent + v_total_cost, updated_at = NOW()
  WHERE user_id = v_user_id AND balance >= v_total_cost
  RETURNING balance, total_spent INTO v_new_balance, v_new_spent;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Monedas de guerra insuficientes.');
  END IF;

  v_inv := COALESCE(v_save->'inventory', '{}'::jsonb);
  v_cur_qty := COALESCE((v_inv->>p_item_id)::INT, 0);
  v_inv := jsonb_set(v_inv, ARRAY[p_item_id], to_jsonb(v_cur_qty + p_qty));
  v_save := jsonb_set(v_save, '{inventory}', v_inv);

  UPDATE public.game_saves SET save_data = v_save, last_save_id = v_new_save_id, updated_at = NOW()
  WHERE user_id = v_user_id;

  RETURN jsonb_build_object(
    'ok', true,
    'balance', v_new_balance,
    'total_spent', v_new_spent,
    'inventory', v_inv,
    'last_save_id', v_new_save_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purchase_war_shop_item(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_war_shop_item(TEXT, INTEGER) TO authenticated, service_role;

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261226160000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
