# War System Manual (Poké Vicio)

This manual documents the faction rules, the map dominance system, and the war economy.

## ⚔️ Factions and Teams

### 1. Available Factions

There are strictly two canonical factions in Poké Vicio (`FACTION_IDS` in `src/types/system/game.ts`):

- **Union (`'union'`)**: Loyal to the Pokémon League, cooperation, and regional order.
- **Poder (`'poder'`)**: Seek strength and dominance above all else.

_(Note: Rocket is a specialized player class (`PlayerClassId: 'rocket'`), not a war faction)._

### 2. Changing Factions

- **Cost**: 25,000 PokéDollars.
- **Penalty**: Changing factions resets all points accumulated in the current week.

---

## 🗺️ Dominance and War Points

### 1. Earning Points (PT)

Points are earned for activities on disputed maps:

- **Catch**: 5 PT base.
- **Trainer Win**: 8 PT.
- **Guardian**: 150 PT (common), 300 PT (rare), 750 PT (elite).

### 2. Daily Limits (Daily Cap)

- **Per Map**: Maximum 300 PT per map per day to prevent abuse of a single area.
- **War Coins**: Maximum 50 coins per day (1 coin for every 10 PT earned).

### 3. Dispute Phase vs. Dominance Phase

- **Monday to Friday**: Dispute Phase (points accumulate).
- **Saturday and Sunday**: Dominance Phase (the winning faction controls the map's benefits).

---

## 🏆 Weekly Rewards

At the end of the week (Sunday 23:59), War Coins are distributed according to individual performance:

- **Milestone 1 (1 PT)**: 10 Coins.
- **Milestone 2 (101 PT)**: 35 Coins.
- **Milestone 3 (501 PT)**: 75 Coins.
- **Milestone 4 (1501 PT)**: 150 Coins.
- **Winner Bonus**: +50 Coins if your faction dominated more than 50% of the maps.

---

## 🐉 Guardian System

### 1. Global Schedule & Appearance

- **DB-backed global event**: Stored in `guardian_spawns` and created idempotently via `get_or_create_active_guardian` (PostgreSQL + SQLite WASM parity).
- **12 exclusive windows per day**: Only **1 active guardian** exists at a time across the entire game, rotating every **2 hours** in GMT-3 (`00:00`, `02:00`, …, `22:00`).
- **Live Radio Broadcast**: Each new spawn triggers `useRadioStore().broadcast({ kind: 'guardian', speciesName, routeName })` once per `spawn_id`, synchronized via server-time rotation timer and Supabase Realtime.
- **Encounter Rate**: **8%** (`GUARDIAN_ENCOUNTER_CHANCE_PERCENT = 0.08`) on the active guardian's route.
- **Individual Stats**: Species, route, level, and tier are shared globally; IVs (floor `12` + double roll via `generateIvPure`), nature, and shiny roll are individual per player.

### 2. Catch vs. Defeat

- **Catch**: Grants 100% of the guardian's war points (during Dispute Phase, Mon–Fri).
- **Defeat**: Grants 70% of the points.
- **Limit**: Each player can claim each global spawn (`spawn_id`) once per 2-hour block. Fleeing or losing allows retrying until the block ends.
