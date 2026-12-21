-- Migration (SQLite mirror): 20261221140000_pvp_ranked_matchmaking_rpc.sqlite.sql
-- Description: Bump monotonic DB version for Plan 08 ranked matchmaking RPC.

INSERT INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261221140000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;
