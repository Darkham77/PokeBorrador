# Purpose

Unit test suites for pure domain logic modules under `src/logic/`.

## Ownership

Core Architecture & Testing Team.

## Local Contracts

- Tests in this directory must remain hermetic, deterministic, and independent of browser or database state.

## Key Files

- `gauntletReloadPersistence.spec.ts`: Unit and reload persistence checks for gauntlet battle serialization, Valibot schema validation, and session restoration.
- `obedienceEngine.test.ts`: Hermetic tests for badge obedience caps, `+10%` per-level disobedience chance, lazy roll consumption, and localized loafing outcomes.

## Work Guidance

- Keep assertions deterministic using explicit seeded or scripted roll callbacks.

## Verification

- Run via `npm run test:unit`.
