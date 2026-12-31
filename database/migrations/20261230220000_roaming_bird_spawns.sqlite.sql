-- Migration: 20261230220000_roaming_bird_spawns.sqlite.sql
-- Description: Global DB-backed roaming bird spawns (SQLite mirror).

CREATE TABLE IF NOT EXISTS roaming_bird_spawns (
  id TEXT PRIMARY KEY,
  spawn_date TEXT NOT NULL,
  slot_index INTEGER NOT NULL CHECK (slot_index >= 0 AND slot_index < 4),
  species_id TEXT NOT NULL CHECK (species_id IN ('articuno', 'zapdos', 'moltres')),
  route_id TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (spawn_date, slot_index)
);

CREATE INDEX IF NOT EXISTS idx_roaming_bird_spawns_date_slot
  ON roaming_bird_spawns (spawn_date, slot_index);

UPDATE game_saves
SET save_data = json_remove(save_data, '$.inventory.ticketcerulean', '$.ceruleanTicketSecs')
WHERE json_extract(save_data, '$.ceruleanTicketSecs') IS NOT NULL
   OR json_extract(save_data, '$.inventory.ticketcerulean') IS NOT NULL;

INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261230220000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
