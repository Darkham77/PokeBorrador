# Purpose

Pure domain logic for the Kanto Pokémon League (weekly rematch keys, team lookups, and completion rewards).

## Ownership

Core Gameplay & Endgame Progression.

## Local Contracts

- Weekly rematch rewards reset Mondays at 00:00 GMT-3.
- First-time coronation grants `₽25,000 + 300 BC + naturepatch + abilitypill`, unlocks `av-league-champion`, and raises the Level Cap to 100.

## Key Files

- `leagueEngine.ts`: Pure reward resolution and weekly key helpers.

## Work Guidance

- Keep all functions free of Vue/Pinia/DB dependencies.

## Verification

- `npm run test:unit`

## Child DOX Index

- _No subdirectories._
