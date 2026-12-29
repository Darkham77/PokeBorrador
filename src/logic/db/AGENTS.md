# Purpose

Manage the logic and assets of db.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- Follow standard repository modularity guidelines.
- **Dual Database E2E Mode Contract**: `DBRouter` mode determination is derived from `globalThis.__E2E__`, `window.__E2E__`, or `process.env.VITE_E2E === 'true'`. When `isE2E` is true and `e2eDriver === 'postgres'`, `DBRouter` operates in `online` mode communicating natively with the local Supabase stack in Docker (PostgreSQL 17 + PostgREST 14 on port 54328) via the official `@supabase/supabase-js` client (`this.realClient`) and signed JWT sessions. In default SQLite mode, `DBRouter` operates strictly in `offline` mode with `inMemory: true` SQLite storage.
- **Native Supabase Testing Contract**: Simulations with PostgreSQL operate 100% against PostgREST REST APIs (`/rest/v1/*`), keeping frontend code and Vite completely pure without custom database bridge endpoints. Authentication passes signed JWT tokens containing the test user ID (`sub`) to authenticate natively against PostgreSQL RLS policies.
- **Safe Browser APIs Guard**: When accessing browser globals (`localStorage`, `sessionStorage`, `navigator`) in dual-context code (Node.js unit tests vs Browser runtime), always guard access with explicit optional checks (`typeof window !== 'undefined' && window.localStorage`) to prevent `TypeError` crashes in headless test runners.
- **DBRouter Time Mocking Contract**: `setMockTime(dateStr)` must accept and safely parse ISO strings with timezone offsets, plain datetimes (`datetime-local` format without offsets), plain date strings (`YYYY-MM-DD`), and epoch millisecond timestamps, converting plain dates via `GAME_TIMEZONE` into a valid `Temporal.Instant` without throwing instant string format errors.
- **Dev Database Bridge & Simulation Database Isolation**: The Vite dev database export bridge (`/api/dev-export-db` via `canUseDevDatabaseBridge`) is strictly reserved for ephemeral in-memory simulations (`window.__GTS_SIMULATION__ === true`) and isolated in `scratch/database/simulations/`. Manual backup imports exclusively utilize the dedicated file `scratch/database/manual_user_backup_import.db` via `/api/dev-manual-import-*`. Real user storage (`pokevicio_sqlite_v2`) is strictly isolated and NEVER contaminated or automatically overwritten by tests or simulations.
- **Static Schema Parity Mandate (`TABLES_SCHEMA` in `src/logic/db/schema.ts`)**: Whenever a new SQL migration creates a table or alters columns in `database/migrations/`, the identical schema definition MUST be added to `TABLES_SCHEMA`. This ensures that new offline SQLite databases seeded from `TABLES_SCHEMA` match migrated databases with 100% structural parity, as verified by `tests/node/system/db_schema_parity.test.ts`.
- **Client Migrations Manifest PostgreSQL Purge**: `DATABASE_MIGRATIONS` in `src/logic/db/migrations_data.ts` (generated via `generate_migrations.ts`) strictly sets `sql: ''` for all migrations that possess a companion `.sqlite.sql` file. Because the browser client exclusively executes SQLite in WebAssembly, PostgreSQL syntax (PL/pgSQL functions, triggers, RLS policies, duplicate data patches) represents dead weight in the production bundle. Backend migration runners (`update_supabase_db.ts`) and Docker integration tests read `.sql` files directly from disk.
- **Fail-Fast & Atomic Transaction Migration Standard (`sqliteEngine.ts`)**: Every migration executed by `sqliteEngine.ts` in browser WebAssembly SQLite runs inside an isolated transaction (`BEGIN TRANSACTION` / `COMMIT`). If any statement or constraint fails, the engine immediately performs a `ROLLBACK`, rejects adding the migration to `_migrations`, freezes `system_config.db_version` to the last successful migration, and throws a fatal descriptive exception halting boot instead of silently corrupting player state.
- **JSON Column Local Row Hydration (`proxyQueryHelpers.ts`)**: `JSON_COLUMNS` automatically unpacks serialized JSON string payloads for `defeated_gyms` alongside `save_data`, `team_data`, `data`, `config`, `schedule`, and `asset_data` during local SQLite queries, providing fully parsed arrays and objects to consuming composables.
- **Chained `.order()` Parity**: `buildOrderAndLimit` merges multiple `.order()` calls into a single `ORDER BY col1 DIR, col2 DIR` clause placed before `LIMIT`.
- **Lean `DBRouter` Facade**: After extracting `DBSessionCoordinator` and `DBTimeCoordinator`, 12 unused forwarding getters/setters and dead wrappers were removed from `dbRouter.ts` (and `timeOffset` getter from `dbTimeCoordinator.ts`); callers use the active public methods directly (`initSession`, `setTimeOffset`, `getTimeOffset`, `getServerTime`, etc.).

## Key Files

- `dbClientFactory.ts`: Module implementation.
- `dbCompatibility.ts`: Module implementation.
- `dbOfflineAuth.ts`: Module implementation.
- `dbOfflineRealtime.ts`: Module implementation.
- `dbRouter.ts`: Module implementation.
- `dbRpcDispatcher.ts`: Module implementation.
- `dbSessionCoordinator.ts`: Module implementation.
- `dbTimeCoordinator.ts`: Module implementation.
- `idbHelper.ts`: Module implementation.
- `lanRelayBridge.ts`: Module implementation.
- `migrations_version.ts`: Module implementation.
- `opfsHelper.ts`: Module implementation.
- `proxyQuery.ts`: Module implementation.
- `proxyQueryHelpers.ts`: Module implementation.
- `proxyQueryLanDev.ts`: Module implementation.
- `sqlTranslator.ts`: Module implementation.
- `sqliteEngine.ts`: Module implementation.
- `sqliteQueryBuilder.ts`: Module implementation.
- `sqliteRpcEmulation.ts`: Module implementation.
- `sqliteSchemaIntegrity.ts`: Module implementation.
- `sqliteBufferValidator.ts`: Module implementation.
- `supabase.ts`: Module implementation.
- [`migrations_data.ts`](./migrations_data.ts): Module implementation.
- [`schema.ts`](./schema.ts): Module implementation.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run standard validation scripts.

## Child DOX Index

- [rpcEmulations/](./rpcEmulations/AGENTS.md): Domain module documentation for rpcEmulations.
