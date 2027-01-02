# Purpose

Test execution orchestration, multi-platform Docker container lifecycle, PostgreSQL ephemeral testing environments, and dual-engine test runners.

## Ownership

DevOps / QA Engineers.

## Local Contracts

- **Multi-Platform Docker Auto-Discovery**: The test orchestrator (`run_tests.ts`) dynamically detects `docker` binaries across Windows (`where.exe`, `%LOCALAPPDATA%`, `%ProgramFiles%`), Linux (`which`, `/usr/bin/docker`, `/snap/bin/docker`), and macOS (`/opt/homebrew/bin/docker`).
- **Daemon Auto-Start**: If Docker CLI is found but the daemon is inactive, the orchestrator automatically attempts to launch the Docker service (`Docker Desktop.exe` / `systemctl` / `open -a Docker`) with graceful polling and fallback.
- **Ephemeral PostgreSQL & PostgREST Container Lifecycle (`@francogp/auditor/supabase`)**: Uses `profiles.lite.test` (PostgreSQL 17.6.1.136 on port 54329 with in-memory RAM `tmpfs`, PostgREST v14.17, and Nginx 1.29-alpine on port 54328) via `generateLiteComposeYaml`, `generateLiteNginxConf`, `generateLiteBootstrapSql`, `composeUp`, `applyBootstrapSql`, and `composeDown`. Executes a deterministic 2-phase startup (DB -> `applyBootstrapSql` + `applyMigrationsToPostgres` -> REST + Gateway), ensures schema cache readiness with `CREATE SCHEMA IF NOT EXISTS storage;`, and performs synchronous teardown on process exit (`SIGINT`, `SIGTERM`, `exit`).
- **Absolute Prohibition on Loading Backups in Tests**: Test files and runners are strictly forbidden from loading, reading, or restoring snapshots from `database/backups/`. All testing data must come exclusively from deterministic test fixtures under `tests/node/fixtures/` (e.g. `tests/node/fixtures/server_franco_backup_fixture.json`).
- **Dual-Engine Execution**: When Docker PostgreSQL is active, database-enabled tests run against both SQLite (in-memory) and PostgreSQL (ephemeral container). When Docker is missing, tests gracefully fallback to SQLite in RAM and display a clear summary warning.
- **Subprocess PATH Prepending**: When launching Docker CLI, the orchestrator MUST prepend the resolved binary directory (`path.dirname(dockerBin)`) to `process.env.PATH` to ensure sibling helper binaries (`docker-credential-desktop`) are immediately discoverable.
- **Node.js 26 Permission Addon Mandate**: Test orchestrators launching Vite+ / Vitest under Node 26 sandboxed permissions MUST declare `--allow-addons` to permit Rolldown platform-specific native addons (`.node`) alongside `--allow-child-process` and `--allow-net`.
- **Automatic Version SSoT Synchronization**: The test orchestrator (`run_tests.ts`) automatically calls `syncPublicVersionJson()` before starting test execution, ensuring `public/version.json` matches the canonical version in `package.json` with zero manual intervention.
- **Node.js 26 V8 Coverage Inspector Permission Mandate**: When executing tests with `--coverage` under Node.js permission model, both the test orchestrator (`run_tests.ts`) and Vite+ worker pool forks (`test.execArgv` in `vite.config.ts`) MUST pass `--allow-inspector` to permit V8 coverage session connection via `node:inspector` without `ERR_ACCESS_DENIED`.
- **Strict Tuple CLI Arguments Mandate**: Command-line arguments in testing runners and maintenance scripts MUST be typed as immutable tuple arrays (`as const`) to avoid domain type erasure under `validate_domain_types`.
- **Citty Test Runner Architecture Mandate (`run_tests.ts`)**: The master test orchestrator is built natively with `citty` (`defineCommand` / `runMain`), accepting both positional project targets and test file paths without requiring `--`:
  - `npm run test` (executes all projects: `node` and `unit`)
  - `npm run test:node [path]` (executes node tests, e.g. `npm run test:node tests/node/system/admin_scripts_params.test.ts`)
  - `npm run test:unit [path]` (executes unit/JSDOM tests, e.g. `npm run test:unit tests/unit/maintenance/cli_args.spec.ts`)
  - Accepts flags `--watch`, `--coverage`, `--run`, and `key=value` pairs seamlessly.
- **Adventure Suite E2E Simulation & Viewport Canvas Integrity Mandate**: Playwright end-to-end simulations for `test_aventura` (`test_aventura_e2e.ts` / `npm run sim:aventura`) MUST wait for asynchronous generation jobs (such as Web Worker continental world generation at default 400x400 scale) to settle via `#status-continent-generator:not(.is-loading)` and assert real non-empty pixel data on raster canvas viewports (`ctx.getImageData`) before advancing to tab switches or controls, preventing false-positive test passes on blank or crashing views.
- **Baseline-Only PostgREST Table Grants on Container Reuse (`postgres_test_container.ts`)**: Blanket table, sequence, routine, and default-privilege `GRANT ALL ... TO anon, authenticated, service_role` statements inside `applyMigrationsToPostgres()` MUST run strictly on a fresh empty schema (`isFreshBaseline` / `existingTables.length === 0`) prior to applying patch migrations. When reusing an already-migrated PostgreSQL container (`ensurePostgresTestContainerReady(false)`), only idempotent role and schema-usage statements may execute so explicit migration `REVOKE` hardenings (such as `20261226150100`) are never clobbered during parallel Vitest execution.
- **Balanced Vitest Fork Concurrency (`run_tests.ts`)**: `executeVitestSuite()` computes a balanced `--maxWorkers` flag via `resolveVitestMaxWorkers()` (clamped `2..4` from `Math.floor(os.availableParallelism() / 4)`) for both `unit` and `node` invocations so concurrent JSDOM, SQLite backup migration suites, and Docker PostgreSQL do not starve past `testTimeout: 120000` without modifying `vite.config.ts`.

## Key Files

- [`postgres_test_container.ts`](./postgres_test_container.ts): Modular Docker discovery, ephemeral container lifecycle, and SQL migration runner.
- [`run_tests.ts`](./run_tests.ts): Test orchestrator managing Docker detection, container lifecycle, SQL migrations, and Vite+ test execution.
- [`test_aventura_e2e.ts`](./test_aventura_e2e.ts): Playwright end-to-end simulation suite targeting test_aventura sandbox views and semantic IDs.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
