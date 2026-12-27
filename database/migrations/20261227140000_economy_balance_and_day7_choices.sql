-- Migration: 20261227140000_economy_balance_and_day7_choices.sql
-- Description: Economy balance pass — add destinyknot (250 War Coins, unlock Lv. 15) to
--              war_shop_catalog, expand Day 7 choices to include vigorcandy and bottlecap,
--              and add 10% rare vigorcandy roll on daily chest claim.

INSERT INTO public.war_shop_catalog (item_id, war_price, unlock_lv)
VALUES ('destinyknot', 250, 15)
ON CONFLICT (item_id) DO UPDATE SET
  war_price = EXCLUDED.war_price,
  unlock_lv = EXCLUDED.unlock_lv;

CREATE OR REPLACE FUNCTION public.daily_rewards_action(
  p_action TEXT,
  p_slot_index INT DEFAULT NULL,
  p_choice TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_local_now TIMESTAMP := NOW() AT TIME ZONE 'America/Argentina/Buenos_Aires';
  v_today TEXT := to_char(v_local_now, 'YYYY-MM-DD');
  v_yesterday TEXT := to_char((v_local_now::date - 1), 'YYYY-MM-DD');
  v_stamp public.user_daily_stamps;
  v_qrow public.user_daily_quests;
  v_save_row public.game_saves;
  v_save JSONB;
  v_inv JSONB;
  v_quests JSONB;
  v_slot JSONB;
  v_cat public.daily_login_catalog;
  v_qcat public.daily_quest_catalog;
  v_next_day INT;
  v_cycles INT;
  v_streak INT;
  v_item_id TEXT;
  v_item_qty INT;
  v_money BIGINT;
  v_bc INT;
  v_reroll_cost INT;
  v_new_template public.daily_quest_catalog;
  v_new_save_id UUID := gen_random_uuid();
  v_bonus_item TEXT := NULL;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No autorizado.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_save_row FROM public.game_saves WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Guardado no encontrado.');
  END IF;
  v_save := public._safe_unwrap_jsonb(v_save_row.save_data);
  v_money := COALESCE((v_save->>'money')::BIGINT, 0);
  v_bc := COALESCE((v_save->>'battleCoins')::INT, 0);
  v_inv := COALESCE(v_save->'inventory', '{}'::jsonb);

  IF p_action = 'claim_stamp' THEN
    INSERT INTO public.user_daily_stamps (user_id, current_stamp_day, last_stamp_date, total_cycles_completed, action_streak_days, updated_at)
    VALUES (v_user_id, 0, NULL, 0, 0, NOW())
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_stamp FROM public.user_daily_stamps WHERE user_id = v_user_id FOR UPDATE;
    IF v_stamp.last_stamp_date = v_today THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Sello diario ya reclamado hoy.');
    END IF;

    v_next_day := CASE WHEN v_stamp.current_stamp_day >= 7 THEN 1 ELSE v_stamp.current_stamp_day + 1 END;
    v_cycles := CASE WHEN v_next_day = 7 THEN v_stamp.total_cycles_completed + 1 ELSE v_stamp.total_cycles_completed END;

    SELECT * INTO v_cat FROM public.daily_login_catalog WHERE day = v_next_day;
    IF v_cat.is_choice THEN
      IF p_choice IS NULL OR p_choice NOT IN ('naturepatch', 'abilitypill', 'vigorcandy', 'bottlecap') THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Debés elegir naturepatch, abilitypill, vigorcandy o bottlecap.');
      END IF;
      v_item_id := p_choice;
      v_item_qty := GREATEST(1, v_cat.item_qty);
    ELSE
      v_item_id := v_cat.item_id;
      v_item_qty := v_cat.item_qty;
    END IF;

    v_money := v_money + v_cat.money;
    v_bc := v_bc + v_cat.battle_coins;
    IF v_item_id IS NOT NULL AND v_item_qty > 0 THEN
      v_inv := jsonb_set(v_inv, ARRAY[v_item_id], to_jsonb(COALESCE((v_inv->>v_item_id)::INT, 0) + v_item_qty));
    END IF;

    v_save := jsonb_set(jsonb_set(jsonb_set(v_save, '{money}', to_jsonb(v_money)), '{battleCoins}', to_jsonb(v_bc)), '{inventory}', v_inv);
    UPDATE public.game_saves SET save_data = v_save, last_save_id = v_new_save_id, updated_at = NOW() WHERE user_id = v_user_id;

    UPDATE public.user_daily_stamps
    SET current_stamp_day = v_next_day, last_stamp_date = v_today, total_cycles_completed = v_cycles, updated_at = NOW()
    WHERE user_id = v_user_id
    RETURNING * INTO v_stamp;

    RETURN jsonb_build_object(
      'ok', true, 'day', v_next_day, 'total_cycles_completed', v_cycles, 'last_stamp_date', v_today,
      'money', v_money, 'battleCoins', v_bc, 'inventory', v_inv, 'last_save_id', v_new_save_id
    );
  END IF;

  IF p_action IN ('record_capture', 'record_win') THEN
    INSERT INTO public.user_daily_stamps (user_id, current_stamp_day, last_stamp_date, total_cycles_completed, action_streak_days, updated_at)
    VALUES (v_user_id, 0, NULL, 0, 0, NOW())
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_stamp FROM public.user_daily_stamps WHERE user_id = v_user_id FOR UPDATE;
    IF p_action = 'record_capture' AND v_stamp.first_capture_date = v_today THEN
      RETURN jsonb_build_object('ok', true, 'updated', false);
    END IF;
    IF p_action = 'record_win' AND v_stamp.first_win_date = v_today THEN
      RETURN jsonb_build_object('ok', true, 'updated', false);
    END IF;

    v_streak := v_stamp.action_streak_days;
    IF v_stamp.last_action_date IS DISTINCT FROM v_today THEN
      IF v_stamp.last_action_date = v_yesterday THEN
        v_streak := CASE WHEN v_stamp.action_streak_days >= 7 THEN 1 ELSE v_stamp.action_streak_days + 1 END;
      ELSE
        v_streak := 1;
      END IF;
    END IF;

    IF v_streak = 7 AND v_stamp.day7_bonus_claimed_date IS DISTINCT FROM v_today THEN
      v_bonus_item := 'rarecandy';
      v_inv := jsonb_set(v_inv, ARRAY[v_bonus_item], to_jsonb(COALESCE((v_inv->>v_bonus_item)::INT, 0) + 1));
      v_save := jsonb_set(v_save, '{inventory}', v_inv);
      UPDATE public.game_saves SET save_data = v_save, last_save_id = v_new_save_id, updated_at = NOW() WHERE user_id = v_user_id;
    ELSE
      v_new_save_id := v_save_row.last_save_id;
    END IF;

    UPDATE public.user_daily_stamps
    SET
      action_streak_days = v_streak,
      last_action_date = v_today,
      first_capture_date = CASE WHEN p_action = 'record_capture' THEN v_today ELSE first_capture_date END,
      first_win_date = CASE WHEN p_action = 'record_win' THEN v_today ELSE first_win_date END,
      day7_bonus_claimed_date = CASE WHEN v_bonus_item IS NOT NULL THEN v_today ELSE day7_bonus_claimed_date END,
      updated_at = NOW()
    WHERE user_id = v_user_id;

    RETURN jsonb_build_object(
      'ok', true, 'updated', true, 'action_streak_days', v_streak, 'bonus_item', v_bonus_item,
      'inventory', v_inv, 'last_save_id', v_new_save_id
    );
  END IF;

  SELECT * INTO v_qrow FROM public.user_daily_quests WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND OR v_qrow.quest_date != v_today THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Misiones diarias no inicializadas para hoy.');
  END IF;
  v_quests := public._safe_unwrap_jsonb(v_qrow.quests_json);

  IF p_action = 'claim_quest' THEN
    IF p_slot_index IS NULL OR p_slot_index < 0 OR p_slot_index >= jsonb_array_length(v_quests) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Índice de misión inválido.');
    END IF;
    v_slot := v_quests->p_slot_index;
    IF COALESCE((v_slot->>'claimed')::boolean, false) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Misión ya reclamada.');
    END IF;
    IF COALESCE((v_slot->>'progress')::INT, 0) < COALESCE((v_slot->>'target')::INT, 1) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Misión incompleta.');
    END IF;

    SELECT * INTO v_qcat FROM public.daily_quest_catalog WHERE quest_id = (v_slot->>'templateId');
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Plantilla de misión inválida.');
    END IF;

    v_money := v_money + v_qcat.money;
    v_bc := v_bc + v_qcat.battle_coins;
    v_quests := jsonb_set(v_quests, ARRAY[p_slot_index::text, 'claimed'], 'true'::jsonb);

    v_save := jsonb_set(jsonb_set(v_save, '{money}', to_jsonb(v_money)), '{battleCoins}', to_jsonb(v_bc));
    UPDATE public.game_saves SET save_data = v_save, last_save_id = v_new_save_id, updated_at = NOW() WHERE user_id = v_user_id;
    UPDATE public.user_daily_quests SET quests_json = v_quests, updated_at = NOW() WHERE user_id = v_user_id;

    RETURN jsonb_build_object('ok', true, 'quests', v_quests, 'money', v_money, 'battleCoins', v_bc, 'last_save_id', v_new_save_id);
  END IF;

  IF p_action = 'reroll_quest' THEN
    IF p_slot_index IS NULL OR p_slot_index < 0 OR p_slot_index >= jsonb_array_length(v_quests) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Índice de misión inválido.');
    END IF;
    IF v_qrow.rerolls_used >= 3 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Límite diario de re-sorteos alcanzado.');
    END IF;
    v_slot := v_quests->p_slot_index;
    IF COALESCE((v_slot->>'claimed')::boolean, false) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'No podés re-sortear una misión reclamada.');
    END IF;

    v_reroll_cost := CASE WHEN v_qrow.rerolls_used < 1 THEN 0 ELSE 1500 END;
    IF v_money < v_reroll_cost THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Dinero insuficiente para re-sortear.');
    END IF;

    SELECT * INTO v_new_template
    FROM public.daily_quest_catalog
    WHERE category = (v_slot->>'category')
      AND quest_id != (v_slot->>'templateId')
    ORDER BY random()
    LIMIT 1;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Sin alternativa disponible en esta categoría.');
    END IF;

    v_money := v_money - v_reroll_cost;
    v_quests := jsonb_set(
      v_quests,
      ARRAY[p_slot_index::text],
      CASE
        WHEN v_new_template.quest_id = 'catch_typed_2' THEN jsonb_build_object(
          'templateId', v_new_template.quest_id,
          'category', v_new_template.category,
          'targetType', (ARRAY['water','normal','grass','poison','bug','flying','rock'])[1 + floor(random() * 7)::int],
          'progress', 0,
          'target', v_new_template.target,
          'claimed', false
        )
        ELSE jsonb_build_object(
          'templateId', v_new_template.quest_id,
          'category', v_new_template.category,
          'progress', 0,
          'target', v_new_template.target,
          'claimed', false
        )
      END
    );

    v_save := jsonb_set(v_save, '{money}', to_jsonb(v_money));
    UPDATE public.game_saves SET save_data = v_save, last_save_id = v_new_save_id, updated_at = NOW() WHERE user_id = v_user_id;
    UPDATE public.user_daily_quests SET quests_json = v_quests, rerolls_used = rerolls_used + 1, updated_at = NOW() WHERE user_id = v_user_id;

    RETURN jsonb_build_object('ok', true, 'quests', v_quests, 'rerolls_used', v_qrow.rerolls_used + 1, 'money', v_money, 'cost', v_reroll_cost, 'last_save_id', v_new_save_id);
  END IF;

  IF p_action = 'claim_chest' THEN
    IF v_qrow.chest_claimed THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Cofre Diario ya reclamado hoy.');
    END IF;
    IF jsonb_array_length(v_quests) != 3 OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_quests) e
      WHERE NOT COALESCE((e->>'claimed')::boolean, false)
    ) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Reclamá las 3 misiones diarias primero.');
    END IF;

    IF random() < 0.10 THEN
      v_item_id := 'vigorcandy';
    ELSE
      SELECT item_id INTO v_item_id FROM public.daily_chest_pool ORDER BY random() LIMIT 1;
    END IF;
    v_money := v_money + 2500;
    v_bc := v_bc + 50;
    v_inv := jsonb_set(v_inv, ARRAY[v_item_id], to_jsonb(COALESCE((v_inv->>v_item_id)::INT, 0) + 1));

    v_save := jsonb_set(jsonb_set(jsonb_set(v_save, '{money}', to_jsonb(v_money)), '{battleCoins}', to_jsonb(v_bc)), '{inventory}', v_inv);
    UPDATE public.game_saves SET save_data = v_save, last_save_id = v_new_save_id, updated_at = NOW() WHERE user_id = v_user_id;
    UPDATE public.user_daily_quests SET chest_claimed = true, updated_at = NOW() WHERE user_id = v_user_id;

    RETURN jsonb_build_object('ok', true, 'item_id', v_item_id, 'money', v_money, 'battleCoins', v_bc, 'inventory', v_inv, 'last_save_id', v_new_save_id);
  END IF;

  RETURN jsonb_build_object('ok', false, 'error', 'Acción diaria no válida.');
END;
$$;

REVOKE ALL ON FUNCTION public.daily_rewards_action(TEXT, INT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.daily_rewards_action(TEXT, INT, TEXT) TO authenticated, service_role;

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261227140000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
