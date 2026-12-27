# Purpose

Automation scripts for database backup, restoration, updates, migrations generation, test seeding, and validation.

## Ownership

Poké Vicio Development Team.

## Local Contracts

- **Native Citty CLI Architecture Mandate**: All database scripts declare options natively using `citty` (`defineCommand` / `runMain`), accepting both positional server targets and `key=value` parameters:
  - `backup_supabase_db.ts` (`npm run database:backup [<profile> | server=<profile> | all]`)
  - `restore_supabase_db.ts` (`npm run database:restore [<profile> | server=<profile>] [file=<path>]`)
  - `upgrade_backup.ts` (`npm run database:upgrade-backup [<profile> | server=<profile> | file=<path>]`): Dynamically loads legacy backup JSON files, applies all pending migrations in SQLite, sanitizes Pokémon legality (species names, vigor, HP, moves, abilities), and exports a 100% compatible `<file>_upgraded.json` ready for clean restoration.
  - `update_supabase_db.ts` (`npm run database:update [<profile> | server=<profile> | all]`)
  - `import_backup_to_sqlite.ts` (`npm run database:local-import [<profile> | server=<profile> | file=<path>]`)
  - `migrate_backup_saves_to_showdown.ts` (`npm run database:migrate-saves [<path> | file=<path>] [backup]`)
  - `seed_test_users.ts` (`node --permission --experimental-strip-types --allow-fs-read=* --allow-fs-write=* scripts/database/seed_test_users.ts [<sqlite_path> | db=<sqlite_path>]`)
- **Local Database Import & Module Aliasing (`import_backup_to_sqlite.ts`)**:
  - Script invocation via `npm run database:local-import` MUST run with `--import tsx` to ensure proper runtime resolution of TypeScript path aliases (`@/`) in standalone Node execution.
  - Due to browser Same-Origin Policy isolating IndexedDB and OPFS between `http://` and `https://` origins, local database rehydration across protocol upgrades MUST be executed via `npm run database:local-import server=<profile>`, generating `scratch/database/manual_user_backup_import.db` which the Vite HTTPS dev server automatically serves to re-seed local client storage.
  - **Mandatory `_migrations` Table Import Mandate**: `import_backup_to_sqlite.ts` MUST explicitly register and create `_migrations (id TEXT PRIMARY KEY, applied_at TEXT)` in `ALL_SCHEMAS` and import 100% of the migration records from the source backup JSON into SQLite. Omitting `_migrations` causes the browser's SQLite engine to detect 0 applied migrations and attempt redundant, error-prone re-executions of historical migrations.
  - **Deterministic `*_upgraded.json` Preference**: When resolving the latest backup file for a server profile, the import script MUST explicitly prioritize `*_upgraded.json` files over raw un-upgraded backups, ensuring only fully migrated, legalized, and sanitized data reaches the local development runtime.
- **Safe Commit & Version Sync Mandate**: Database updates (`npm run database:update`) sync `app_version` from `public/version.json` and `db_version` into `system_config`. Remote database updates must NEVER be triggered with an uncommitted local `npm run build`, as this causes version mismatches between GitHub Pages deployed clients and the remote database. Always synchronize versions via the official `/safe-commit` workflow.
- **Quote-Aware SQL Comment Stripping**: SQL migration generators and parsers (`generate_migrations.ts`) MUST parse comments using quote-aware token boundaries (`stripInlineComment`). Naive substring searches for `--` that truncate inside single or double-quoted strings (such as CSS `var(--yellow)` or inline JSON text) are strictly prohibited.
- **Unified Argument Parser SSoT (`scripts/lib/supabaseClient.ts`)**: All database scripts (`backup_supabase_db.ts`, `restore_supabase_db.ts`, `update_supabase_db.ts`, `admin_supabase_users.ts`) MUST declare options using `citty` (`defineCommand`) and resolve target server profiles via `resolveServerProfiles(options, baseProfiles, allAvailable)` from `scripts/lib/supabaseClient.ts`. Cross-script dynamic imports or manual flag slicing are strictly prohibited.
- **Unified `database:` NPM Scripts Namespace**: All database maintenance scripts must strictly adhere to the `database:` command namespace in `package.json`. Invocations must use `npm run database:<action> [key=value]`.
- **Dynamic SQL Migration Generators**: Whenever creating migrations depending on game constants (e.g., enabled species whitelist, valid movesets, catalog items), create a generator script under `scripts/database/` that reads canonical TypeScript data and outputs formatted PostgreSQL and SQLite migration pairs.
- **Migration Preparation & Certification Protocol (`generate_migrations.ts`)**:
  - Direct CLI invocation (`npm run database:generate-migrations`) compiles `src/logic/db/migrations_data.ts`, then automatically executes `npm run auditor:sql-migrations` and `npm run test:migrations` (`backup_migration_real.test.ts` against the real production backup fixture).
  - If any validation or migration test fails, `generate_migrations.ts` aborts with exit code 1, rejecting the migration.
  - When imported by Vite (`vite.config.ts`), `generateMigrations()` operates strictly as a lightweight code generator (~10ms) without running test suites, keeping `npm run dev` and HMR instantaneous.
