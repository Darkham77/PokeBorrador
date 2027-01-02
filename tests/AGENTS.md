# Purpose

Automated testing suites ensuring correctness, visual regression prevention, and performance.

## Ownership

QA / Automation Engineers.

## Local Contracts

- **Modal & Keybind Keyboard Coverage Contract (`tests/unit/modals/modalKeyboardCoverage.test.ts`)**: Every `MODAL_REGISTRY` entry marked `status: 'supported'` must either use `BaseModal` or wire a recognized keyboard composable (`useKeyboardRouter`, `useGridKeyboardNav`, `useShopKeyboardNav`, `useModalChromeKeyboard`, `useModalSpatialNav`), and every `KEYBIND_ACTION_ID` must define default key, label, and context.
- **Event-Driven Simulation Sync & Deterministic Timeouts**: Simulations act STRICTLY as a passive joystick that reacts ONLY to typed public application events (`battle-ready-for-input`, `battle-forced-switch-required`) emitted after genuine FSM/UI transitions. It is STRICTLY FORBIDDEN to use manual timers (`setTimeout`, `page.waitForTimeout`), `page.waitForFunction`, store/FSM/DOM polling, inflate action timeouts beyond 10s (`MAX_PER_ACTION_TIMEOUT_MS = 10000`), or invent ad-hoc property heuristics (such as checking `hp === 0`). Suite-level total timeouts are configured by parameter via `getSuiteTimeoutForBatch(turnCount)`, scaling with fuzzer turn volume (`turnCount * MAX_PER_ACTION_TIMEOUT_MS`) when turn history is present, and defaulting to `MAX_SUITE_TOTAL_TIMEOUT_MS = 180000` (3 minutes statically) when no turn history exists.
- **Zero-Fake-Mock & Real Execution Parity Mandate**: Integration test suites in `tests/integration/` MUST test REAL integrations across module boundaries. It is STRICTLY FORBIDDEN to use tautological mocks that stub out the primary subject under test (such as mocking `showdownWorkerClient.ts` in battle integration tests, or mocking `DBRouter` in database integration tests). All battle integration suites must either exercise the real Showdown simulation engine (`@pkmn/sim`) or be backed by certified Playwright E2E browser simulations.
- **Absolute Prohibition on Artificial Timers & GSAP Clock Standard**: Application delays and transition pauses MUST be driven by `gsapSleep` (from `@/logic/utils/gsapHelpers`) or GSAP timelines. This enables Playwright and headless simulations to execute with instant time-scaling (`gsap.globalTimeline.timeScale(...)`) without artificial sleeps.
- **Fail-Fast Turn Execution Mandate**: In any E2E or Playwright simulation, a single turn failure, desync, or timeout MUST immediately terminate execution with a descriptive error. Retries, silent skips, and spin-loops are strictly forbidden.
- **Mandatory Inheritance & Polymorphism (BaseBattleSimulation)**: All battle simulations must inherit from `BaseBattleSimulation` that manages the execution loop, leaving subclasses to implement only their specific specializations. Duplicating turn execution loops is strictly prohibited.
- **Simulation Code Simplicity & Base Class Inheritance**: Battle and search simulation wrappers (e.g. `SearchLoopSimWrapper`) MUST inherit time scaling and turn execution directly from `BaseBattleSimulation` and standard helpers (`executeNativeAutoBattle`). Implementing custom `while(true)` loops, manual `page.evaluate` store polling, or redundant `speedUpAnimations(100)` calls is strictly prohibited under the Ponytail and Clean-Code governance.
- **Strict UID-Based Switch Selection**: In `base_battle_simulation.ts`, both voluntary and forced switch actions strictly resolve target Pokémon via canonical `uid` (`data-pokemon-uid="${targetUid}"`), prohibiting slot-guessing and text matching.
- **Showdown UID Mapping Parity**: All test assertions, element selectors, and mock verifications MUST use canonical Showdown UID mappings (`showdownUidMapper.ts`) and UID-based data attributes (`data-pokemon-uid="${uid}"`, `data-item-id="${id}"`). Text-based matching or slot index guessing is strictly prohibited.
- **Mandatory 3-Tier Bug Fixing Protocol (Unit, Integrity & Playwright Simulation)**: Whenever fixing or refactoring ANY bug across the codebase, the fix MUST follow the 3-tier protocol:
  1. **Tier 1 (Unit Test - RED-to-GREEN)**: Create an isolated, static reproduction test in `tests/node/` or `tests/unit/` that reproduces the exact failure in RED before modifying `src/`. Verify GREEN once repaired. If the bug touches database queries, schemas, migrations, or persistence, the test MUST execute across **ALL active database engines** (SQLite and PostgreSQL via `describeWithDatabase`) to verify identical behavioral parity.
  2. **Tier 2 (Integrity / Integration Test)**: Verify cross-module data contracts, schema validations, FSM state machine transitions, store persistence roundtrips, and `@pkmn/sim` parity in `tests/integration/` or `tests/node/`. For database bugs, assert identical schema structures, constraint enforcement, and query behavior across both SQLite and PostgreSQL.
  3. **Tier 3 (Playwright E2E Simulation)**: For UI, battle, or feature flows, verify or create Playwright E2E simulation cases adhering strictly to `/game-simulation` protocols (passive joystick, 100% ID-based locators, 10s per-action timeout limit, zero artificial timers, certified combat replay, and dual-driver verification for persistence flows).
