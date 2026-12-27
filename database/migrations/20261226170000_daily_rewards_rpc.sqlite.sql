-- Migration: 20261226170000_daily_rewards_rpc.sqlite.sql
-- Description: SQLite companion for Corte C1 — RPC emulated in TypeScript (daily_rewards_action).

INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261226170000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
