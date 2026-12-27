# Purpose

Security, RLS, trigger, RPC, and MMO launch hardening verification tests.

## Ownership

Core Architecture & Security Team.

## Local Contracts

- PostgreSQL security tests run against real non-superuser roles (`anon`, `authenticated`) inside rolled-back transactions with savepoints.
- SQLite parity tests run against real `node:sqlite` instances hydrated with `TABLES_SCHEMA` and migrations.

## Key Files

- [`mmo_security_and_rpcs.test.ts`](./mmo_security_and_rpcs.test.ts): Real PG 17 RLS/trigger/grant/RPC assertions and SQLite catalog parity checks.
- [`mmo_launch_hardening.test.ts`](./mmo_launch_hardening.test.ts): Focused regressions for dominance bonuses, defender slots/caps, key item protection, Struggle, action streak cycling, Kanto gates, and inert item removal.

## Work Guidance

- Never mock away PostgreSQL RLS, triggers, or grants when testing security boundaries.

## Verification

- `npm run test:node tests/node/security/mmo_security_and_rpcs.test.ts`
- `npm run test:node tests/node/security/mmo_launch_hardening.test.ts`

## Child DOX Index

- _No subdirectories._
