-- Migration: 20261228171000_faction_change_monthly_cooldown.sql
-- Description: Enforce a once-per-calendar-month (GMT-3) cooldown on faction changes in change_player_faction.
--   First-time faction selection remains free and does not trigger the cooldown.

ALTER TABLE public.war_factions
  ADD COLUMN IF NOT EXISTS last_changed_at TIMESTAMPTZ;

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
  v_last_changed_at TIMESTAMPTZ;
  v_money BIGINT;
  v_week_id TEXT;
  v_curr_month TEXT;
  v_last_month TEXT;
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
  v_curr_month := to_char(NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires', 'YYYY-MM');

  SELECT * INTO v_save_row FROM public.game_saves WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Guardado no encontrado.');
  END IF;
  v_save := public._safe_unwrap_jsonb(v_save_row.save_data);

  SELECT faction, last_changed_at
  INTO v_curr_faction, v_last_changed_at
  FROM public.war_factions
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF v_curr_faction = p_new_faction THEN
    RETURN jsonb_build_object(
      'ok', true,
      'faction', v_curr_faction,
      'money', COALESCE((v_save->>'money')::BIGINT, 0),
      'last_save_id', v_save_row.last_save_id,
      'returned', v_returned_items
    );
  END IF;

  v_money := COALESCE((v_save->>'money')::BIGINT, 0);
  IF v_curr_faction IS NOT NULL THEN
    IF v_last_changed_at IS NOT NULL THEN
      v_last_month := to_char(v_last_changed_at AT TIME ZONE 'America/Argentina/Buenos_Aires', 'YYYY-MM');
      IF v_last_month = v_curr_month THEN
        RETURN jsonb_build_object(
          'ok', false,
          'error', 'Ya cambiaste de facción este mes. Podrás volver a cambiar el próximo mes.'
        );
      END IF;
    END IF;

    IF v_money < v_change_cost THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Necesitás ₽25.000 para cambiar de facción.');
    END IF;
    v_money := v_money - v_change_cost;
    v_save := jsonb_set(v_save, '{money}', to_jsonb(v_money));
  END IF;

  v_save := jsonb_set(v_save, '{faction}', to_jsonb(p_new_faction));

  INSERT INTO public.war_factions (user_id, faction, created_at, last_changed_at)
  VALUES (
    v_user_id,
    p_new_faction,
    NOW(),
    CASE WHEN v_curr_faction IS NOT NULL THEN NOW() ELSE NULL END
  )
  ON CONFLICT (user_id) DO UPDATE SET
    faction = EXCLUDED.faction,
    last_changed_at = CASE WHEN v_curr_faction IS NOT NULL THEN NOW() ELSE public.war_factions.last_changed_at END;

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

INSERT INTO public.system_config (key, value, updated_at)
VALUES ('db_version', '20261228171000', NOW())
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