- **Client Migrations Manifest PostgreSQL Purge**: `generate_migrations.ts` strictly purges PostgreSQL SQL (`sql: ''`) for all migrations that possess a companion `.sqlite.sql` file when compiling `src/logic/db/migrations_data.ts`. Because the web client exclusively executes SQLite in WebAssembly, PostgreSQL syntax (PL/pgSQL functions, triggers, RLS policies, duplicate data patches) is dead weight in the client bundle. Backend migration runners (`update_supabase_db.ts`) read `.sql` files directly from disk.
- **Fail-Fast Hardened Migration Runner Mandate (`update_supabase_db.ts`, `upgrade_backup.ts`)**: Database migration runners MUST adhere strictly to atomic transactions and fail-fast execution. Suppressing SQL errors (such as catching `already exists` or `duplicate` on aborted transactions) or registering failed migrations in `_migrations` is strictly forbidden. If any statement or constraint fails, the runner MUST rollback, abort immediately with a descriptive fatal error, and exit with code 1.
- All scripts MUST support `--help` flag with clear ANSI formatted usage instructions.

## Key Files

- [`backup_supabase_db.ts`](./backup_supabase_db.ts): Downloads complete structured JSON backups from configured Supabase server profiles (`npm run database:backup [<profile> | server=<profile> | all]`).
- [`generate_migrations.ts`](./generate_migrations.ts): Generates TypeScript migration manifests from SQL files and runs certification checks (`npm run database:generate-migrations`).
- [`generate_species_purge_migration.ts`](./generate_species_purge_migration.ts): Dynamic generator creating SQL migrations to purge non-whitelisted species and unreleased eggs from player saves.
- [`generate_universal_entity_sanitizer.ts`](./generate_universal_entity_sanitizer.ts): Code generator creating exhaustive SQL replacement migrations for legacy entity and move identifiers.
- [`generate_war_catalog_migration.ts`](./generate_war_catalog_migration.ts): Generator producing PostgreSQL and SQLite migrations for server-authoritative MMO catalogs (`territory_eligible_maps`, `guardian_pool`, `war_shop_catalog`, `non_breeding_species`, daily login/quest/chest pools).
- [`import_backup_to_sqlite.ts`](./import_backup_to_sqlite.ts): Converts upgraded JSON backups to local browser SQLite databases for offline development and QA (`npm run database:local-import [<profile> | server=<profile> | file=<path>]`).
- [`migrate_backup_saves_to_showdown.ts`](./migrate_backup_saves_to_showdown.ts): Migrates legacy backup save payloads to canonical Showdown Gen 9 format (`npm run database:migrate-saves [<path> | file=<path>] [backup]`).
- [`restore_supabase_db.ts`](./restore_supabase_db.ts): Transactionally restores JSON backup files to target Supabase server profiles (`npm run database:restore [<profile> | server=<profile>] [file=<path>]`).
- [`seed_test_users.ts`](./seed_test_users.ts): Seeds local or temporary SQLite databases with deterministic test user accounts (`[<sqlite_path> | db=<sqlite_path>]`).
- [`update_supabase_db.ts`](./update_supabase_db.ts): Orchestrates incremental SQL migrations, system config version updates, and health checks across Supabase servers (`npm run database:update [<profile> | server=<profile> | all]`).
- [`upgrade_backup.ts`](./upgrade_backup.ts): In-memory SQLite migration runner and legality sanitizer producing compatible upgraded backups (`npm run database:upgrade-backup [<profile> | server=<profile> | file=<path>]`).

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
