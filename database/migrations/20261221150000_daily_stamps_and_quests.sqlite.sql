-- Migration: 20261221150000_daily_stamps_and_quests.sqlite.sql
-- Description: Expansion Plan 01 — Daily Login Stamps, 7-day Action Streak, and Atomic Daily Quests (SQLite mirror).

CREATE TABLE IF NOT EXISTS user_daily_stamps (
  user_id TEXT PRIMARY KEY,
  current_stamp_day INTEGER NOT NULL DEFAULT 0,
  last_stamp_date TEXT,
  total_cycles_completed INTEGER NOT NULL DEFAULT 0,
  action_streak_days INTEGER NOT NULL DEFAULT 0,
  last_action_date TEXT,
  first_capture_date TEXT,
  first_win_date TEXT,
  day7_bonus_claimed_date TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_daily_quests (
  user_id TEXT PRIMARY KEY,
  quest_date TEXT NOT NULL,
  quests_json TEXT NOT NULL,
  rerolls_used INTEGER NOT NULL DEFAULT 0,
  chest_claimed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261221150000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
