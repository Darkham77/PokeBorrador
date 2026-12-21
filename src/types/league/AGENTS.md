# Purpose

Domain types and `as const` tuples for the Kanto Pokémon League (Elite Four, Champion, and Hall of Fame).

## Ownership

Core Gameplay & Endgame Progression.

## Local Contracts

- All species MUST be within `ENABLED_POKEMON_IDS` and all held/reward items within active `ItemId` entries.

## Key Files

- `league.ts`: League challengers, tiers, rewards, active run, and Hall of Fame types.

## Work Guidance

- Keep all challenger IDs and tiers derived from canonical `as const` tuples.

## Verification

- `npm run test:unit`

## Child DOX Index

- _No subdirectories._
