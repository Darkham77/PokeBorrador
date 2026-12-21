# Purpose

Domain types, `as const` tuples, and Valibot schemas for Daily Login Stamps, 7-day Action Streaks, and Atomic Daily Quests.

## Ownership

Core Gameplay & Retention Systems.

## Local Contracts

- All reward item identifiers MUST validate against `src/data/inventory/itemIds.ts` (`ItemId`).
- Keep `quests_json` deserialization strictly guarded by `DailyQuestsArraySchema` (Valibot).

## Key Files

- `dailyQuests.ts`: Canonical types, reward contracts, and Valibot schemas.

## Work Guidance

- Never introduce `bottlecap` or `goldbottlecap` into daily reward pools while pending balance.

## Verification

- `npm run test:unit`

## Child DOX Index

- _No subdirectories._
