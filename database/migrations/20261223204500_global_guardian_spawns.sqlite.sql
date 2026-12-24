-- Migration: 20261223204500_global_guardian_spawns.sqlite.sql
-- Description: Global DB-backed guardian spawns (SQLite mirror) and per-spawn player capture lockout.

CREATE TABLE IF NOT EXISTS guardian_spawns (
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
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (spawn_date, slot_index)
);

CREATE INDEX IF NOT EXISTS idx_guardian_spawns_date_slot
  ON guardian_spawns (spawn_date, slot_index);

ALTER TABLE guardian_captures ADD COLUMN spawn_id TEXT;

CREATE INDEX IF NOT EXISTS idx_guardian_captures_user_spawn
  ON guardian_captures (user_id, spawn_id);

INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261223204500', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
