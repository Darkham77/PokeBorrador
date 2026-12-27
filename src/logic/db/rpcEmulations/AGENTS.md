# Purpose

Local SQLite emulation logic for Supabase RPC functions.

## Ownership

Backend / Database Developers.

## Local Contracts

- Implements RPC calls (like inventory trades or marketplace listing updates) locally for offline environments.

## Key Files

- `dailyRpc.ts`: Offline emulation for atomic `daily_rewards_action` RPC.
- `eventRpc.ts`: Module implementation.
- `marketRpc.ts`: Module implementation.
- `presenceAndRoomRpc.ts`: Offline emulations for `fn_get_trade_partner_pokemon`, `fn_get_players_presence`, `fn_join_pvp_room`, `fn_match_ranked_queue`, and `reset_my_war_points_for_faction_change`.
- `profileRpc.ts`: Module implementation.
- `rankedRpc.ts`: Module implementation.
- `saveRpc.ts`: Module implementation.
- `tradeRpc.ts`: Module implementation.
- `warRpc.ts`: Offline emulations for Faction War, Guardians, War Defenders, and War Shop RPCs.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
