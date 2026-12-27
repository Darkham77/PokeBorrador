-- Migration: 20261226150100_mmo_security_and_schema_hardening.sql
-- Description: Corte A1 — RLS/GRANT hardening, SECURITY INVOKER profiles column guard,
--              game_saves isolation & OCC enforcement, awards/claim_queue lockdown + discard_award,
--              fn_award_* admin/service_role gate + metadata/unwrap fix,
--              fn_match_ranked_queue deadlock-free matching, record_hall_of_fame,
--              guardian_captures PK (user_id, spawn_id), war_dominance/factions/defenders lockdown,
--              market_listings/trade_offers updated_at, events_config schedule parity,
--              and safe forward-only vigor cap normalization across all containers.

-- 1. Helper: safe JSONB object unwrapper (handles legacy double-encoded JSON strings)
CREATE OR REPLACE FUNCTION public._safe_unwrap_jsonb(p_raw JSONB)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_res JSONB := p_raw;
BEGIN
  IF v_res IS NULL THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(v_res) = 'string' THEN
    BEGIN
      v_res := (v_res #>> '{}')::jsonb;
    EXCEPTION WHEN OTHERS THEN
      RETURN NULL;
    END;
  END IF;
  RETURN v_res;
END;
$$;

-- 2. market_listings & trade_offers updated_at column parity
ALTER TABLE public.market_listings
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.trade_offers
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- 3. game_saves RLS isolation & strict OCC in save_game_trusted
DROP POLICY IF EXISTS "Lectura propia y amigos" ON public.game_saves;
DROP POLICY IF EXISTS "Lectura propio guardado" ON public.game_saves;
DROP POLICY IF EXISTS "Insertar propio guardado" ON public.game_saves;
DROP POLICY IF EXISTS "Actualizar propio guardado" ON public.game_saves;

CREATE POLICY "Lectura propio guardado" ON public.game_saves
  FOR SELECT USING ((select auth.uid()) = user_id);

GRANT SELECT ON public.game_saves TO authenticated, service_role;
REVOKE INSERT, UPDATE, DELETE ON public.game_saves FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.validate_game_save()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_save JSONB;
  v_money_text TEXT;
  v_money BIGINT;
BEGIN
  v_save := public._safe_unwrap_jsonb(NEW.save_data);
  IF v_save IS NULL OR jsonb_typeof(v_save) != 'object' THEN
    RAISE EXCEPTION 'save_data inválido: debe ser un objeto JSON.';
  END IF;

  v_money_text := v_save->>'money';
  IF v_money_text IS NOT NULL AND v_money_text ~ '^-?[0-9]+(\.[0-9]+)?$' THEN
    v_money := FLOOR(v_money_text::numeric)::BIGINT;
    IF v_money < 0 OR v_money > 99999999 THEN
      RAISE EXCEPTION 'Valor de dinero fuera de rango permitido.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_game_save() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_game_trusted(
  p_save_data JSONB,
  p_expected_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_new_id UUID := gen_random_uuid();
  v_current_id UUID;
  v_save JSONB;
  v_lvl_text TEXT;
  v_badges_text TEXT;
  v_lvl INT;
  v_badges INT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autenticado.' USING ERRCODE = '42501';
  END IF;

  v_save := public._safe_unwrap_jsonb(p_save_data);
  IF v_save IS NULL OR jsonb_typeof(v_save) != 'object' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_SAVE_DATA');
  END IF;

  SELECT last_save_id INTO v_current_id
  FROM public.game_saves
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.game_saves (user_id, save_data, last_save_id, updated_at)
    VALUES (v_user_id, v_save, v_new_id, NOW());
  ELSE
    IF p_expected_id IS NULL OR v_current_id IS DISTINCT FROM p_expected_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'OUT_OF_SYNC', 'current_id', v_current_id);
    END IF;

    UPDATE public.game_saves
    SET save_data = v_save, last_save_id = v_new_id, updated_at = NOW()
    WHERE user_id = v_user_id;
  END IF;

  -- Server-side sync of protected progression fields onto public.profiles
  v_lvl_text := v_save->>'trainerLevel';
  v_badges_text := v_save->>'badges';
  IF v_lvl_text ~ '^[0-9]+(\.[0-9]+)?$' OR v_badges_text ~ '^[0-9]+(\.[0-9]+)?$' THEN
    v_lvl := CASE WHEN v_lvl_text ~ '^[0-9]+(\.[0-9]+)?$' THEN LEAST(100, GREATEST(1, FLOOR(v_lvl_text::numeric)::INT)) ELSE NULL END;
    v_badges := CASE WHEN v_badges_text ~ '^[0-9]+(\.[0-9]+)?$' THEN LEAST(8, GREATEST(0, FLOOR(v_badges_text::numeric)::INT)) ELSE NULL END;
    UPDATE public.profiles
    SET
      trainer_level = COALESCE(v_lvl, trainer_level),
      badges = COALESCE(v_badges, badges)
    WHERE id = v_user_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'last_save_id', v_new_id);
