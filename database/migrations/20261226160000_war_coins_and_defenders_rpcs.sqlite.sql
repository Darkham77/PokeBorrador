-- Migration: 20261226160000_war_coins_and_defenders_rpcs.sqlite.sql
-- Description: SQLite companion for Corte B1 — war_coins SSoT (recreated with CHECKs & balance),
--              war_weekly_claims, war_defender_daily_rewards, war_defender_battle_log,
--              and war_defenders slot_index constraints.

-- 1. Ensure war_coins exists, then recreate with balance, points_remainder, daily_coins_date, daily_coins_earned
CREATE TABLE IF NOT EXISTS war_coins (
  user_id TEXT PRIMARY KEY,
  total_earned INTEGER NOT NULL DEFAULT 0,
  total_spent INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS war_coins_new (
  user_id TEXT PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  total_earned INTEGER NOT NULL DEFAULT 0,
  total_spent INTEGER NOT NULL DEFAULT 0,
  points_remainder INTEGER NOT NULL DEFAULT 0 CHECK (points_remainder >= 0 AND points_remainder < 10),
  daily_coins_date TEXT,
  daily_coins_earned INTEGER NOT NULL DEFAULT 0 CHECK (daily_coins_earned >= 0 AND daily_coins_earned <= 50),
  updated_at TEXT
);

INSERT OR IGNORE INTO war_coins_new (user_id, balance, total_earned, total_spent, updated_at)
SELECT
  user_id,
  MAX(0, COALESCE(total_earned, 0) - COALESCE(total_spent, 0)),
  MAX(0, COALESCE(total_earned, 0)),
  MAX(0, COALESCE(total_spent, 0)),
  updated_at
FROM war_coins;

INSERT OR IGNORE INTO war_coins_new (user_id, balance, total_earned, total_spent, updated_at)
SELECT
  user_id,
  MIN(100000, MAX(0, COALESCE(CAST(json_extract(save_data, '$.warCoins') AS INTEGER), 0))),
  MIN(100000, MAX(0, COALESCE(CAST(json_extract(save_data, '$.warCoins') AS INTEGER), 0))),
  0,
  strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
FROM game_saves
WHERE save_data IS NOT NULL AND json_valid(save_data);

DROP TABLE war_coins;
ALTER TABLE war_coins_new RENAME TO war_coins;

-- 2. Weekly claims ledger, defender daily cap, and battle dedup log
CREATE TABLE IF NOT EXISTS war_weekly_claims (
  user_id TEXT NOT NULL,
  week_id TEXT NOT NULL,
  claim_type TEXT NOT NULL CHECK (claim_type IN ('milestone', 'defenders')),
  coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
  claimed_at TEXT NOT NULL,
  PRIMARY KEY (user_id, week_id, claim_type)
);

CREATE TABLE IF NOT EXISTS war_defender_daily_rewards (
  user_id TEXT NOT NULL,
  reward_date TEXT NOT NULL,
  wins_count INTEGER NOT NULL DEFAULT 0 CHECK (wins_count >= 0),
  coins_awarded INTEGER NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0 AND coins_awarded <= 10),
  PRIMARY KEY (user_id, reward_date)
);

CREATE TABLE IF NOT EXISTS war_defender_battle_log (
  attacker_id TEXT NOT NULL,
  defender_id TEXT NOT NULL,
  reward_date TEXT NOT NULL,
  attacker_won INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (attacker_id, defender_id, reward_date)
);

-- 3. Ensure war_defenders exists, then recreate with TEXT UUID PK, slot_index & UNIQUE/CHECK constraints
CREATE TABLE IF NOT EXISTS war_defenders (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  map_id TEXT,
  faction TEXT,
  pokemon_uid TEXT,
  pokemon_data TEXT,
  wins_count INTEGER DEFAULT 0,
  week_id TEXT,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS war_defenders_new (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  map_id TEXT,
  faction TEXT NOT NULL DEFAULT 'union' CHECK (faction IN ('union', 'poder')),
  pokemon_uid TEXT,
  pokemon_data TEXT,
  wins_count INTEGER DEFAULT 0 CHECK (wins_count >= 0),
  week_id TEXT,
  slot_index INTEGER NOT NULL DEFAULT 0 CHECK (slot_index >= 0 AND slot_index <= 2),
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (user_id, week_id, pokemon_uid),
  UNIQUE (user_id, week_id, map_id, slot_index)
);

WITH numbered AS (
  SELECT
    id,
    user_id,
    map_id,
    faction,
    pokemon_uid,
    pokemon_data,
    wins_count,
    week_id,
    created_at,
    ROW_NUMBER() OVER (PARTITION BY user_id, week_id, map_id ORDER BY created_at ASC, id ASC) - 1 AS new_slot
  FROM war_defenders
)
INSERT OR IGNORE INTO war_defenders_new (
  id, user_id, map_id, faction, pokemon_uid, pokemon_data, wins_count, week_id, slot_index, created_at
)
SELECT
  CAST(id AS TEXT),
  user_id,
  map_id,
  CASE WHEN faction IN ('union', 'poder') THEN faction ELSE 'union' END,
  pokemon_uid,
  pokemon_data,
  MAX(0, COALESCE(wins_count, 0)),
  week_id,
  MIN(2, MAX(0, new_slot)),
  created_at
FROM numbered;

DROP TABLE war_defenders;
ALTER TABLE war_defenders_new RENAME TO war_defenders;

-- 4. Bump monotonic DB version
INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261226160000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
