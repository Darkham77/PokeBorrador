# Purpose

Static reward and quest pool definitions for Daily Login Stamps, 7-day Action Streaks, and Atomic Daily Quests.

## Ownership

Game Design & Retention Systems.

## Local Contracts

- Every item referenced in rewards MUST be active and validated by the Plan 03 item capability shield.
- Wild battle money multiplier applies strictly when `baseMoney > 0` (Plan 06 parity).

## Key Files

- `dailyLoginData.ts`: Reward tables, quest pool, and reroll constants.

## Work Guidance

- Keep all constants aligned with `src/types/quests/dailyQuests.ts`.

## Verification

- `npm run test:node`
- `npm run test:unit`

## Child DOX Index

- _No subdirectories._
