/**
 * schema.ts
 * Database schema definitions for SQLite local mode.
 * Synchronized with database/migrations and database/schemas.
 */

export const DEFAULT_DB_ELO_RATING = 1000;
export const DEFAULT_GUARDIAN_POINTS = 150;
export const DEFAULT_EGG_HATCH_STEPS = 1000;

export const TABLES_SCHEMA = [
  // no-domain: Non-domain utility collection or data structure
  `profiles (id TEXT PRIMARY KEY, username TEXT, email TEXT, trainer_level INTEGER DEFAULT 1, player_class TEXT, faction TEXT, nick_style TEXT, avatar_style TEXT, gender TEXT DEFAULT 'h', role TEXT DEFAULT 'user', elo_rating INTEGER DEFAULT ${DEFAULT_DB_ELO_RATING}, pvp_wins INTEGER DEFAULT 0, pvp_losses INTEGER DEFAULT 0, pvp_draws INTEGER DEFAULT 0, badges INTEGER DEFAULT 0, current_session_id TEXT, db_version INTEGER DEFAULT 1, last_renamed_at TEXT, created_at TEXT, updated_at TEXT, is_banned BOOLEAN DEFAULT FALSE, ban_reason TEXT, playtime INTEGER DEFAULT 0, last_played_at TEXT, ranked_max_elo INTEGER DEFAULT ${DEFAULT_DB_ELO_RATING}, class_level INTEGER DEFAULT 1, box_count INTEGER DEFAULT 0, longest_streak INTEGER DEFAULT 0, shiny_count INTEGER DEFAULT 0, max_damage INTEGER DEFAULT 0, total_battles INTEGER DEFAULT 0, trade_volume INTEGER DEFAULT 0, capture_attempts INTEGER DEFAULT 0, capture_successes INTEGER DEFAULT 0)`, // text-ok: UI text display localization string
  'game_saves (user_id TEXT PRIMARY KEY, save_data TEXT, last_save_id TEXT, updated_at TEXT)',
  "friendships (id INTEGER PRIMARY KEY AUTOINCREMENT, requester_id TEXT, addressee_id TEXT, status TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  "battle_invites (id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id TEXT, challenger_id TEXT, opponent_id TEXT, status TEXT, config TEXT, room_code TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  `ranked_queue (user_id TEXT PRIMARY KEY, elo INTEGER DEFAULT ${DEFAULT_DB_ELO_RATING}, status TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`,
  "global_chat_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, username TEXT, message TEXT, player_class TEXT, trainer_level INTEGER, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  'passive_teams (user_id TEXT PRIMARY KEY, team_data TEXT, elo_rating INTEGER DEFAULT 1000, is_active BOOLEAN DEFAULT 0, updated_at TEXT)',
  "passive_battle_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, opponent_id TEXT, result TEXT, report_data TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  "daycare_slots (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT, pokemon_id TEXT, slot_index INTEGER, deposited_at TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  "daycare_upgrades (player_id TEXT PRIMARY KEY, egg_capacity INTEGER DEFAULT 1, slot_boost INTEGER DEFAULT 0, updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  "pokedex_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT, pokemon_id INTEGER, status TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  "trade_offers (id TEXT PRIMARY KEY, sender_id TEXT, receiver_id TEXT, offer_pokemon TEXT, offer_items TEXT, offer_money INTEGER DEFAULT 0, request_pokemon TEXT, request_items TEXT, request_money INTEGER DEFAULT 0, message TEXT, status TEXT DEFAULT 'pending', created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  'events_config (id TEXT PRIMARY KEY, name TEXT, description TEXT, icon TEXT, type TEXT, config TEXT, active BOOLEAN, manual BOOLEAN, start_at TEXT, end_at TEXT, schedule TEXT, last_awarded_at TEXT, updated_at TEXT)',
  "chat_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, senderId TEXT, senderName TEXT, message TEXT, type TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  "market_listings (id INTEGER PRIMARY KEY AUTOINCREMENT, seller_id TEXT, seller_name TEXT, listing_type TEXT, data TEXT, price INTEGER, status TEXT, buyer_id TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  'ranked_rules_config (id TEXT PRIMARY KEY, season_name TEXT, config TEXT, last_awarded_at TEXT, updated_at TEXT)',
  "war_dominance (week_id TEXT, map_id TEXT, winner_faction TEXT, union_points INTEGER DEFAULT 0, poder_points INTEGER DEFAULT 0, resolved_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')), PRIMARY KEY (week_id, map_id))",
  "war_points (id INTEGER PRIMARY KEY AUTOINCREMENT, week_id TEXT, map_id TEXT, faction TEXT, points INTEGER DEFAULT 0, updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')), UNIQUE (week_id, map_id, faction))",
  'war_user_points (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, map_id TEXT, week_id TEXT, points INTEGER DEFAULT 0, faction TEXT, updated_at TEXT, UNIQUE (user_id, map_id, week_id))',
  "war_user_daily_cap (user_id TEXT NOT NULL, map_id TEXT NOT NULL, cap_date TEXT NOT NULL, points_earned INTEGER NOT NULL DEFAULT 0 CHECK (points_earned >= 0 AND points_earned <= 300), updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')), PRIMARY KEY (user_id, map_id, cap_date))",
  'war_coins (user_id TEXT PRIMARY KEY, total_earned INTEGER DEFAULT 0, total_spent INTEGER DEFAULT 0, updated_at TEXT)',
  `guardian_captures (capture_date TEXT, map_id TEXT, user_id TEXT, winner_faction TEXT, pts_awarded INTEGER DEFAULT ${DEFAULT_GUARDIAN_POINTS}, spawn_id TEXT, captured_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')), PRIMARY KEY (capture_date, map_id, user_id))`,
  `guardian_spawns (id TEXT PRIMARY KEY, spawn_date TEXT NOT NULL, slot_index INTEGER NOT NULL CHECK (slot_index >= 0 AND slot_index < 12), map_id TEXT NOT NULL, species_id TEXT NOT NULL, tier TEXT NOT NULL CHECK (tier IN ('common', 'rare', 'elite')), level INTEGER NOT NULL CHECK (level >= 1 AND level <= 100), pts INTEGER NOT NULL CHECK (pts > 0), starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')), UNIQUE (spawn_date, slot_index))`,
  `eggs (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT, egg_id TEXT, steps_remaining INTEGER DEFAULT ${DEFAULT_EGG_HATCH_STEPS}, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))`,
  "awards (id TEXT PRIMARY KEY, event_id TEXT, winner_id TEXT, winner_email TEXT, winner_name TEXT, rank TEXT, category_id TEXT, category_name TEXT, prize TEXT, awarded_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')), claimed BOOLEAN DEFAULT 0, claimed_at TEXT, received_at TEXT)",
  "competition_entries (id TEXT PRIMARY KEY, event_id TEXT, category_id TEXT DEFAULT 'ivs', player_id TEXT, player_name TEXT, player_email TEXT, pokemon_uid TEXT, data TEXT, submitted_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  "competition_results (id TEXT PRIMARY KEY, event_id TEXT, winners TEXT, ended_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  "war_factions (user_id TEXT PRIMARY KEY, email TEXT, faction TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  "war_defenders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, map_id TEXT, faction TEXT NOT NULL DEFAULT 'union', pokemon_uid TEXT, pokemon_data TEXT, wins_count INTEGER DEFAULT 0, week_id TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  "claim_queue (id TEXT PRIMARY KEY, user_id TEXT, source_type TEXT, source_id TEXT, asset_data TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')))",
  'system_config (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)',
  'config (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)',
  "battle_replays (id TEXT PRIMARY KEY, battle_code TEXT UNIQUE NOT NULL, season_id TEXT NOT NULL, theme_id TEXT NOT NULL, p1_user_id TEXT, p2_user_id TEXT, p1_data TEXT NOT NULL, p2_data TEXT NOT NULL, turns_count INTEGER NOT NULL DEFAULT 0, winner_side TEXT NOT NULL, choice_stream TEXT NOT NULL DEFAULT '[]', initial_seed TEXT NOT NULL DEFAULT '[0,0,0,0]', is_top10_archived INTEGER NOT NULL DEFAULT 0, views_count INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP)",
  'user_daily_stamps (user_id TEXT PRIMARY KEY, current_stamp_day INTEGER NOT NULL DEFAULT 0, last_stamp_date TEXT, total_cycles_completed INTEGER NOT NULL DEFAULT 0, action_streak_days INTEGER NOT NULL DEFAULT 0, last_action_date TEXT, first_capture_date TEXT, first_win_date TEXT, day7_bonus_claimed_date TEXT, updated_at TEXT NOT NULL)',
  'user_daily_quests (user_id TEXT PRIMARY KEY, quest_date TEXT NOT NULL, quests_json TEXT NOT NULL, rerolls_used INTEGER NOT NULL DEFAULT 0, chest_claimed INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)',
  'hall_of_fame (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, trainer_name TEXT NOT NULL, tier TEXT NOT NULL, run_number INTEGER NOT NULL DEFAULT 1, team_data TEXT NOT NULL, inducted_at TEXT NOT NULL)'
] as const;
