# Purpose

Node.js integration tests verifying Dual-DB (SQLite and PostgreSQL) parity for the Kanto Pokémon League Hall of Fame v2 schema and ghost challenger RPCs.

## Ownership

Poké Vicio Core Architecture & Persistence Team.

## Local Contracts

- Every persistence test in this directory MUST run against both SQLite and PostgreSQL via `describeWithDatabase` (`../../dbTestHelper.ts`).

## Work Guidance

- Keep payloads and RPC fixtures synchronized with `database/migrations/20261230180000_pokemon_league_v2.{sql,sqlite.sql}` and `src/logic/db/rpcEmulations/rankedRpc.ts`.

## Verification

- `npm run test:node tests/node/league/hallOfFameDualDb.test.ts`

## Child DOX Index

- [hallOfFameDualDb.test.ts](./hallOfFameDualDb.test.ts): Dual-DB verification for Hall of Fame v2 and ghost challengers.
