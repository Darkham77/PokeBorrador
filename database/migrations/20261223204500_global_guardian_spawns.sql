-- Migration: 20261223204500_global_guardian_spawns.sql
-- Description: Global DB-backed guardian spawns (1 every 2 hours, 12/day) with idempotent RPC, RLS, Realtime, and per-spawn player capture lockout.

CREATE TABLE IF NOT EXISTS public.guardian_spawns (
  id TEXT PRIMARY KEY,
  spawn_date TEXT NOT NULL,
  slot_index INTEGER NOT NULL CHECK (slot_index >= 0 AND slot_index < 12),
  map_id TEXT NOT NULL,
  species_id TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('common', 'rare', 'elite')),
  level INTEGER NOT NULL CHECK (level >= 1 AND level <= 100),
  pts INTEGER NOT NULL CHECK (pts > 0),
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (spawn_date, slot_index)
);

CREATE INDEX IF NOT EXISTS idx_guardian_spawns_date_slot
  ON public.guardian_spawns (spawn_date, slot_index);

ALTER TABLE public.guardian_spawns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read guardian_spawns" ON public.guardian_spawns;
CREATE POLICY "Public read guardian_spawns"
  ON public.guardian_spawns FOR SELECT
  USING (true);

GRANT SELECT ON public.guardian_spawns TO anon, authenticated, service_role;

ALTER TABLE public.guardian_captures
  ADD COLUMN IF NOT EXISTS spawn_id TEXT;

CREATE INDEX IF NOT EXISTS idx_guardian_captures_user_spawn
  ON public.guardian_captures (user_id, spawn_id);

CREATE OR REPLACE FUNCTION public.get_or_create_active_guardian(
  p_spawn_id TEXT,
  p_spawn_date TEXT,
  p_slot_index INTEGER,
  p_map_id TEXT,
  p_species_id TEXT,
  p_tier TEXT,
  p_level INTEGER,
  p_pts INTEGER,
  p_starts_at TEXT,
  p_ends_at TEXT
)
RETURNS public.guardian_spawns
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_row public.guardian_spawns;
BEGIN
  INSERT INTO public.guardian_spawns (
    id,
    spawn_date,
    slot_index,
    map_id,
    species_id,
    tier,
    level,
    pts,
    starts_at,
    ends_at
  )
  VALUES (
    p_spawn_id,
    p_spawn_date,
    p_slot_index,
    p_map_id,
    p_species_id,
    p_tier,
    p_level,
    p_pts,
    p_starts_at,
    p_ends_at
  )
  ON CONFLICT (id) DO NOTHING;

  SELECT *
  INTO v_row
  FROM public.guardian_spawns
  WHERE id = p_spawn_id;

  RETURN v_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_or_create_active_guardian(
  TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, INTEGER, INTEGER, TEXT, TEXT
) TO authenticated, anon, service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'guardian_spawns'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.guardian_spawns;
  END IF;
END;
$$;

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261223204500'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
