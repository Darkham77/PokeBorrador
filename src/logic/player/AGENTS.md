# Purpose

Manage the logic and assets of player.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- Follow standard repository modularity guidelines.
- `identityCooldown.ts`: Shared logic and constants (`RENAME_COOLDOWN_DAYS = 30`) enforcing the unified identity cooldown across player profile, name changes, and gender selection in class management. All trainer identity changes must check `canChangeIdentity()` and atomically write `last_renamed_at` across `GameState`, `ProfileStore`, and local storage.
- `classMath.ts`: Pure mathematical formulas for player classes (Team Rocket, Bug Catcher, Trainer, Breeder). Police scaling functions (`calculatePoliceBonusLevel`, `calculatePoliceEffectiveLevel`, `calculatePoliceTeamSize`, `calculatePoliceBail`, `calculatePoliceEncounterChance`) MUST strictly clamp effective levels to `MAX_POKEMON_LEVEL` (100) to prevent engine crashes, legality failures in `@pkmn/sim`, and corrupt saves.
- `classDeploymentEngine.ts`: SSoT deployment engine governing idle expeditions for all 4 classes (`rocket`, `cazabichos`, `entrenador`, `criador`). Handles deployment costs, projected valuations, bug expedition Pokémon generation with IV floors and shiny chance scalers, trainer level-up and battle coins, and breeder Option A rewards (`berrybronze` for 6h, `berrysilver + rarecandy` for 12h, `berrygold + rarecandy x2` for 24h) with zero random IV increments and no restricted items (`everstone`, `bottlecap`, `goldbottlecap`, `destinyknot`, `vigorcandy`).
- `CLASS_BONUS_MIN_LEVEL` (`src/logic/constants/gameplay.ts`): Canonical runtime unlock level-gate SSoT aligned 1:1 with `PLAYER_CLASSES.*.bonusLevels` across all 4 classes (Black Market Lv 10, Extortion Lv 15, Police Steal Lv 20, Field Kit Lv 10, Aroma Lv 15, Master Net Lv 20, Gym Reputation Lv 10, Official Route Lv 15, Double Rival Lv 20, Preserve Item / Vigor / Predict Nature Lv 5, Egg Scanner Lv 10).
- **Cazabichos Capture Streak (SSoT)**: Cap `10`, increments on any capture, grants `+1` IV floor per streak (max `10`), and `+2%` Shiny multiplier per streak (max `1.20x`) applied exclusively to Bug-type wild species via `getCazabichosSpeciesShinyMultiplier` (`encounters.ts`, `fishingEncounterHelper.ts`) and displayed in the battle HUD (`BattleInfoCard.vue`).
- `classMissionsData.ts`: SSoT metadata catalog providing dialogue, activation requirements, reward formulas, and rules text for idle class deployments across all durations (6h, 12h, 24h). All item rewards must specify precise, clean labels (`DetailedMissionReward`) without ambiguous category slashes, and Rocket missions must explicitly state the permanent nature of sacrifices.

## Key Files

- `classEngine.ts`: Module implementation.
- `eventRecovery.ts`: Module implementation.
- `missionRecovery.ts`: Module implementation.
- [`classDeploymentEngine.ts`](./classDeploymentEngine.ts): Module implementation.
- [`classMath.ts`](./classMath.ts): Module implementation.
- [`classMissionsData.ts`](./classMissionsData.ts): Module implementation.
- [`identityCooldown.ts`](./identityCooldown.ts): Module implementation.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run standard validation scripts.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
