-- Migration: 20261224001000_harden_war_points_rpc.sqlite.sql
-- Description: SQLite mirror for war_user_daily_cap and unique indexes matching PostgreSQL hardening.

CREATE TABLE IF NOT EXISTS war_user_daily_cap (
  user_id TEXT NOT NULL,
  map_id TEXT NOT NULL,
  cap_date TEXT NOT NULL,
  points_earned INTEGER NOT NULL DEFAULT 0 CHECK (points_earned >= 0 AND points_earned <= 300),
  updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (user_id, map_id, cap_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_guardian_captures_unique_user_spawn
  ON guardian_captures (user_id, spawn_id)
  WHERE spawn_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_war_user_points_unique_user_map_week
  ON war_user_points (user_id, map_id, week_id);

INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261224001000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
