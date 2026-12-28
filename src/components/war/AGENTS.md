# Purpose

Manage the logic and assets of war.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- Follow standard repository modularity guidelines.
- **Read-Only Defender Management**: `WarDashboard.vue`, `WarDefendersSummaryCard.vue`, and `MapControlList.vue` must never expose `assignDefender` or `removeDefender` actions; players must visit each route's physical flag.
- **Territory Eligibility SSoT**: `MapControlList.vue` must filter Kanto maps using `isTerritoryEligibleMap` so listed territories match `territory_eligible_maps` and Kanto map war flags 1:1.
- **Faction Change Monthly Cooldown**: Switching factions costs `FACTION_CHANGE_COST` (25,000), resets weekly points, returns escrowed defenders, and enforces a once-per-calendar-month (GMT-3) cooldown via `war_factions.last_changed_at`.

## Key Files

- `MapControlList.vue`: Module implementation.
- `WarDashboard.vue`: Module implementation.
- `WarDefendersSummaryCard.vue`: Shared read-only summary card for deployed route defenders, weekly cap progress, and free slot route chips.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run standard validation scripts.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
