-- Migration: 20261228171000_faction_change_monthly_cooldown.sqlite.sql
-- Description: SQLite companion for war_factions.last_changed_at monthly faction-change cooldown column.

ALTER TABLE war_factions ADD COLUMN last_changed_at TEXT;

INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261228171000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