- **Mandatory Closed-Loop Repair & Clean Zero Intra-Suite Regression Mandate**: Whenever any simulation suite or test fails, failure is NEVER a dead end to halt execution and abandon. It is the immediate trigger to enter the 3-Tier Repair Cycle (isolate case, create Vitest RED reproduction test in `tests/node/`, fix root cause in `src/`, verify GREEN, and confirm `npm run test:node` with 0 regressions). After fast-forwarding to the end of the suite via checkpoint auto-resume, the agent MUST re-run that entire suite from ZERO (`clean=true`) in dual mode (`sqlite` + `postgres`). Advancing to the next simulation suite or declaring the suite certified without a 100% clean zero pass from case 1 is strictly forbidden.
- **Canonical Simulation Governance & Modular Reference Pattern**: All E2E game simulations, Showdown fuzzer regression verification, and 1:1 Showdown engine parity audits MUST be governed strictly and exclusively by `@/game-simulation`. Deep operational protocols are modularized under `.agents/skills/game-simulation/references/` to keep root skill contracts concise and actionable.
- **Exact Fainted State Synchronization Across Bench and Field Combatants**: All unit, integration, and E2E battle tests MUST verify exact fainted state synchronization (`0 fnt`, `hp <= 0`, `reviving: true`) across both active field combatants and bench party members. Tests must assert that faint transitions (`processFaint`) run to completion before switch menus or replacement choices are evaluated.
- **Playwright Concurrency Mandate**: Playwright test executions and simulations MUST run using Playwright's default concurrency settings. Forcing serial mode (`test.describe.configure({ mode: 'serial' })`) is strictly forbidden.
- **Playwright Browser Store Access**: Never use dynamic imports (`import('@/stores/game')`) inside `page.evaluate` or `page.waitForFunction`. Always use canonical store resolvers on `window`, such as `window.__VITE_DEBUG__.getGameStore()`.
- **Zero Runtime Fallback Policy**: Test utilities, mocks, and replayers MUST NOT introduce fallback choices, default return objects, or swallow errors (`.catch(() => true)`). Missing test properties or unexpected state divergence must fail loudly and immediately with descriptive errors.
- **TypeScript Strict Mocking (Zero Any / Zero Unknown Casts)**: When testing components, schemas, or systems, all mock structures must be fully typed and conformant to their canonical schemas (e.g. `BattleState`, `SaveDataDto`). Never use `any`, `as unknown as`, or artificial type casts to bypass type safety. Declare complete test objects or local typed helpers.
- **Domain-Type-First in Test Assertions Mandate**: Test assertions must never declare ad-hoc or duplicated string arrays to validate domain categories (such as hardcoded `const validNatures = [...]`). Tests MUST import and assert canonical type guards directly from the single source of truth in `src/data/` or `src/types/` (e.g. `isNatureId`, `isPokemonSpeciesId`, `isPokemonMoveId`).
- **Event Stream Parity Testing Mandate (Zero Visual Regressions)**: FSM transition validation and engine replays alone do not prove UI animation execution. All combat lifecycle routines (trainer intros, manual switches, forced switches, and full-team 6v6 faint chains) MUST be covered by unit tests (such as `battle_animation_sequence_parity.spec.ts`) that record an chronological Event Stream asserting:
  1. Exact order of FSM states.
  2. Sequential execution of `handleWithdrawRequest` and `handleReleaseRequest` hooks.
  3. Exact presence of localized chat log announcements.
  4. Precise matching of active combatant UIDs and visual sprite representations without ghost entities or missing frames.