END;
$$;

REVOKE ALL ON FUNCTION public.save_game_trusted(JSONB, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_game_trusted(JSONB, UUID) TO authenticated, service_role;

-- 4. public.profiles column protection trigger (SECURITY INVOKER — works in PostgREST v14 / PG 17!)
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_catalog
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.role := 'user';
      NEW.is_banned := false;
      NEW.elo_rating := 1000;
      NEW.pvp_wins := 0;
      NEW.pvp_losses := 0;
      NEW.pvp_draws := 0;
      NEW.ranked_max_elo := 1000;
      NEW.trainer_level := 1;
      NEW.badges := 0;
      RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
      IF NEW.role IS DISTINCT FROM OLD.role
        OR NEW.is_banned IS DISTINCT FROM OLD.is_banned
        OR NEW.elo_rating IS DISTINCT FROM OLD.elo_rating
        OR NEW.pvp_wins IS DISTINCT FROM OLD.pvp_wins
        OR NEW.pvp_losses IS DISTINCT FROM OLD.pvp_losses
        OR NEW.pvp_draws IS DISTINCT FROM OLD.pvp_draws
        OR NEW.ranked_max_elo IS DISTINCT FROM OLD.ranked_max_elo
        OR NEW.trainer_level IS DISTINCT FROM OLD.trainer_level
        OR NEW.badges IS DISTINCT FROM OLD.badges THEN
        RAISE EXCEPTION 'No autorizado a modificar columnas protegidas del perfil.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_privileged_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_privileged_columns
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_privileged_columns();

-- 5. Lock down public.awards & public.claim_queue (add discard_award RPC)
DROP POLICY IF EXISTS "Players can insert own awards" ON public.awards;
DROP POLICY IF EXISTS "Players can update own awards" ON public.awards;
DROP POLICY IF EXISTS "Players can delete own awards" ON public.awards;
REVOKE INSERT, UPDATE, DELETE ON public.awards FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.awards TO authenticated, service_role;

DROP POLICY IF EXISTS "Players can insert own claim" ON public.claim_queue;
DROP POLICY IF EXISTS "Players can delete own claim" ON public.claim_queue;
REVOKE INSERT, UPDATE, DELETE ON public.claim_queue FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.claim_queue TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.discard_award(p_award_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_deleted INT := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No autenticado.');
  END IF;

  DELETE FROM public.awards
  WHERE id = p_award_id
    AND winner_id = v_caller_id;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  IF v_deleted = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Recompensa no encontrada o no autorizada.');
  END IF;

  RETURN jsonb_build_object('ok', true, 'success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.discard_award(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discard_award(UUID) TO authenticated, service_role;

-- 6. Server-side Elo RPC (replaces direct client UPDATE profiles in pvp.ts)
CREATE OR REPLACE FUNCTION public.record_ranked_match_elo(
  p_opponent_elo INT,
  p_won BOOLEAN,
  p_is_draw BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_curr_elo INT;
  v_wins INT;
  v_losses INT;
  v_draws INT;
  v_max_elo INT;
  v_opp_elo INT;
  v_expected NUMERIC;
  v_actual NUMERIC;
  v_delta INT;
  v_new_elo INT;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'No autenticado.' USING ERRCODE = '42501';
  END IF;

  SELECT
    COALESCE(elo_rating, 1000),
    COALESCE(pvp_wins, 0),
    COALESCE(pvp_losses, 0),
    COALESCE(pvp_draws, 0),
    COALESCE(ranked_max_elo, 1000)
  INTO v_curr_elo, v_wins, v_losses, v_draws, v_max_elo
  FROM public.profiles
  WHERE id = v_caller_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Perfil no encontrado.');
  END IF;

  v_opp_elo := LEAST(5000, GREATEST(1000, COALESCE(p_opponent_elo, 1000)));
  v_expected := 1.0 / (1.0 + power(10.0, (v_opp_elo - v_curr_elo)::numeric / 400.0));
  v_actual := CASE WHEN p_is_draw THEN 0.5 WHEN p_won THEN 1.0 ELSE 0.0 END;
  v_delta := LEAST(32, GREATEST(-32, ROUND(32.0 * (v_actual - v_expected))::INT));
  v_new_elo := GREATEST(1000, v_curr_elo + v_delta);

  IF p_is_draw THEN
    v_draws := v_draws + 1;
  ELSIF p_won THEN
    v_wins := v_wins + 1;
  ELSE
    v_losses := v_losses + 1;
  END IF;

  v_max_elo := GREATEST(v_max_elo, v_new_elo);

  UPDATE public.profiles
  SET
    elo_rating = v_new_elo,
    pvp_wins = v_wins,
    pvp_losses = v_losses,
    pvp_draws = v_draws,
    ranked_max_elo = v_max_elo
  WHERE id = v_caller_id;

  RETURN jsonb_build_object(
    'ok', true,
    'elo_rating', v_new_elo,
    'delta', v_delta,
    'pvp_wins', v_wins,
    'pvp_losses', v_losses,
    'pvp_draws', v_draws,
    'ranked_max_elo', v_max_elo
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_ranked_match_elo(INT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_ranked_match_elo(INT, BOOLEAN, BOOLEAN) TO authenticated, service_role;

-- 7. Harden record_passive_battle_result (no self-battle, clamped delta matching result)
CREATE OR REPLACE FUNCTION public.record_passive_battle_result(
  p_defender_id UUID,
  p_result TEXT,
  p_delta_elo INT,
  p_report_data JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_clamped_delta INT;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'No autenticado.' USING ERRCODE = '42501';
  END IF;

  IF p_defender_id IS NULL OR p_defender_id = v_caller_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Defensor inválido.');
  END IF;

  IF p_result NOT IN ('victory', 'defeat', 'draw') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Resultado inválido.');
  END IF;

  v_clamped_delta := CASE p_result
    WHEN 'victory' THEN LEAST(24, GREATEST(0, COALESCE(p_delta_elo, 12)))
    WHEN 'defeat' THEN GREATEST(-24, LEAST(0, COALESCE(p_delta_elo, -12)))
    ELSE 0
  END;

  INSERT INTO public.passive_battle_reports (user_id, opponent_id, result, report_data, created_at)
  VALUES (p_defender_id, v_caller_id, p_result, COALESCE(p_report_data, '{}'::jsonb), NOW());

  UPDATE public.profiles
  SET
    elo_rating = GREATEST(1000, COALESCE(elo_rating, 1000) + v_clamped_delta),
    ranked_max_elo = GREATEST(COALESCE(ranked_max_elo, 1000), GREATEST(1000, COALESCE(elo_rating, 1000) + v_clamped_delta))
  WHERE id = p_defender_id;

  RETURN jsonb_build_object('ok', true, 'success', true, 'delta_applied', v_clamped_delta);
END;
$$;

REVOKE ALL ON FUNCTION public.record_passive_battle_result(UUID, TEXT, INT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_passive_battle_result(UUID, TEXT, INT, JSONB) TO authenticated, service_role;

-- 8. Harden fn_award_event_automated & fn_award_ranked_season_automated (service_role or admin only + metadata fix)
CREATE OR REPLACE FUNCTION public._is_trusted_admin_or_service()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_jwt_claims TEXT;
  v_jwt_role TEXT;
  v_uid UUID;
  v_is_admin BOOLEAN := false;
BEGIN
  v_jwt_claims := NULLIF(current_setting('request.jwt.claims', true), '');
  v_jwt_role := COALESCE(v_jwt_claims::jsonb->>'role', '');
  IF v_jwt_role = 'service_role' THEN
    RETURN true;
  END IF;
  IF v_jwt_claims IS NULL AND auth.uid() IS NULL AND session_user IN ('postgres', 'supabase_admin') THEN
    RETURN true;
  END IF;

  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  SELECT (role = 'admin') INTO v_is_admin
  FROM public.profiles
  WHERE id = v_uid
  LIMIT 1;

  RETURN COALESCE(v_is_admin, false);
END;
$$;

REVOKE EXECUTE ON FUNCTION public._is_trusted_admin_or_service() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_award_event_automated(target_event_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  event_rec RECORD;
  v_config JSONB;
  all_winners_json JSONB := '[]'::jsonb;
  sub_comps JSONB;
  sub_prizes JSONB;
  sub_winners JSONB;
  cat_rec RECORD;
  matching_sub JSONB;
  sub_order TEXT;
  sub_name TEXT;
  i INT;
  j INT;
  w JSONB;
  p JSONB;
BEGIN
  IF NOT public._is_trusted_admin_or_service() THEN
    RAISE EXCEPTION 'No autorizado para cerrar eventos.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO event_rec FROM public.events_config WHERE id = target_event_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No se encontró el evento.');
  END IF;

  v_config := public._safe_unwrap_jsonb((event_rec.config)::jsonb);
  IF (v_config->>'hasCompetition')::boolean IS FALSE THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Evento sin competencia.');
  END IF;

  IF NULLIF(event_rec.last_awarded_at::text, '') IS NOT NULL
     AND (NOW() - (event_rec.last_awarded_at)::timestamptz < INTERVAL '10 minutes') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ya premiado recientemente.');
  END IF;

  sub_comps := v_config->'subCompetitions';

  FOR cat_rec IN
    SELECT DISTINCT COALESCE(category_id, 'ivs') AS cat_id
    FROM public.competition_entries
    WHERE event_id = target_event_id
  LOOP
    matching_sub := NULL;
    IF sub_comps IS NOT NULL AND jsonb_array_length(sub_comps) > 0 THEN
      FOR i IN 0..jsonb_array_length(sub_comps)-1 LOOP
        IF (sub_comps->i->>'id') = cat_rec.cat_id OR cat_rec.cat_id LIKE (sub_comps->i->>'id') || '_%' THEN
          matching_sub := sub_comps->i;
          EXIT;
        END IF;
      END LOOP;
    END IF;

    sub_order := COALESCE(matching_sub->>'order', 'max');
    sub_name := COALESCE(matching_sub->>'name', cat_rec.cat_id);
    sub_prizes := COALESCE(matching_sub->'prizes', v_config->'prizes');

    WITH unwrapped_entries AS (
      SELECT
        player_id,
        player_name,
        player_email,
        submitted_at,
        public._safe_unwrap_jsonb((data)::jsonb) AS entry_json
      FROM public.competition_entries
      WHERE event_id = target_event_id
        AND (category_id = cat_rec.cat_id OR (cat_rec.cat_id = 'ivs' AND category_id IS NULL))
    ),
    ranked_entries AS (
      SELECT
        player_id,
        player_name,
        player_email,
        entry_json,
        ROW_NUMBER() OVER (
          ORDER BY
            (CASE WHEN sub_order = 'min'
              THEN COALESCE(entry_json->>'score', entry_json->>'total_ivs', '0')::numeric
              ELSE -COALESCE(entry_json->>'score', entry_json->>'total_ivs', '0')::numeric
            END) ASC,
            (CASE WHEN COALESCE(entry_json->>'is_shiny', 'false')::boolean = true THEN 1 ELSE 0 END) DESC,
            COALESCE((entry_json->>'obtained_at')::numeric, 9223372036854775807) ASC,
            submitted_at ASC
        ) AS rank_num
      FROM unwrapped_entries
      WHERE entry_json IS NOT NULL
      LIMIT 3
    )
    SELECT jsonb_agg(jsonb_build_object(
      'rank', CASE rank_num WHEN 1 THEN 'first' WHEN 2 THEN 'second' WHEN 3 THEN 'third' END,
      'category_id', cat_rec.cat_id,
      'category_name', sub_name,
      'player_id', player_id,
      'player_name', player_name,
      'player_email', COALESCE(player_email, ''),
      'score', COALESCE(entry_json->>'score', entry_json->>'total_ivs', '0')::numeric,
      'entry_data', entry_json
    )) INTO sub_winners
    FROM ranked_entries;

    IF sub_winners IS NOT NULL AND jsonb_array_length(sub_winners) > 0 THEN
      all_winners_json := all_winners_json || sub_winners;
      IF sub_prizes IS NOT NULL THEN
        FOR j IN 0..jsonb_array_length(sub_winners)-1 LOOP
          w := sub_winners->j;
          p := sub_prizes->(w->>'rank');
          IF p IS NOT NULL THEN
            INSERT INTO public.awards (
              event_id, winner_id, winner_name, winner_email, rank, category_id, category_name, prize, awarded_at
            )
            VALUES (
              target_event_id,
              (CASE WHEN (w->>'player_id') ~ '^[0-9a-fA-F-]{36}$' THEN (w->>'player_id')::uuid ELSE NULL END),
              w->>'player_name',
              COALESCE(w->>'player_email', ''),
              w->>'rank',
              w->>'category_id',
              w->>'category_name',
              p,
              NOW()
            );
          END IF;
        END LOOP;
      END IF;
    END IF;
  END LOOP;

  IF all_winners_json = '[]'::jsonb THEN
    UPDATE public.events_config SET last_awarded_at = NOW()::text WHERE id = target_event_id;
    RETURN jsonb_build_object('ok', false, 'error', 'Sin participantes.');
  END IF;

  INSERT INTO public.competition_results (event_id, winners, ended_at)
  VALUES (target_event_id, all_winners_json, NOW());

  DELETE FROM public.competition_results
  WHERE id NOT IN (SELECT id FROM public.competition_results ORDER BY ended_at DESC LIMIT 100);

  UPDATE public.events_config SET last_awarded_at = NOW()::text WHERE id = target_event_id;
  DELETE FROM public.competition_entries WHERE event_id = target_event_id;

  RETURN jsonb_build_object('ok', true, 'success', true, 'winners', all_winners_json);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_award_event_automated(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_award_event_automated(TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_award_ranked_season_automated(target_season_name TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_rules RECORD;
  v_eligible_count INT := 0;
  v_awards_count INT := 0;
  v_player RECORD;
  v_rank INT := 0;
  v_tier TEXT;
  v_podium JSONB := '[]'::jsonb;
  v_event_id TEXT;
BEGIN
  IF NOT public._is_trusted_admin_or_service() THEN
    RAISE EXCEPTION 'No autorizado para cerrar temporadas ranked.' USING ERRCODE = '42501';
  END IF;

  v_event_id := 'ranked_season_' || COALESCE(NULLIF(target_season_name, ''), 'actual');

  SELECT * INTO v_rules FROM public.ranked_rules_config WHERE id = 'current';
  IF FOUND AND v_rules.last_awarded_at IS NOT NULL AND (NOW() - v_rules.last_awarded_at < INTERVAL '10 minutes') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ya premiado recientemente.');
  END IF;

  FOR v_player IN
    SELECT
      id, username, COALESCE(email, '') AS email,
      COALESCE(elo_rating, 1000) AS elo,
      COALESCE(pvp_wins, 0) AS wins,
      COALESCE(pvp_losses, 0) AS losses,
      COALESCE(pvp_draws, 0) AS draws
    FROM public.profiles
    WHERE (COALESCE(pvp_wins, 0) + COALESCE(pvp_losses, 0) + COALESCE(pvp_draws, 0)) >= 5
      AND COALESCE(elo_rating, 1000) >= 1000
    ORDER BY elo_rating DESC, id ASC
  LOOP
    v_rank := v_rank + 1;
    v_eligible_count := v_eligible_count + 1;

    IF v_player.elo >= 3400 THEN v_tier := 'maestro';
    ELSIF v_player.elo >= 2700 THEN v_tier := 'diamante';
    ELSIF v_player.elo >= 2100 THEN v_tier := 'platino';
    ELSIF v_player.elo >= 1600 THEN v_tier := 'oro';
    ELSIF v_player.elo >= 1200 THEN v_tier := 'plata';
    ELSE v_tier := 'bronce';
    END IF;

    IF v_rank <= 10 THEN
      v_podium := v_podium || jsonb_build_object(
        'rank', v_rank, 'tier', v_tier, 'player_id', v_player.id,
        'player_name', v_player.username, 'player_email', v_player.email, 'elo', v_player.elo
      );
    END IF;

    INSERT INTO public.awards (event_id, winner_id, winner_name, winner_email, rank, prize, awarded_at)
    VALUES (
      v_event_id, v_player.id, v_player.username, v_player.email, v_tier,
      jsonb_build_object('type', 'ranked_medal', 'tier', v_tier, 'season', COALESCE(NULLIF(target_season_name, ''), 'TEMPORADA ACTUAL'), 'rank', v_rank, 'elo', v_player.elo),
      NOW()
    );
    v_awards_count := v_awards_count + 1;
  END LOOP;

  IF jsonb_array_length(v_podium) > 0 THEN
    INSERT INTO public.competition_results (event_id, winners, ended_at)
    VALUES (v_event_id, v_podium, NOW());
  END IF;

  UPDATE public.profiles
  SET elo_rating = GREATEST(1000, 1000 + ((COALESCE(elo_rating, 1000) - 1000) / 2));

  INSERT INTO public.ranked_rules_config (id, season_name, last_awarded_at, updated_at)
  VALUES ('current', target_season_name, NOW(), NOW())
  ON CONFLICT (id) DO UPDATE SET last_awarded_at = NOW(), updated_at = NOW();

  RETURN jsonb_build_object(
    'ok', true, 'success', true, 'event_id', v_event_id,
    'eligible_players', v_eligible_count, 'awards_created', v_awards_count,
    'podium_count', jsonb_array_length(v_podium)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fn_award_ranked_season_automated(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_award_ranked_season_automated(TEXT) TO authenticated, service_role;

-- 9. Fix fn_match_ranked_queue (deadlock-free lock order, never deletes caller without rival)
CREATE OR REPLACE FUNCTION public.fn_match_ranked_queue(p_opponent_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_locked_count INT := 0;
  v_uid UUID;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'No autenticado.' USING ERRCODE = '42501';
  END IF;

  IF p_opponent_id IS NULL OR p_opponent_id = v_caller_id THEN
    RETURN false;
  END IF;

  FOR v_uid IN
    SELECT user_id
    FROM public.ranked_queue
    WHERE user_id IN (v_caller_id, p_opponent_id)
      AND status = 'searching'
    ORDER BY user_id ASC
    FOR UPDATE
  LOOP
    v_locked_count := v_locked_count + 1;
  END LOOP;

  IF v_locked_count < 2 THEN
    RETURN false;
  END IF;

  DELETE FROM public.ranked_queue
  WHERE user_id IN (v_caller_id, p_opponent_id);

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_match_ranked_queue(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_match_ranked_queue(UUID) TO authenticated, service_role;

-- 10. hall_of_fame grants + validated record_hall_of_fame RPC
DROP POLICY IF EXISTS "hall_of_fame_insert_own" ON public.hall_of_fame;
REVOKE INSERT, UPDATE, DELETE ON public.hall_of_fame FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.hall_of_fame TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_hall_of_fame(
  p_tier TEXT,
  p_team_data JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_trainer_name TEXT;
  v_run_number INT;
  v_new_id TEXT;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'No autenticado.' USING ERRCODE = '42501';
  END IF;

  IF p_tier NOT IN ('initial', 'rematch') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Tier inválido.');
  END IF;

  IF p_team_data IS NULL
    OR jsonb_typeof(p_team_data) != 'array'
    OR jsonb_array_length(p_team_data) < 1
    OR jsonb_array_length(p_team_data) > 6
    OR octet_length(p_team_data::text) > 8192 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'team_data inválido.');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('hof:' || v_caller_id::text));

  SELECT COALESCE(username, 'Entrenador') INTO v_trainer_name
  FROM public.profiles
  WHERE id = v_caller_id
  LIMIT 1;

  SELECT COALESCE(MAX(run_number), 0) + 1 INTO v_run_number
  FROM public.hall_of_fame
  WHERE user_id = v_caller_id;

  v_new_id := gen_random_uuid()::text;
  INSERT INTO public.hall_of_fame (id, user_id, trainer_name, tier, run_number, team_data, inducted_at)
  VALUES (v_new_id, v_caller_id, COALESCE(v_trainer_name, 'Entrenador'), p_tier, v_run_number, p_team_data, NOW());

  RETURN jsonb_build_object('ok', true, 'id', v_new_id, 'run_number', v_run_number);
END;
$$;

REVOKE ALL ON FUNCTION public.record_hall_of_fame(TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_hall_of_fame(TEXT, JSONB) TO authenticated, service_role;

-- 11. guardian_captures PK -> (user_id, spawn_id) & nullable winner_faction
DO $$
DECLARE
  v_pk_name TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'guardian_captures' AND column_name = 'winner_faction') THEN
    ALTER TABLE public.guardian_captures ALTER COLUMN winner_faction DROP NOT NULL;
  END IF;

  WITH duplicates AS (
    SELECT
      ctid,
      to_char(capture_date::date, 'YYYY-MM-DD') || '#' || map_id AS base_spawn_id,
      ROW_NUMBER() OVER (PARTITION BY user_id, to_char(capture_date::date, 'YYYY-MM-DD'), map_id ORDER BY captured_at ASC, ctid ASC) AS rn
    FROM public.guardian_captures
    WHERE spawn_id IS NULL OR length(trim(spawn_id)) = 0
  )
  UPDATE public.guardian_captures gc
  SET spawn_id = CASE WHEN d.rn = 1 THEN d.base_spawn_id ELSE d.base_spawn_id || '#' || d.rn::text END
  FROM duplicates d
  WHERE gc.ctid = d.ctid;

  ALTER TABLE public.guardian_captures ALTER COLUMN spawn_id SET NOT NULL;

  SELECT conname INTO v_pk_name
  FROM pg_constraint
  WHERE conrelid = 'public.guardian_captures'::regclass AND contype = 'p'
  LIMIT 1;

  IF v_pk_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.guardian_captures DROP CONSTRAINT %I', v_pk_name);
  END IF;

  DROP INDEX IF EXISTS public.idx_guardian_captures_unique_user_spawn;
  ALTER TABLE public.guardian_captures ADD CONSTRAINT guardian_captures_pkey PRIMARY KEY (user_id, spawn_id);
END $$;

-- 12. war_dominance, war_factions, war_defenders lockdown & checks
DROP POLICY IF EXISTS "Insert autenticado" ON public.war_dominance;
DROP POLICY IF EXISTS "Update autenticado" ON public.war_dominance;
DROP POLICY IF EXISTS "Upsert autenticado" ON public.war_dominance;
REVOKE INSERT, UPDATE, DELETE ON public.war_dominance FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.war_dominance TO anon, authenticated, service_role;

DO $$
DECLARE
  v_chk TEXT;
BEGIN
  ALTER TABLE public.war_dominance ALTER COLUMN winner_faction DROP NOT NULL;
  FOR v_chk IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.war_dominance'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%winner_faction%'
  LOOP
    EXECUTE format('ALTER TABLE public.war_dominance DROP CONSTRAINT %I', v_chk);
  END LOOP;
  ALTER TABLE public.war_dominance
    ADD CONSTRAINT war_dominance_winner_faction_check
    CHECK (winner_faction IS NULL OR winner_faction IN ('union', 'poder', 'tie'));
END $$;

DROP POLICY IF EXISTS "Insert propio" ON public.war_factions;
DROP POLICY IF EXISTS "Update propio" ON public.war_factions;
REVOKE INSERT, UPDATE, DELETE ON public.war_factions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.war_factions TO anon, authenticated, service_role;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.war_factions'::regclass AND contype = 'c' AND conname = 'war_factions_faction_check') THEN
    ALTER TABLE public.war_factions ADD CONSTRAINT war_factions_faction_check CHECK (faction IN ('union', 'poder'));
  END IF;
END $$;

DROP POLICY IF EXISTS "Modificación propia de defensores_insert" ON public.war_defenders;
DROP POLICY IF EXISTS "Modificación propia de defensores_update" ON public.war_defenders;
DROP POLICY IF EXISTS "Modificación propia de defensores_delete" ON public.war_defenders;
REVOKE INSERT, UPDATE, DELETE ON public.war_defenders FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.war_defenders TO anon, authenticated, service_role;

-- 13. Align guerra_facciones_mensual schedule (Thu-Fri: days [4, 5])
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events_config' AND column_name = 'config' AND data_type = 'text'
  ) THEN
    ALTER TABLE public.events_config ALTER COLUMN config TYPE JSONB USING config::jsonb;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events_config' AND column_name = 'schedule' AND data_type = 'text'
  ) THEN
    ALTER TABLE public.events_config ALTER COLUMN schedule TYPE JSONB USING schedule::jsonb;
  END IF;
END $$;

UPDATE public.events_config
SET
  schedule = '{"type": "weekly", "days": [4, 5], "startHour": 0, "endHour": 23.99}'::jsonb,
  config = COALESCE(public._safe_unwrap_jsonb(config), '{}'::jsonb) || '{"warPointsMult": 2}'::jsonb,
  updated_at = NOW()
WHERE id = 'guerra_facciones_mensual';

-- 14. Forward-only safe vigor cap normalization across all containers
CREATE OR REPLACE FUNCTION public._normalize_pokemon_vigor(p_poke JSONB)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_obj JSONB;
  v_species TEXT;
  v_is_non_breeding BOOLEAN;
  v_raw_max TEXT;
  v_raw_cur TEXT;
  v_max INT;
  v_cur INT;
BEGIN
  v_obj := public._safe_unwrap_jsonb(p_poke);
  IF v_obj IS NULL OR jsonb_typeof(v_obj) != 'object' OR NOT (v_obj ? 'id') THEN
    RETURN p_poke;
  END IF;

  v_species := v_obj->>'id';
  SELECT EXISTS (SELECT 1 FROM public.non_breeding_species WHERE species_id = v_species)
    INTO v_is_non_breeding;

  IF v_is_non_breeding THEN
    RETURN jsonb_set(jsonb_set(v_obj, '{maxVigor}', '0'::jsonb), '{vigor}', '0'::jsonb);
  END IF;

  v_raw_max := v_obj->>'maxVigor';
  IF v_raw_max ~ '^[0-9]+(\.[0-9]+)?$' THEN
    v_max := LEAST(6, GREATEST(0, FLOOR(v_raw_max::numeric)::INT));
    IF v_max = 0 THEN
      v_max := CASE WHEN COALESCE(v_obj->>'obtainedMethod', '') IN ('egg', 'daycare', 'breeding') THEN 3 ELSE 6 END;
    END IF;
  ELSE
    v_max := CASE WHEN COALESCE(v_obj->>'obtainedMethod', '') IN ('egg', 'daycare', 'breeding') THEN 3 ELSE 6 END;
  END IF;

  v_raw_cur := v_obj->>'vigor';
  IF v_raw_cur ~ '^[0-9]+(\.[0-9]+)?$' THEN
    v_cur := LEAST(v_max, GREATEST(0, FLOOR(v_raw_cur::numeric)::INT));
  ELSE
    v_cur := v_max;
  END IF;

  RETURN jsonb_set(jsonb_set(v_obj, '{maxVigor}', to_jsonb(v_max)), '{vigor}', to_jsonb(v_cur));
END;
$$;

DO $$
DECLARE
  v_row RECORD;
  v_save JSONB;
  v_arr JSONB;
  v_payload JSONB;
BEGIN
  FOR v_row IN SELECT user_id, save_data FROM public.game_saves WHERE save_data IS NOT NULL LOOP
    v_save := public._safe_unwrap_jsonb(v_row.save_data);
    IF v_save IS NULL OR jsonb_typeof(v_save) != 'object' THEN
      CONTINUE;
    END IF;

    IF jsonb_typeof(v_save->'team') = 'array' THEN
      SELECT COALESCE(jsonb_agg(public._normalize_pokemon_vigor(e)), '[]'::jsonb)
        INTO v_arr FROM jsonb_array_elements(v_save->'team') e;
      v_save := jsonb_set(v_save, '{team}', v_arr);
    END IF;

    IF jsonb_typeof(v_save->'box') = 'array' THEN
      SELECT COALESCE(jsonb_agg(public._normalize_pokemon_vigor(e)), '[]'::jsonb)
        INTO v_arr FROM jsonb_array_elements(v_save->'box') e;
      v_save := jsonb_set(v_save, '{box}', v_arr);
    END IF;

    IF jsonb_typeof(v_save->'daycareWarehouse') = 'array' THEN
      SELECT COALESCE(jsonb_agg(public._normalize_pokemon_vigor(e)), '[]'::jsonb)
        INTO v_arr FROM jsonb_array_elements(v_save->'daycareWarehouse') e;
      v_save := jsonb_set(v_save, '{daycareWarehouse}', v_arr);
    END IF;

    UPDATE public.game_saves SET save_data = v_save WHERE user_id = v_row.user_id;
  END LOOP;

  FOR v_row IN SELECT id, asset_data FROM public.claim_queue WHERE asset_data IS NOT NULL LOOP
    v_payload := public._safe_unwrap_jsonb(v_row.asset_data);
    IF v_payload IS NOT NULL AND v_payload->>'type' = 'pokemon' AND (v_payload ? 'data') THEN
      v_payload := jsonb_set(v_payload, '{data}', public._normalize_pokemon_vigor(v_payload->'data'));
      UPDATE public.claim_queue SET asset_data = v_payload WHERE id = v_row.id;
    END IF;
  END LOOP;

  FOR v_row IN SELECT id, data FROM public.market_listings WHERE listing_type = 'pokemon' AND data IS NOT NULL LOOP
    UPDATE public.market_listings SET data = public._normalize_pokemon_vigor(v_row.data) WHERE id = v_row.id;
  END LOOP;

  FOR v_row IN SELECT id, offer_pokemon, request_pokemon FROM public.trade_offers WHERE offer_pokemon IS NOT NULL OR request_pokemon IS NOT NULL LOOP
    UPDATE public.trade_offers
    SET
      offer_pokemon = CASE WHEN v_row.offer_pokemon IS NOT NULL THEN public._normalize_pokemon_vigor(v_row.offer_pokemon) ELSE NULL END,
      request_pokemon = CASE WHEN v_row.request_pokemon IS NOT NULL THEN public._normalize_pokemon_vigor(v_row.request_pokemon) ELSE NULL END
    WHERE id = v_row.id;
  END LOOP;
END $$;

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261226150100'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
