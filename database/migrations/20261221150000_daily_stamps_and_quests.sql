-- Migration: 20261221150000_daily_stamps_and_quests.sql
-- Description: Expansion Plan 01 — Daily Login Stamps, 7-day Action Streak, and Atomic Daily Quests.

CREATE TABLE IF NOT EXISTS public.user_daily_stamps (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  current_stamp_day INTEGER NOT NULL DEFAULT 0,
  last_stamp_date TEXT,
  total_cycles_completed INTEGER NOT NULL DEFAULT 0,
  action_streak_days INTEGER NOT NULL DEFAULT 0,
  last_action_date TEXT,
  first_capture_date TEXT,
  first_win_date TEXT,
  day7_bonus_claimed_date TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_daily_quests (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  quest_date TEXT NOT NULL,
  quests_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  rerolls_used INTEGER NOT NULL DEFAULT 0,
  chest_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_daily_stamps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_daily_quests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_daily_stamps_select_own" ON public.user_daily_stamps;
CREATE POLICY "user_daily_stamps_select_own"
  ON public.user_daily_stamps FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_daily_stamps_insert_own" ON public.user_daily_stamps;
CREATE POLICY "user_daily_stamps_insert_own"
  ON public.user_daily_stamps FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_daily_stamps_update_own" ON public.user_daily_stamps;
CREATE POLICY "user_daily_stamps_update_own"
  ON public.user_daily_stamps FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_daily_quests_select_own" ON public.user_daily_quests;
CREATE POLICY "user_daily_quests_select_own"
  ON public.user_daily_quests FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_daily_quests_insert_own" ON public.user_daily_quests;
CREATE POLICY "user_daily_quests_insert_own"
  ON public.user_daily_quests FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_daily_quests_update_own" ON public.user_daily_quests;
CREATE POLICY "user_daily_quests_update_own"
  ON public.user_daily_quests FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261221150000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
