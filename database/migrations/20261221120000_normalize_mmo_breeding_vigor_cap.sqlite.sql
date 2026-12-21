-- Migration (SQLite mirror): 20261221120000_normalize_mmo_breeding_vigor_cap.sqlite.sql
-- Description: Bump monotonic DB version for Plan 04B vigor normalization.

INSERT INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261221120000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;
