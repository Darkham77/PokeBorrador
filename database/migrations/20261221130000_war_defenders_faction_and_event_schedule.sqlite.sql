-- Migration (SQLite mirror): 20261221130000_war_defenders_faction_and_event_schedule.sqlite.sql
-- Description: SQLite parity mirror for Plan 05 war_defenders.faction column.

ALTER TABLE war_defenders ADD COLUMN faction TEXT NOT NULL DEFAULT 'union';

CREATE INDEX IF NOT EXISTS idx_war_defenders_week_map_faction
  ON war_defenders (week_id, map_id, faction);

INSERT INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261221130000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;
