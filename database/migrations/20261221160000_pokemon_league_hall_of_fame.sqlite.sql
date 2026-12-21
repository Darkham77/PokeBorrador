-- Migration: 20261221160000_pokemon_league_hall_of_fame.sqlite.sql
-- Description: Expansion Plan 02 — Kanto Pokémon League Hall of Fame table (SQLite mirror).

CREATE TABLE IF NOT EXISTS hall_of_fame (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  trainer_name TEXT NOT NULL,
  tier TEXT NOT NULL,
  run_number INTEGER NOT NULL DEFAULT 1,
  team_data TEXT NOT NULL,
  inducted_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hall_of_fame_user_id
  ON hall_of_fame (user_id, inducted_at DESC);

INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261221160000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
