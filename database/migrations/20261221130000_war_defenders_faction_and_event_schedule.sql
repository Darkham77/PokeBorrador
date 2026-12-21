-- Migration: 20261221130000_war_defenders_faction_and_event_schedule.sql
-- Description: Plan 05 — Add faction column to war_defenders for rival filtering,
--              and align guerra_facciones_mensual to Thu-Fri with warPointsMult: 2.

ALTER TABLE public.war_defenders
  ADD COLUMN IF NOT EXISTS faction TEXT NOT NULL DEFAULT 'union';

CREATE INDEX IF NOT EXISTS idx_war_defenders_week_map_faction
  ON public.war_defenders (week_id, map_id, faction);

UPDATE public.events_config
SET config = COALESCE(config, '{}'::jsonb) || '{"warPointsMult": 2}'::jsonb,
    updated_at = NOW()
WHERE id = 'guerra_facciones_mensual';

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261221130000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
