-- Migration (SQLite mirror): 20261220220000_security_rpc_parity_and_fixes.sqlite.sql
-- Description: SQLite parity mirror for Plan 01 schema updates (battle_invites.room_code, awards metadata).

ALTER TABLE battle_invites ADD COLUMN room_code TEXT;

CREATE INDEX IF NOT EXISTS idx_battle_invites_room_code ON battle_invites (room_code);

ALTER TABLE awards ADD COLUMN rank TEXT;
ALTER TABLE awards ADD COLUMN category_id TEXT;
ALTER TABLE awards ADD COLUMN category_name TEXT;

INSERT INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261220220000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;
