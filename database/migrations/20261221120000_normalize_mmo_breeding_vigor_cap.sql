-- Migration: 20261221120000_normalize_mmo_breeding_vigor_cap.sql
-- Description: Plan 04B — Cap existing Pokémon vigor/maxVigor to 6 (MMO breeding balance).
--              Never deletes any Pokémon.

DO $$
DECLARE
  v_row RECORD;
  v_save JSONB;
  v_team JSONB;
  v_box JSONB;
BEGIN
  FOR v_row IN SELECT user_id, save_data FROM public.game_saves WHERE save_data IS NOT NULL LOOP
    v_save := v_row.save_data;

    IF jsonb_typeof(v_save->'team') = 'array' THEN
      SELECT COALESCE(
        jsonb_agg(
          CASE
            WHEN jsonb_typeof(elem) = 'object' THEN
              jsonb_set(
                jsonb_set(
                  elem,
                  '{maxVigor}',
                  to_jsonb(LEAST(6, COALESCE((elem->>'maxVigor')::int, 6)))
                ),
                '{vigor}',
                to_jsonb(LEAST(6, COALESCE((elem->>'vigor')::int, 6)))
              )
            ELSE elem
          END
        ),
        '[]'::jsonb
      ) INTO v_team
      FROM jsonb_array_elements(v_save->'team') AS elem;
      v_save := jsonb_set(v_save, '{team}', v_team);
    END IF;

    IF jsonb_typeof(v_save->'box') = 'array' THEN
      SELECT COALESCE(
        jsonb_agg(
          CASE
            WHEN jsonb_typeof(elem) = 'object' THEN
              jsonb_set(
                jsonb_set(
                  elem,
                  '{maxVigor}',
                  to_jsonb(LEAST(6, COALESCE((elem->>'maxVigor')::int, 6)))
                ),
                '{vigor}',
                to_jsonb(LEAST(6, COALESCE((elem->>'vigor')::int, 6)))
              )
            ELSE elem
          END
        ),
        '[]'::jsonb
      ) INTO v_box
      FROM jsonb_array_elements(v_save->'box') AS elem;
      v_save := jsonb_set(v_save, '{box}', v_box);
    END IF;

    UPDATE public.game_saves SET save_data = v_save WHERE user_id = v_row.user_id;
  END LOOP;
END $$;

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261221120000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