- **Map & Gym Atmosphere Lifecycle Testing Mandate**: Automated tests (`gym_weather_isolation.spec.ts`, `gym_atmosphere_lifecycle_integration.spec.ts`) MUST assert that single-sprite arenas (gyms) remain isolated from natural time/weather shifts by default, accept configurable overrides (`fixedCycle`/`fixedWeather`), while multi-sprite locations dynamically reflect their supported day phases.
- **Deterministic Buff Time Acceleration via Debug Primitives**: Playwright E2E and integration tests verifying timed global buffs (`luckyEggSecs`, `repelSecs`, `pickaxeSecs`, etc.) MUST use `window.__VITE_DEBUG__.advanceBuffSeconds(sec)` or `window.__VITE_DEBUG__.setBuffDuration(field, sec)` to fast-forward time or trigger expirations deterministically. Using artificial browser timers (`page.waitForTimeout`) or sleep loops is strictly prohibited.
- **Save Shield State Finalization in Evolution Simulations**: In Playwright E2E simulations executing stone evolutions, test routines must explicitly clear the evolution modal state (`uiStore.evolutionData = null`) after applying `evolvePokemonData` before invoking `gameStore.saveGame()`, preventing evolution Save Shield abort warnings.
- **Resource Lifecycle in Test Factory Functions**: Helper factory functions that construct and return disposable resources to callers (such as `createMigratedDatabase(): Database`) MUST NOT use `using db = ...` inside the factory body. Using `using` inside the factory disposes the instance upon returning from the function scope, resulting in `database is not open` errors for callers. The caller scope alone is responsible for managing the disposal lifecycle via `using db = createMigratedDatabase()`.
- **Disposable SQLite Migration Test Performance**: File-backed SQLite migration tests on Windows should apply `PRAGMA journal_mode = MEMORY; PRAGMA synchronous = OFF;` right after opening the temporary database to avoid per-statement NTFS `fsync` timeouts (e.g., `tests/node/system/test_local_ash.test.ts`).
- **Test Placement Taxonomy (Strict Directory Governance)**:
  - `tests/node/`: Strictly for pure Node.js tests running in a real Node runtime (zero DOM). Used for database schemas, SQL migrations, DBRouter operations, CLI maintenance scripts, Showdown fuzzer replays, and backend logic.
  - `tests/unit/`: Strictly for frontend unit tests. Runs under `environment: 'node'` by default. Any test that mounts Vue components (`@vue/test-utils`, `mount`, `shallowMount`), tests Vue views/modals, or accesses DOM/browser globals (`document`, `window`, `HTMLCanvasElement`, `localStorageMock`) MUST declare `// @vitest-environment jsdom` at line 1. Pure frontend math, formulas, and state logic run without JSDOM overhead.
  - `tests/integration/`: For multi-module integration tests verifying cross-boundary behaviors, store + UI lifecycles, and bridge sync. Declare `// @vitest-environment jsdom` at line 1 if touching browser/DOM APIs.
  - `scripts/e2e/`: Strictly reserved for Playwright browser simulations (`*.simulation.ts`).
- **Anti-Micro-Test Fragmentation Mandate & Target Suite Size Standard**:
  - It is STRICTLY FORBIDDEN to create micro-test files (<60 lines) for individual cases or single assertions. Each test file spawns a separate Vitest worker thread, thrashing Vite transform caches and repeatedly re-importing heavy packages like `@pkmn/sim` and `@smogon/calc`.
  - All test files MUST be organized into cohesive, domain-specific test suites with a target size of **300 to 800 lines** (`*_suite.test.ts` or `*_suite.spec.ts`).
  - Legitimate standalone process runners, benchmark files, or isolated bug reproducers are strictly governed via `TEST_FRAGMENTATION_WHITELIST` or inline `// test-fragmentation-ok: <justification>` annotations.
  - Enforced continuously by the official auditor: `npm run auditor:test-fragmentation`.
- **Systematic Des-JSDOMization Standard & JSDOM Escape Hatch Protocol**:
  - Suites testing pure domain logic, mathematical formulas, Pinia stores without UI mounting, Showdown engine adapters, or CLI scripts MUST execute under the native Node runtime (`environment: 'node'`) rather than JSDOM.
  - Declaring `// @vitest-environment jsdom` on suites that do not mount Vue components (`@vue/test-utils`) or touch real DOM nodes is strictly prohibited and flagged automatically as `unnecessary-jsdom`.
  - When non-component tests genuinely require browser globals (such as Web Worker client accessing `self.onmessage`, or simulated browser storage `window.localStorage` / OPFS `navigator.storage`), the file MUST explicitly provide an inline justification escape hatch: `// jsdom-ok: <justification>`.
