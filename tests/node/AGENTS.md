# Purpose

Manage the logic and assets of node.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- Follow standard repository modularity guidelines.
- **Node.js Scope Restriction**: Only tests that execute in a real Node.js environment belong in `tests/node/`. Tests that mount Vue components, render templates, or require DOM/browser globals belong strictly in `tests/unit/` or `tests/integration/`.
- **Consolidation over Fragmentation**: Group deterministic reproduction cases and fixture replays into consolidated test suites (e.g. `fuzzer_reproduced_cases.test.ts`) instead of creating individual micro-files per fixture.
- **Factory Resource Disposal Scoping**: When writing helper factory functions that instantiate disposable resources (such as `new DatabaseSync(':memory:')`), do NOT declare the instance with `using` inside the helper body. Return the raw instance so the calling test block retains ownership and disposes of it with `using db = createMigratedDatabase()`.
- **Deterministic & Self-Contained Tests**: Vitest tests under `tests/node/` must be 100% self-contained and deterministic with frozen in-memory fixtures. They must NEVER dynamically read or depend on transient/mutable CLI output files from `scripts/e2e/results/`.
- **Auditor Subprocess Scoping**: When executing CLI maintenance scripts via `execSync` / `child_process` in tests, ALWAYS scope target paths using clean parameters (e.g. `auditor suite=audit_project paths=src/data/inventory`). Never execute un-scoped repository-wide audits inside test assertions.
- **Container Reuse Concurrency Resilience Contract**: Micro-benchmark assertions validating Docker test container reuse MUST distinguish between warm container reuse and full cold-start SQL migration replays (~15,000ms). To eliminate false-positive timing flakiness under high Vitest worker concurrency (550+ test files), reuse threshold assertions MUST allow a resilient ceiling (e.g. `< 2500ms`) rather than ultra-tight micro-benchmarks (< 1000ms), absorbing CPU scheduling latency while strictly preventing container restarts.
- **Inline SQLite Fixture Schema Parity**: Tests creating inline `:memory:` SQLite tables to exercise `src/logic/db/rpcEmulations/**` MUST mirror the canonical columns declared in `src/logic/db/schema.ts` (including `awards.rank`, `awards.category_id`, `awards.category_name`, and `profiles.ranked_max_elo`) so RPC emulations never fail against stale test DDL.
- **Hermetic PostgreSQL Migration Test Schema Isolation (`migration_pokemon_spanish_data.test.ts`)**: Tests replaying pending SQL migrations inside a temporary schema MUST keep table references schema-qualified as `${schema}.<tableName>` (never stripping `public.` to bare table names, which breaks `SECURITY DEFINER SET search_path = ''` functions), redirect `to_regprocedure('public.` and function/view DDL to `${schema}.*`, and only redirect or execute `REVOKE`/`GRANT`/`ALTER`/`EXECUTE` for functions created by pending migrations in `${schema}` so global `public.*` routines are never mutated during parallel runs.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- [assets/](./assets/AGENTS.md): Domain module documentation for assets.
- [auditors/](./auditors/AGENTS.md): Domain module documentation for auditors.
- [battle/](./battle/AGENTS.md): Domain module documentation for battle.
- [box/](./box/AGENTS.md): Domain module documentation for box.
- [breeding/](./breeding/AGENTS.md): Domain module documentation for breeding.
- [data/](./data/AGENTS.md): Domain module documentation for data generators and database build scripts.
- [db/](./db/AGENTS.md): Domain module documentation for database buffer validation and SQLite integrity.
- [debug/](./debug/AGENTS.md): Domain module documentation for debug.
- [e2e/](./e2e/AGENTS.md): Domain module documentation for e2e.
- [economy/](./economy/AGENTS.md): Automated Economy Shield tests guarding the 3-currency law, shop exclusivity, and dual DB catalog parity.
- [evolution/](./evolution/AGENTS.md): Domain module documentation for evolution.
- [events/](./events/AGENTS.md): Domain module documentation for events.
- [inventory/](./inventory/AGENTS.md): Domain module documentation for inventory.
- [league/](./league/AGENTS.md): Dual-DB tests for Pokémon League Hall of Fame v2 and ghost challengers.
- [items/](./items/AGENTS.md): Domain module documentation for items.
- [maintenance/](./maintenance/AGENTS.md): Domain module documentation for maintenance.
- [player/](./player/AGENTS.md): Domain module documentation for player.
- [pokemon/](./pokemon/AGENTS.md): Domain module documentation for pokemon.
- [pvp/](./pvp/AGENTS.md): Node.js unit tests for PvP persistence and team actions.
- [security/](./security/AGENTS.md): Real PostgreSQL 17 RLS/trigger/grant security tests and MMO launch hardening regressions.
- [system/](./system/AGENTS.md): Domain module documentation for system.
- [trading/](./trading/AGENTS.md): Domain module documentation for trading.
- [ui/](./ui/AGENTS.md): Node.js unit tests for headless UI state logic and composables.
- [utils/](./utils/AGENTS.md): Domain module documentation for utils.
- [validation/](./validation/AGENTS.md): Domain module documentation for validation.
- [war/](./war/AGENTS.md): Node.js unit tests for Faction War defenders and rewards.
- [world/](./world/AGENTS.md): Domain module documentation for world.
