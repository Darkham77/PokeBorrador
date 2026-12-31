-- Migration: 20261230220000_roaming_bird_spawns.sql
-- Description: Global DB-backed roaming bird spawns (1 every 6 hours, 4/day) with idempotent RPC and RLS.

CREATE TABLE IF NOT EXISTS public.roaming_bird_spawns (
  id TEXT PRIMARY KEY,
  spawn_date TEXT NOT NULL,
  slot_index INTEGER NOT NULL CHECK (slot_index >= 0 AND slot_index < 4),
  species_id TEXT NOT NULL CHECK (species_id IN ('articuno', 'zapdos', 'moltres')),
  route_id TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (spawn_date, slot_index)
);

CREATE INDEX IF NOT EXISTS idx_roaming_bird_spawns_date_slot
  ON public.roaming_bird_spawns (spawn_date, slot_index);

ALTER TABLE public.roaming_bird_spawns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read roaming_bird_spawns" ON public.roaming_bird_spawns;
CREATE POLICY "Public read roaming_bird_spawns"
  ON public.roaming_bird_spawns FOR SELECT
  USING (true);

GRANT SELECT ON public.roaming_bird_spawns TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_or_create_active_roaming_bird(
  p_spawn_id TEXT,
  p_spawn_date TEXT,
  p_slot_index INTEGER,
  p_species_id TEXT,
  p_route_id TEXT,
  p_starts_at TEXT,
  p_ends_at TEXT
)
RETURNS public.roaming_bird_spawns
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_row public.roaming_bird_spawns;
BEGIN
  INSERT INTO public.roaming_bird_spawns (
    id,
    spawn_date,
    slot_index,
    species_id,
    route_id,
    starts_at,
    ends_at
  )
  VALUES (
    p_spawn_id,
    p_spawn_date,
    p_slot_index,
    p_species_id,
    p_route_id,
    p_starts_at,
    p_ends_at
  )
  ON CONFLICT (spawn_date, slot_index) DO NOTHING;

  SELECT *
  INTO v_row
  FROM public.roaming_bird_spawns
  WHERE spawn_date = p_spawn_date AND slot_index = p_slot_index;

  RETURN v_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_or_create_active_roaming_bird(
  TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT
) TO authenticated, anon, service_role;

UPDATE public.game_saves
SET save_data = save_data #- '{inventory,ticketcerulean}' #- '{ceruleanTicketSecs}'
WHERE save_data ? 'ceruleanTicketSecs'
   OR (save_data->'inventory') ? 'ticketcerulean';

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261230220000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
