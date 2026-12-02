-- Migration: 20261201220300_unwrap_stringified_save_arrays.sql
-- Description: Unwrap any double-serialized JSON array strings in game_saves.save_data (team, box, eggs, daycareWarehouse) for full SQLite/PostgreSQL parity.

DO $$
DECLARE
    v_rec RECORD;
    v_save_data JSONB;
    v_key TEXT;
    v_raw TEXT;
    v_parsed JSONB;
    v_changed BOOLEAN;
    v_keys TEXT[] := ARRAY['team', 'box', 'eggs', 'daycareWarehouse'];
BEGIN
    FOR v_rec IN SELECT user_id, save_data FROM public.game_saves WHERE save_data IS NOT NULL LOOP
        v_save_data := v_rec.save_data::jsonb;
        IF jsonb_typeof(v_save_data) = 'string' THEN
            v_save_data := (v_save_data #>> '{}')::jsonb;
        END IF;

        IF jsonb_typeof(v_save_data) <> 'object' THEN
            CONTINUE;
        END IF;

        v_changed := FALSE;
        FOREACH v_key IN ARRAY v_keys LOOP
            IF jsonb_typeof(v_save_data -> v_key) = 'string' THEN
                v_raw := v_save_data ->> v_key;
                IF left(btrim(v_raw), 1) = '[' THEN
                    BEGIN
                        v_parsed := v_raw::jsonb;
                        IF jsonb_typeof(v_parsed) = 'array' THEN
                            v_save_data := jsonb_set(v_save_data, ARRAY[v_key], v_parsed, false);
                            v_changed := TRUE;
                        END IF;
                    EXCEPTION WHEN OTHERS THEN
                        -- Skip malformed non-JSON text
                    END;
                END IF;
            END IF;
        END LOOP;

        IF v_changed THEN
            UPDATE public.game_saves
            SET save_data = v_save_data
            WHERE user_id = v_rec.user_id;
        END IF;
    END LOOP;
END $$;

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261201220300'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
