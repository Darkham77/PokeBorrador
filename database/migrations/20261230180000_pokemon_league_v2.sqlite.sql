-- Migration: 20261230180000_pokemon_league_v2.sqlite.sql
-- Description: Extend hall_of_fame for modes, mutators, turns, MVP, and full serialized teams (SQLite mirror).

ALTER TABLE hall_of_fame ADD COLUMN mode TEXT NOT NULL DEFAULT 'classic';
ALTER TABLE hall_of_fame ADD COLUMN mutators TEXT NOT NULL DEFAULT '[]';
ALTER TABLE hall_of_fame ADD COLUMN turns_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE hall_of_fame ADD COLUMN mvp_species_id TEXT;
ALTER TABLE hall_of_fame ADD COLUMN serialized_team TEXT;

INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261230180000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
