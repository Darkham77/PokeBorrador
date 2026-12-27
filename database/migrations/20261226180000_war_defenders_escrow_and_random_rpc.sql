-- Migration: 20261226180000_war_defenders_escrow_and_random_rpc.sql
-- Description: Escrow war defenders out of team/box into war_defenders (zero duplication / zero loss),
--              add returned_at lifecycle tracking (preserves wins_count for weekly War Coins),
--              restrict war_defenders SELECT RLS to owner only, and add pick_random_war_defender RPC.

-- 1. Add returned_at lifecycle column
ALTER TABLE public.war_defenders
  ADD COLUMN IF NOT EXISTS returned_at TIMESTAMPTZ;

-- 2. Restrict direct SELECT on war_defenders to owner only (rivals must use pick_random_war_defender RPC)
ALTER TABLE public.war_defenders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Lectura pública de defensores" ON public.war_defenders;
DROP POLICY IF EXISTS "Read own war defenders" ON public.war_defenders;
CREATE POLICY "Read own war defenders" ON public.war_defenders
  FOR SELECT USING ((select auth.uid()) = user_id);
REVOKE SELECT ON public.war_defenders FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.war_defenders FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.war_defenders TO authenticated, service_role;

-- 3. Internal JSONB helpers for duplicate-safe escrow remove/return
CREATE OR REPLACE FUNCTION public._remove_pokemon_from_save(
  p_save JSONB,
  p_uid TEXT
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
    SELECT COALESCE(jsonb_agg(e), '[]'::jsonb)
    INTO v_arr
    FROM jsonb_array_elements(v_save->'team') e
    WHERE NOT (jsonb_typeof(e) = 'object' AND e->>'uid' = p_uid);
    v_save := jsonb_set(v_save, '{team}', v_arr);
  END IF;

  IF jsonb_typeof(v_save->'box') = 'array' THEN
    SELECT COALESCE(jsonb_agg(e), '[]'::jsonb)
    INTO v_arr
    FROM jsonb_array_elements(v_save->'box') e
    WHERE NOT (jsonb_typeof(e) = 'object' AND e->>'uid' = p_uid);
    v_save := jsonb_set(v_save, '{box}', v_arr);
  END IF;

  RETURN v_save;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._remove_pokemon_from_save(JSONB, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._return_pokemon_to_save(
  p_save JSONB,
  p_poke JSONB
)
RETURNS TABLE (next_save JSONB, returned_to TEXT, clean_pokemon JSONB)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_save JSONB := p_save;
  v_clean JSONB := p_poke - 'onDefense';
  v_uid TEXT := v_clean->>'uid';
  v_team JSONB := CASE WHEN jsonb_typeof(v_save->'team') = 'array' THEN v_save->'team' ELSE '[]'::jsonb END;
  v_box JSONB := CASE WHEN jsonb_typeof(v_save->'box') = 'array' THEN v_save->'box' ELSE '[]'::jsonb END;
  v_exists BOOLEAN := false;
BEGIN
  IF v_uid IS NOT NULL AND v_uid != '' THEN
    SELECT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_team) e WHERE jsonb_typeof(e) = 'object' AND e->>'uid' = v_uid
      UNION ALL
      SELECT 1 FROM jsonb_array_elements(v_box) e WHERE jsonb_typeof(e) = 'object' AND e->>'uid' = v_uid
    ) INTO v_exists;
  END IF;

  IF v_exists THEN
    next_save := v_save;
    returned_to := 'duplicate_skipped';
    clean_pokemon := v_clean;
    RETURN NEXT;
    RETURN;
  END IF;

  IF jsonb_array_length(v_team) < 6 THEN
    v_save := jsonb_set(v_save, '{team}', v_team || jsonb_build_array(v_clean));
    returned_to := 'team';
  ELSE
    v_save := jsonb_set(v_save, '{box}', v_box || jsonb_build_array(v_clean));
    returned_to := 'box';
  END IF;

  next_save := v_save;
  clean_pokemon := v_clean;
  RETURN NEXT;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._return_pokemon_to_save(JSONB, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._return_war_defenders_to_save(
  p_user_id UUID,
  p_save JSONB,
  p_include_current_week BOOLEAN
)
RETURNS TABLE (next_save JSONB, returned_items JSONB, returned_count INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_curr_week TEXT := to_char(NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires', 'IYYY-"W"IW');
  v_save JSONB := p_save;
  v_items JSONB := '[]'::jsonb;
  v_count INT := 0;
  v_row public.war_defenders;
  v_ret RECORD;
BEGIN
  FOR v_row IN
    SELECT *
    FROM public.war_defenders
    WHERE user_id = p_user_id
      AND returned_at IS NULL
      AND (
        (p_include_current_week AND week_id <= v_curr_week)
        OR (NOT p_include_current_week AND week_id < v_curr_week)
      )
    ORDER BY week_id ASC, map_id ASC, slot_index ASC
    FOR UPDATE
  LOOP
    SELECT * INTO v_ret FROM public._return_pokemon_to_save(v_save, v_row.pokemon_data);
    v_save := v_ret.next_save;

    UPDATE public.war_defenders
    SET returned_at = NOW()
    WHERE id = v_row.id;

    IF v_ret.returned_to IN ('team', 'box') THEN
      v_count := v_count + 1;
      v_items := v_items || jsonb_build_array(
        jsonb_build_object(
          'pokemon_uid', v_row.pokemon_uid,
          'map_id', v_row.map_id,
          'returned_to', v_ret.returned_to,
          'pokemon', v_ret.clean_pokemon
        )
      );
    END IF;
  END LOOP;

  next_save := v_save;
  returned_items := v_items;
  returned_count := v_count;
  RETURN NEXT;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._return_war_defenders_to_save(UUID, JSONB, BOOLEAN) FROM PUBLIC, anon, authenticated;

-- 4. One-time data migration: escrow existing active defenders out of team/box safely
DO $$
DECLARE
  v_def RECORD;
  v_save JSONB;
  v_in_team BOOLEAN;
  v_team_len INT;
  v_new_save_id UUID;
BEGIN
  FOR v_def IN
    SELECT wd.id, wd.user_id, wd.pokemon_uid
    FROM public.war_defenders wd
    WHERE wd.returned_at IS NULL
    ORDER BY wd.user_id, wd.created_at ASC
  LOOP
    SELECT public._safe_unwrap_jsonb(gs.save_data) INTO v_save
    FROM public.game_saves gs
    WHERE gs.user_id = v_def.user_id
    FOR UPDATE;

    IF v_save IS NULL THEN
      CONTINUE;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(v_save->'team', '[]'::jsonb)) e
      WHERE jsonb_typeof(e) = 'object' AND e->>'uid' = v_def.pokemon_uid
    ) INTO v_in_team;

    IF v_in_team THEN
      v_team_len := jsonb_array_length(COALESCE(v_save->'team', '[]'::jsonb));
      IF v_team_len <= 1 THEN
        -- Never leave a player with zero team Pokemon; release this legacy defender instead
        UPDATE public.war_defenders SET returned_at = NOW() WHERE id = v_def.id;
        v_save := public._set_pokemon_on_defense(v_save, ARRAY[v_def.pokemon_uid], false);
      ELSE
        v_save := public._remove_pokemon_from_save(v_save, v_def.pokemon_uid);
      END IF;
    ELSE
      v_save := public._remove_pokemon_from_save(v_save, v_def.pokemon_uid);
    END IF;

    v_new_save_id := gen_random_uuid();
    UPDATE public.game_saves
    SET save_data = v_save, last_save_id = v_new_save_id, updated_at = NOW()
    WHERE user_id = v_def.user_id;
  END LOOP;
END $$;

-- 5. Update assign_war_defender: atomic escrow removal from team/box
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

  -- Consistent lock order: game_saves first, then advisory lock / war_defenders
  SELECT * INTO v_save_row FROM public.game_saves WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Guardado no encontrado.');
  END IF;
  v_save := public._safe_unwrap_jsonb(v_save_row.save_data);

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
  WHERE user_id = v_user_id AND week_id = v_week_id AND map_id = p_map_id AND returned_at IS NULL;

  IF v_used_slots >= v_allowed_slots THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No tenés slots disponibles en esta ruta.');
  END IF;

  SELECT s INTO v_next_slot
  FROM generate_series(0, 2) s
  WHERE NOT EXISTS (
    SELECT 1 FROM public.war_defenders
    WHERE user_id = v_user_id AND week_id = v_week_id AND map_id = p_map_id AND slot_index = s AND returned_at IS NULL
  )
  ORDER BY s ASC
  LIMIT 1;

  SELECT e INTO v_poke FROM jsonb_array_elements(COALESCE(v_save->'team', '[]'::jsonb)) e
  WHERE jsonb_typeof(e) = 'object' AND e->>'uid' = p_pokemon_uid LIMIT 1;

  IF v_poke IS NOT NULL THEN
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

  v_poke := v_poke - 'onDefense';
  INSERT INTO public.war_defenders (user_id, map_id, faction, pokemon_uid, pokemon_data, wins_count, week_id, slot_index, created_at, returned_at)
  VALUES (v_user_id, p_map_id, v_faction, p_pokemon_uid, v_poke, 0, v_week_id, v_next_slot, NOW(), NULL)
  RETURNING id INTO v_def_id;

  v_save := public._remove_pokemon_from_save(v_save, p_pokemon_uid);
  UPDATE public.game_saves SET save_data = v_save, last_save_id = v_new_save_id, updated_at = NOW()
  WHERE user_id = v_user_id;

  RETURN jsonb_build_object('ok', true, 'defender_id', v_def_id::text, 'slot_index', v_next_slot, 'last_save_id', v_new_save_id);
END;
$$;

REVOKE ALL ON FUNCTION public.assign_war_defender(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_war_defender(TEXT, TEXT) TO authenticated, service_role;

-- 6. Update remove_war_defender: lock game_saves first, delete row, return Pokemon safely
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
  v_removed_poke JSONB;
  v_ret RECORD;
  v_new_save_id UUID := gen_random_uuid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_save_row FROM public.game_saves WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Guardado no encontrado.');
  END IF;
  v_save := public._safe_unwrap_jsonb(v_save_row.save_data);

  DELETE FROM public.war_defenders
  WHERE user_id = v_user_id
    AND week_id = v_week_id
    AND map_id = p_map_id
    AND pokemon_uid = p_pokemon_uid
    AND returned_at IS NULL
  RETURNING pokemon_data INTO v_removed_poke;

  IF v_removed_poke IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Defensor no encontrado.');
  END IF;

  SELECT * INTO v_ret FROM public._return_pokemon_to_save(v_save, v_removed_poke);
  UPDATE public.game_saves
  SET save_data = v_ret.next_save, last_save_id = v_new_save_id, updated_at = NOW()
  WHERE user_id = v_user_id;

  RETURN jsonb_build_object(
    'ok', true,
    'returned_to', v_ret.returned_to,
    'pokemon', v_ret.clean_pokemon,
    'last_save_id', v_new_save_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.remove_war_defender(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_war_defender(TEXT, TEXT) TO authenticated, service_role;

-- 7. Update change_player_faction: return all active escrowed defenders before switching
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
  v_ret RECORD;
  v_returned_items JSONB := '[]'::jsonb;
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
    RETURN jsonb_build_object('ok', true, 'faction', v_curr_faction, 'money', COALESCE((v_save->>'money')::BIGINT, 0), 'last_save_id', v_save_row.last_save_id, 'returned', v_returned_items);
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

    SELECT * INTO v_ret FROM public._return_war_defenders_to_save(v_user_id, v_save, true);
    v_save := v_ret.next_save;
    v_returned_items := v_ret.returned_items;
  END IF;

  UPDATE public.game_saves
  SET save_data = v_save, last_save_id = v_new_save_id, updated_at = NOW()
  WHERE user_id = v_user_id;

  UPDATE public.profiles SET faction = p_new_faction WHERE id = v_user_id;

  RETURN jsonb_build_object(
    'ok', true,
    'faction', p_new_faction,
    'money', v_money,
    'returned', v_returned_items,
    'last_save_id', v_new_save_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.change_player_faction(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_player_faction(TEXT) TO authenticated, service_role;

-- 8. New RPC: return_expired_war_defenders (auto-return after weekend ends; preserves wins_count!)
CREATE OR REPLACE FUNCTION public.return_expired_war_defenders()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_save_row public.game_saves;
  v_ret RECORD;
  v_new_save_id UUID := gen_random_uuid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_save_row FROM public.game_saves WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true, 'returned_count', 0, 'returned', '[]'::jsonb, 'last_save_id', NULL);
  END IF;

  SELECT * INTO v_ret FROM public._return_war_defenders_to_save(
    v_user_id,
    public._safe_unwrap_jsonb(v_save_row.save_data),
    false
  );

  IF v_ret.returned_count > 0 THEN
    UPDATE public.game_saves
    SET save_data = v_ret.next_save, last_save_id = v_new_save_id, updated_at = NOW()
    WHERE user_id = v_user_id;

    RETURN jsonb_build_object(
      'ok', true,
      'returned_count', v_ret.returned_count,
      'returned', v_ret.returned_items,
      'last_save_id', v_new_save_id
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'returned_count', 0,
    'returned', '[]'::jsonb,
    'last_save_id', v_save_row.last_save_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.return_expired_war_defenders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.return_expired_war_defenders() TO authenticated, service_role;

-- 9. Update claim_weekly_war_rewards to also ensure expired defenders are returned safely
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
  v_save_row public.game_saves;
  v_ret RECORD;
  v_returned_items JSONB := '[]'::jsonb;
  v_new_save_id UUID := gen_random_uuid();
  v_committed_save_id UUID := NULL;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;
  IF p_week_id IS NULL OR p_week_id >= v_curr_week THEN
    RETURN jsonb_build_object('ok', false, 'error', 'La semana aún no terminó.');
  END IF;

  PERFORM public._ensure_war_week_resolved(p_week_id);

  -- Lock game_saves first and return any expired escrowed defenders (preserving wins_count!)
  SELECT * INTO v_save_row FROM public.game_saves WHERE user_id = v_user_id FOR UPDATE;
  IF FOUND THEN
    SELECT * INTO v_ret FROM public._return_war_defenders_to_save(
      v_user_id,
      public._safe_unwrap_jsonb(v_save_row.save_data),
      false
    );
    v_returned_items := v_ret.returned_items;
    IF v_ret.returned_count > 0 THEN
      v_committed_save_id := v_new_save_id;
      UPDATE public.game_saves
      SET save_data = v_ret.next_save, last_save_id = v_new_save_id, updated_at = NOW()
      WHERE user_id = v_user_id;
    ELSE
      v_committed_save_id := v_save_row.last_save_id;
    END IF;
  END IF;

  INSERT INTO public.war_coins (user_id, balance, total_earned, total_spent, updated_at)
  VALUES (v_user_id, 0, 0, 0, NOW())
  ON CONFLICT (user_id) DO NOTHING;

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
    'balance', v_balance,
    'returned', v_returned_items,
    'last_save_id', v_committed_save_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_weekly_war_rewards(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_weekly_war_rewards(TEXT) TO authenticated, service_role;

-- 10. New RPC: pick_random_war_defender (uniform random pick over ALL route defenders, zero count/list leak!)
CREATE OR REPLACE FUNCTION public.pick_random_war_defender(p_map_id TEXT)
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
  v_caller_faction TEXT;
  v_winner TEXT;
  v_pick RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;
  IF v_isodow BETWEEN 1 AND 5 THEN
    RETURN jsonb_build_object('ok', true, 'defender', NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.territory_eligible_maps WHERE map_id = p_map_id) THEN
    RETURN jsonb_build_object('ok', true, 'defender', NULL);
  END IF;

  SELECT faction INTO v_caller_faction FROM public.war_factions WHERE user_id = v_user_id LIMIT 1;
  IF v_caller_faction NOT IN ('union', 'poder') THEN
    RETURN jsonb_build_object('ok', true, 'defender', NULL);
  END IF;

  SELECT winner_faction INTO v_winner
  FROM public.war_dominance
  WHERE week_id = v_week_id AND map_id = p_map_id
  LIMIT 1;

  IF v_winner IS NULL OR v_winner NOT IN ('union', 'poder') OR v_winner = v_caller_faction THEN
    RETURN jsonb_build_object('ok', true, 'defender', NULL);
  END IF;

  SELECT wd.id, wd.faction, wd.pokemon_data, COALESCE(p.username, 'Entrenador') AS owner_name
  INTO v_pick
  FROM public.war_defenders wd
  LEFT JOIN public.profiles p ON p.id = wd.user_id
  WHERE wd.week_id = v_week_id
    AND wd.map_id = p_map_id
    AND wd.faction = v_winner
    AND wd.returned_at IS NULL
    AND wd.user_id != v_user_id
  ORDER BY random()
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true, 'defender', NULL);
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'defender', jsonb_build_object(
      'id', v_pick.id::text,
      'faction', v_pick.faction,
      'owner_name', v_pick.owner_name,
      'pokemon_data', v_pick.pokemon_data
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.pick_random_war_defender(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pick_random_war_defender(TEXT) TO authenticated, service_role;

-- 11. Update resolve_war_defender_battle to reject already-returned defenders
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
  IF NOT FOUND OR v_defender.week_id != v_week_id OR v_defender.returned_at IS NOT NULL THEN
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

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261226180000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
