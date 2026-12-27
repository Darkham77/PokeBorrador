-- Migration: 20261226180000_war_defenders_escrow_and_random_rpc.sqlite.sql
-- Description: SQLite companion for war_defenders returned_at escrow lifecycle column.

ALTER TABLE war_defenders ADD COLUMN returned_at TEXT;

INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261226180000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
