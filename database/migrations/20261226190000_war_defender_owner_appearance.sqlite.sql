-- Migration: 20261226190000_war_defender_owner_appearance.sqlite.sql
-- Description: SQLite companion version bump for pick_random_war_defender owner appearance parity.

INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261226190000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
