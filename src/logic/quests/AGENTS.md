# Purpose

Pure, Vue-free domain engine for Daily Login Stamps, 7-day Action Streaks, and deterministic Atomic Daily Quests.

## Ownership

Core Gameplay & Retention Systems.

## Local Contracts

- All date keys MUST use `America/Argentina/Buenos_Aires` (GMT-3) via `Temporal.PlainDate`.
- Missing days never reset `currentStampDay`; only `actionStreakDays` resets when gap > 1 calendar day.
- Wild battle money multiplier yields `0` (`baseMoney = 0`, Plan 06 parity).

## Key Files

- `dailyQuestsEngine.ts`: Deterministic PRNG quest generation, reroll pricing, stamp/streak transitions, and event progress reducers.
- `dailyLoginAutoPrompt.ts`: Daily login modal auto-prompt gating and session deduplication helper.

## Work Guidance

- Keep all functions pure and deterministic using `hashString` + `mulberry32`.

## Verification

- `npm run test:unit`

## Child DOX Index

- _No subdirectories._
