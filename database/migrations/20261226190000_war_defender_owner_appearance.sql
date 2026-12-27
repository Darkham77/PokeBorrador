-- Migration: 20261226190000_war_defender_owner_appearance.sql
-- Description: Return defender owner's player_class and gender from pick_random_war_defender
--              so war defender battles render the owner's trainer sprite instead of a generic NPC.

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

  SELECT
    wd.id,
    wd.faction,
    wd.pokemon_data,
    COALESCE(p.username, 'Entrenador') AS owner_name,
    p.player_class AS owner_player_class,
    p.gender AS owner_gender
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
      'owner_player_class', v_pick.owner_player_class,
      'owner_gender', v_pick.owner_gender,
      'pokemon_data', v_pick.pokemon_data
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.pick_random_war_defender(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pick_random_war_defender(TEXT) TO authenticated, service_role;

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261226190000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
