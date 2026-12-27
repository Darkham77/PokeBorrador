-- Migration: 20261227000000_permanent_fishing_rods_and_mounts.sql
-- Description: Convert consumable fishing rod inventory items into permanent kantoProgress.keyItems,
--              backfill equippedLandMount and equippedFishingRod, drop fishingRodSecs/fishingRodType,
--              and purge any in-transit fishingrod* rows from market_listings, trade_offers, and claim_queue.

DO $$
DECLARE
  v_row RECORD;
  v_save JSONB;
  v_inv JSONB;
  v_kp JSONB;
  v_keys JSONB;
  v_hms JSONB;
  v_has_old BOOLEAN;
  v_has_good BOOLEAN;
  v_has_super BOOLEAN;
  v_has_bike BOOLEAN;
  v_best_rod TEXT;
  v_offer_items JSONB;
  v_request_items JSONB;
BEGIN
  FOR v_row IN SELECT user_id, save_data FROM public.game_saves LOOP
    IF v_row.save_data IS NULL THEN
      CONTINUE;
    END IF;
    BEGIN
      v_save := CASE
        WHEN jsonb_typeof(v_row.save_data) = 'string' THEN (v_row.save_data #>> '{}')::jsonb
        ELSE v_row.save_data::jsonb
      END;
    EXCEPTION WHEN OTHERS THEN
      CONTINUE;
    END;
    IF jsonb_typeof(v_save) != 'object' THEN
      CONTINUE;
    END IF;

    v_inv := CASE WHEN jsonb_typeof(v_save->'inventory') = 'object' THEN v_save->'inventory' ELSE '{}'::jsonb END;
    v_kp := CASE WHEN jsonb_typeof(v_save->'kantoProgress') = 'object' THEN v_save->'kantoProgress'
      ELSE jsonb_build_object('hms', '[]'::jsonb, 'keyItems', '[]'::jsonb, 'storyFlags', '[]'::jsonb, 'completedQuests', '[]'::jsonb, 'activeQuests', '[]'::jsonb)
    END;
    v_keys := CASE WHEN jsonb_typeof(v_kp->'keyItems') = 'array' THEN v_kp->'keyItems' ELSE '[]'::jsonb END;
    v_hms := CASE WHEN jsonb_typeof(v_kp->'hms') = 'array' THEN v_kp->'hms' ELSE '[]'::jsonb END;

    v_has_old := COALESCE((v_inv->>'fishingrod')::numeric, 0) > 0 OR v_keys ? 'fishing_rod';
    v_has_good := COALESCE((v_inv->>'fishingrodgood')::numeric, 0) > 0 OR v_keys ? 'good_rod';
    v_has_super := COALESCE((v_inv->>'fishingrodsuper')::numeric, 0) > 0 OR v_keys ? 'super_rod';
    v_has_bike := COALESCE((v_inv->>'bicycle')::numeric, 0) > 0 OR v_hms ? 'bicycle';

    IF v_has_old AND NOT (v_keys ? 'fishing_rod') THEN
      v_keys := v_keys || jsonb_build_array('fishing_rod');
    END IF;
    IF v_has_good AND NOT (v_keys ? 'good_rod') THEN
      v_keys := v_keys || jsonb_build_array('good_rod');
    END IF;
    IF v_has_super AND NOT (v_keys ? 'super_rod') THEN
      v_keys := v_keys || jsonb_build_array('super_rod');
    END IF;

    v_best_rod := CASE
      WHEN v_has_super THEN 'super'
      WHEN v_has_good THEN 'good'
      WHEN v_has_old THEN 'old'
      ELSE NULL
    END;

    v_inv := v_inv - 'fishingrod' - 'fishingrodgood' - 'fishingrodsuper';
    v_kp := jsonb_set(v_kp, '{keyItems}', v_keys, true);
    v_save := (v_save - 'fishingRodSecs' - 'fishingRodType');
    v_save := jsonb_set(v_save, '{inventory}', v_inv, true);
    v_save := jsonb_set(v_save, '{kantoProgress}', v_kp, true);

    IF NOT (v_save ? 'equippedLandMount') OR COALESCE(v_save->>'equippedLandMount', '') NOT IN ('walk', 'bike') THEN
      v_save := jsonb_set(v_save, '{equippedLandMount}', to_jsonb(CASE WHEN v_has_bike THEN 'bike' ELSE 'walk' END), true);
    END IF;
    IF NOT (v_save ? 'equippedFishingRod') OR COALESCE(v_save->>'equippedFishingRod', '') NOT IN ('old', 'good', 'super') THEN
      IF v_best_rod IS NULL THEN
        v_save := jsonb_set(v_save, '{equippedFishingRod}', 'null'::jsonb, true);
      ELSE
        v_save := jsonb_set(v_save, '{equippedFishingRod}', to_jsonb(v_best_rod), true);
      END IF;
    END IF;

    UPDATE public.game_saves
    SET save_data = v_save,
        last_save_id = gen_random_uuid(),
        updated_at = NOW()
    WHERE user_id = v_row.user_id;
  END LOOP;

  -- Clean escrow/in-transit containers referencing retired consumable fishing rods
  DELETE FROM public.market_listings
  WHERE listing_type = 'item'
    AND (data::jsonb->>'itemId' IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
         OR data::jsonb->>'id' IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
         OR data::jsonb->>'name' IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper'));

  FOR v_row IN
    SELECT id, offer_items, request_items, offer_pokemon, request_pokemon, offer_money, request_money
    FROM public.trade_offers
    WHERE offer_items::text LIKE '%fishingrod%' OR request_items::text LIKE '%fishingrod%'
  LOOP
    v_offer_items := CASE WHEN jsonb_typeof(v_row.offer_items::jsonb) = 'object'
      THEN v_row.offer_items::jsonb - 'fishingrod' - 'fishingrodgood' - 'fishingrodsuper'
      ELSE '{}'::jsonb
    END;
    v_request_items := CASE WHEN jsonb_typeof(v_row.request_items::jsonb) = 'object'
      THEN v_row.request_items::jsonb - 'fishingrod' - 'fishingrodgood' - 'fishingrodsuper'
      ELSE '{}'::jsonb
    END;
    IF v_offer_items = '{}'::jsonb
       AND v_request_items = '{}'::jsonb
       AND v_row.offer_pokemon IS NULL
       AND v_row.request_pokemon IS NULL
       AND COALESCE(v_row.offer_money, 0) = 0
       AND COALESCE(v_row.request_money, 0) = 0 THEN
      DELETE FROM public.trade_offers WHERE id = v_row.id;
    ELSE
      UPDATE public.trade_offers
      SET offer_items = v_offer_items,
          request_items = v_request_items,
          updated_at = NOW()
      WHERE id = v_row.id;
    END IF;
  END LOOP;

  DELETE FROM public.claim_queue
  WHERE asset_data::jsonb->>'itemId' IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
     OR asset_data::jsonb->>'id' IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
     OR asset_data::jsonb->>'name' IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
     OR asset_data::jsonb->'data'->>'itemId' IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
     OR asset_data::jsonb->'data'->>'id' IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
     OR asset_data::jsonb->'data'->>'name' IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper');
END;
$$;

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261227000000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