- **Canonical Domain Logic SSoT & Zero Duplicate Exports in Tests**:
  - Test suites MUST import domain calculation and formatting utilities directly from their canonical originating module (e.g. `getTypeEffectivenessMsg` from `@/logic/pokemon/pokemonMath`). Re-implementing or re-exporting duplicate utilities in secondary helper modules is strictly forbidden and rejected by Fallow duplicate export gatekeepers.
- **SQLite In-Memory Test Optimization Standard**:
  - Test suites performing mass insertions or executing database migrations in SQLite MUST encapsulate operations inside `BEGIN TRANSACTION;` and `COMMIT;` with memory pragmas (`PRAGMA synchronous = OFF; PRAGMA journal_mode = MEMORY;`).
  - Companion SQLite migration files (`.sqlite.sql`) must be executed in bulk via `db.exec(migration.sqlite_sql)` rather than string-splitting into individual JavaScript loops.
- **Cross-Platform Vitest Environment Directive**:
  - Tests requiring JSDOM MUST explicitly declare `// @vitest-environment jsdom` at line 1. This guarantees deterministic environment routing across both Windows (with backslashes `\`) and POSIX (`/`) file systems without relying on path glob nuances.
- **Calendar-Dynamic PvP Season Mocks**: Tests invoking `loadPvPData()` that mock `ranked_rules_config` MUST derive the active theme dynamically from `getSeasonalThemeForMonth(Temporal.Now.zonedDateTimeISO(GAME_TIMEZONE).month)` rather than hardcoding a single month's theme name, preventing monthly rollover failures.
- **Mandatory Docker Daemon & Dual Validation Standard**:
  - PostgreSQL integration suites and container lifecycle tests must ALWAYS execute against real Docker containers. Silently skipping or omitting Docker-dependent tests via environment flags or bypass directives is strictly prohibited. If Docker is inactive and cannot be started automatically by the harness, the system and AI assistant MUST explicitly warn and instruct the user to start Docker Desktop.
- All test suites run under **Vite+** (`vp test`) via unified `vite.config.ts`. Regression checks MUST ALWAYS run the full test suite (`npm run test`), never subset commands like `test:unit` or `test:node` alone.
- **Vite+ Unified Multi-Project Architecture Mandate**:
  - Isolated heavy suites (such as `migrations`) are declared as dedicated inline projects with `pool: 'forks'`. Developer test runs (`npm run test` via `scripts/testing/run_tests.ts`) orchestrate the `unit` (Vue/JSDOM) and `node` projects sequentially to eliminate SQLite thread contention and database collisions, capping fork parallelism via `resolveVitestMaxWorkers()` (`--maxWorkers`, clamped `2..4`) to avoid CPU starvation timeouts alongside Docker PostgreSQL.
- **Global Test Environment Setup Deduplication Mandate**:
  - Shared global setup logic (such as `registerTeamGeneratorHandler` or `Temporal.Now` fake timer mocks) MUST NOT be copy-pasted across `vitest.setup.ts` and `vitest.node.setup.ts`.
  - Shared initialization code MUST be centralized in helper modules under `tests/helpers/` (e.g., `tests/helpers/setupTestEnvironment.ts`) and imported into individual setup entry points to satisfy zero-tolerance code duplication gatekeepers (`fallow:dupes`).
- **Shared Pokémon Mock Factory (`tests/helpers/mockPokemon.ts`)**: Because `fallow.similarCode.includeTests: true` is active, unit and node test suites MUST reuse `createMockPokemon` from `tests/helpers/mockPokemon.ts` (strictly typed as `Pokemon`, zero `as unknown as` casts) instead of defining local `createMockPokemon` helpers.
- **Heavy Database Migration Test Isolation (`test:migrations`)**:
  - Heavy migration suites testing hundreds of migrations against massive production backup fixtures (`server_franco_backup_fixture.json`, >2 MB, >1,000 rows) take >30 seconds and MUST be excluded from standard daily developer test runs (`npm run test` and `npm run test:node`).
  - They MUST be isolated under a dedicated Vitest project (`migrations`), executed independently via `npm run test:migrations`, and enforced as a mandatory blocking quality gate inside `npm run database:generate-migrations`.

### Reference Manuals

- [validation_manual.md](../.agents/skills/project-standards/references/qa/validation_manual.md): Script suite reference commands.
- [browser_testing_manual.md](../.agents/skills/project-standards/references/qa/browser_testing_manual.md): Playwright and debug bridge verification flows.
- **Vitest Projects SSoT**: `vite.config.ts > test.projects` is generated from `.auditor/audit.config.ts > vitePlusConfig.test.projects` (project name -> include globs). Every root declared in `paths.testRoots` (`tests`, `test_aventura/tests`) MUST be assigned to a project there and synchronized with `npm run auditor:fix`. NEVER add a root-level `test.include` to `vite.config.ts`: it overrides per-project includes and runs every suite under the `unit` runner.
- **Offline DB in Node Tests**: `isLocalEnvironment()` returns `false` without `window`, so `DBRouter` starts in `online` mode and hits the remote Supabase server. Integration tests that need the real SQLite engine MUST call `supabase.setMode('offline')` in `beforeEach` instead of declaring `// @vitest-environment jsdom` (flagged by `unnecessary-jsdom`).
- **Debug Global**: `__VITE_DEBUG__` is read from `globalThis`, not `window`. Tests MUST set and reset `globalThis.__VITE_DEBUG__`.

## Key Files

- [`dbTestHelper.ts`](./dbTestHelper.ts): Module implementation.
- [`vitest.node.setup.ts`](./vitest.node.setup.ts): Module implementation.
- [`vitest.setup.ts`](./vitest.setup.ts): Module implementation.

## Work Guidance

- **Save & Reload State Roundtrip Verification**: Any store feature modifying player profile, class, or progression MUST include a full roundtrip unit test simulating the entire client lifecycle: store action -> state serialization (`serializeState`) -> schema validation (`validateAndSanitize`) -> fresh Pinia store rehydration (`updateState`) to guarantee zero persistence loss on browser refresh.
- **Immutable Backup Fixtures for Migration & Serialization Tests**: Automated test suites verifying SQL migrations, Dex compatibility, or player save serialization (`saves_backup_audit.spec.ts`, `backup_migration_real.test.ts` via `npm run test:migrations`) MUST exclusively load deterministic fixtures from `tests/node/fixtures/server_franco_backup_fixture.json`. Tests must NEVER load dynamic, live, or timestamped database backups from `database/backups/`, as production database snapshots evolve over time and cause test flakiness or inconsistent schema states.
- **Exhaustive Spawn Whitelist Unit Tests**: All map encounter generators (`getFinalGroundRates`) and static map databases (`FIRE_RED_MAPS`) MUST be verified against `ENABLED_POKEMON_IDS` across all day phases (`morning`, `day`, `dusk`, `night`) and all weather conditions in `tests/unit/world/world_spawns_and_maps_suite.spec.ts`.
- **3-Tier Bug Resolution Protocol Execution**: Whenever a bug is presented with a reproducing example or discovered during test runs:
  1. Extract failing data and construct a static, inlined Unit Test in `tests/node/` or `tests/unit/` to verify RED failure. If database-related, execute across all active engines (SQLite + PostgreSQL via `describeWithDatabase` from `tests/dbTestHelper.ts`).
  2. Implement/update Integrity/Integration tests in `tests/integration/` or `tests/node/` to ensure contract consistency across boundaries (verifying schema/constraint parity across both engines).
  3. Verify/implement Playwright E2E browser simulations adhering strictly to `/game-simulation` rules (executing dual clean zero pass for persistence flows).
  4. Fix root cause in `src/` (zero fallbacks) and confirm all 3 test tiers pass cleanly in GREEN across both engines.
- **Runner**: All tests run under Vite+ (`vp test`). `tests/node/` runs with `environment: 'node'`; `tests/unit/` defaults to `environment: 'node'` and selectively enables JSDOM via `// @vitest-environment jsdom` for component/DOM tests. To validate all changes across the codebase, ALWAYS execute `npm run test`.
- **Imports**: Use `import { describe, it, vi, beforeAll, beforeEach } from 'vite-plus/test'`. Do NOT import from `vitest` or `node:test`.
- **Single Test Filter Argument (`run_tests.ts`)**: `scripts/testing/run_tests.ts` forwards only `barePositionals[0]` to Vitest. When targeting multiple specific test files, invoke `npm run test:node -- <file>` once per file rather than passing multiple paths in one command.
- **@/ aliases**: Fully supported in both environments. No workarounds needed.
- **Mocks**: Use `vi.fn()`, `vi.spyOn()`, `vi.stubGlobal()`. Never use `node:test`'s `mock` object.
- Playwright is preferred for E2E browser testing.
- When dynamic store mocks are needed, declare local mock interfaces instead of using `as any`.
- Update test cases immediately when source function signatures change.
- **Node.js Web Worker Imports**: When importing Web Worker files (like `showdown.worker.ts`) inside node environment tests (`tests/node/`), mock global variables like `self` using `vi.stubGlobal('self', { onmessage: null, postMessage: () => {} })` inside a `beforeAll` hook and load the worker dynamically using `await import()`.
- **Array Indexing and Type Narrowing in Tests**: To satisfy strict type checking under `noUncheckedIndexedAccess` without using `any` or bypassing rules, avoid referencing array elements directly (e.g. `arr[0]`). Extract them to local variables and perform explicit existence assertions or throw errors if undefined to narrow their types.
- **Dynamic Store Loading**: In node environment tests, avoid static imports of Vue/Pinia store modules. Use dynamic imports protected by `typeof window !== 'undefined'` checks or mock them via `vi.mock()`.
- **Extension-First Imports**: Internal imports in `tests/node/` tests may include the `.ts` extension — vite-node handles it transparently.
- **Mandatory Dual Gatekeeper Pipeline**: In Poké Vicio quality assurance and commit workflows, **both `npm run auditor` AND `npm run test` are strictly mandatory and non-negotiable**. Static architecture auditors in `scripts/auditors/` (governed by `npm run auditor`) and dynamic Vite+ test suites executed through `scripts/testing/run_tests.ts` (governed by `npm run test` or `vp test`) are complementary and decoupled. **Vite+ Test Invocation Standard**: All test executions MUST use official npm scripts (`npm run test:node <path>`, `npm run test:unit <path>`) or canonical Vite+ commands (`vp test run <path>`). Invoking `npx vitest` or third-party runners directly is strictly prohibited across the repository.
- **CLI-Ready Visuals**: Battle animations must be triggerable via the debug bridge (e.g. `window.__VITE_DEBUG__.battle.animations.awaitTween('attack-player')`) for headless CLI verification.
- **Vite+ Test Isolation per Worker**: Each spec file runs in its own Vite+ / Vitest worker process with a fresh module registry. Module-level mutable state is automatically isolated between specs.
- **Mock HP Safety**: Mock pokemon instances used in unit/integration tests that trigger stat recalculation (`recalcPokemonStats`) MUST have their current `hp` set to a low value (e.g., `5` or `10`) to guarantee it never exceeds the newly calculated `maxHp`.
- **NPC AI Choice Testing (Math.random Mocking)**: Since default NPC AI configurations have a 50% random error rate (`errorRate: 0.50`), unit and integration tests that verify specific AI move choices must mock or spy on `Math.random` (`vi.spyOn(Math, 'random')`) to ensure deterministic evaluation.
- **GSAP Timer Mocking & Teardown in Vite+**: When mocking `gsap.delayedCall` in `tests/vitest.setup.ts`, always call `timerId.unref()` on the created `setTimeout` handles and track active timers in a set cleared in `afterEach`.
- **Node 26 WebStorage Fork Flag**: Under Node.js 26+, child worker processes spawned via Vitest/Vite+ fork pools should include `execArgv: ['--no-experimental-webstorage']` in `vite.config.ts`.
- **Streamed Simulation Runner Output Mandate**: Long-running sequential simulation drivers MUST use asynchronous `spawn` with real-time `stdout`/`stderr` chunk piping instead of blocking `execSync` buffering.
- **Emoji-First Log Formatting**: All simulation and worker logs MUST start strictly with the action emoji at column 0 (`▶️`, `✅`, `❌`, `✨`, `🚀`, `⚠️`, `⏭️`) followed by `[TAG] [PROGRESS%] (CURRENT/TOTAL) Message`.

## Verification

- Run `npm run test` or `npm run auditor` to verify test suite health.

## Child DOX Index

- [fixtures/](./fixtures/AGENTS.md): Domain module documentation for shared test fixtures and matrices.
- [helpers/](./helpers/AGENTS.md): Domain module documentation for helpers.
- [integration/](./integration/AGENTS.md): Domain module documentation for integration.
- [node/](./node/AGENTS.md): Domain module documentation for node.
- [unit/](./unit/AGENTS.md): Domain module documentation for unit.
