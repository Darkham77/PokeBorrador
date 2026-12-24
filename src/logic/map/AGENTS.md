# Purpose

Manage the logic and assets of map.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- Follow standard repository modularity guidelines.
- Keep `territoryEligibility.ts` pure over `MapLocation` without importing `encounterHelpers.ts`, preventing circular dependencies with `useWarStore`.
- In PostgreSQL migrations, wrap `REVOKE EXECUTE ON FUNCTION` for legacy signatures inside `IF to_regprocedure(...) IS NOT NULL THEN ... END IF;` so replays stay idempotent.

- [`classRouteActions.ts`](./classRouteActions.ts): Shared handler for Rocket extortion and Entrenador official route confirmation modals.
- [`territoryEligibility.ts`](./territoryEligibility.ts): Single source of truth for territory flag, war points, and guardian spawn eligibility.
- [`mapNavigationGuard.ts`](./mapNavigationGuard.ts): Module implementation.
- `mapCardHelper.ts`: Module implementation.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run standard validation scripts.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
