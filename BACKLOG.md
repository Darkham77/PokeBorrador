# Purpose

Single source of truth for active focus and parked items across AI sessions. Rules live in [AGENTS.md](./AGENTS.md) under `Pragmatic Flow-Guide Contract (WIP = 1)`.

## Active (max 1)

<!-- Keep at most one item here. Do not start a second task until this item is committed or explicitly parked. -->

## Next

<!-- Prioritized queue ready to pull into Active once it is empty. -->

- **PvE Pokémon League (Indigo Plateau)**: Complete pending integration items tracked in [docs/backlog_pendientes_pvp_ligas_torneos.md](./docs/backlog_pendientes_pvp_ligas_torneos.md) (§1), and visually redesign [IndigoPlateauModal.vue](./src/components/modals/IndigoPlateauModal.vue) (Indigo Plateau header banner, Elite Four + Champion portraits, and richer mode/mutator/reward cards matching the Gauntlet modal quality).
- **Get PvP working**: Restore/complete end-to-end PvP battle flow and ranked/matchmaking integration (see [docs/backlog_pendientes_pvp_ligas_torneos.md](./docs/backlog_pendientes_pvp_ligas_torneos.md)).
- **Party system**: Design and implement a player party / co-op group system.
- **Online multiplayer players visible on the 2D map**: Design and implement real-time/presence rendering of online players on [KantoAdventureView.vue](./src/views/adventure/KantoAdventureView.vue) / [AdventureWorldCanvas.vue](./src/components/adventure/AdventureWorldCanvas.vue) (node/tile coordinates, active player skin & companion, GSAP interpolation, nameplates/interaction menu, and low-power/visibility caps).
- **Johto `ss_aqua_ticket` symmetric inter-region link**: When Johto (`olivine_port`) and starter-region selection (Kanto ↔ Johto) enter production, wire `ss_aqua_ticket` symmetrically so players starting in Johto can travel from Olivine Port to Vermilion Port (`interRegionLinks`) and vice versa.
- **Audit Docker servers & evaluate channel-based unification**: Check how many Docker containers/servers are running due to high PC resource usage, and evaluate consolidating them into a single server split by channels (e.g., live game vs. testing channel with debug options enabled).
- **Out-of-combat HUD quick slots (hotbar)**: Add square shortcut slots on the overworld HUD to assign bag items (investigate useful items, starting with Repel) with configurable keybindings in Controls.
- **Decouple `test_aventura/` from production game (Phases 3–5)** — Phase 1 (`7a3b5d1`), Phase 2 (`bb1f12c`), **Phase 3 completed** (promoted `AdventureWorldCanvas.vue`, `KantoAdventureView.vue`, adventure pathfinding/graph/canvas runtime, and baked Official Kanto `RegionPackage` + lossless WebP sprites into `src/` and `public/assets/world/kanto/`, deleted obsolete `AdventureTestView` & `/test-aventura`, removed `copy-test-aventura-canon-assets` from `vite.plugins.ts`, and eliminated all `src/` -> `test_aventura/` imports while keeping `test_aventura/` wrappers one-way `test_aventura/` -> `src/`), and **Phase 4 completed** (`RegionPackage` / territory-flag priority & compiler (`regionPackageCompiler.ts`, `kantoRuntimeBaker.ts`, `bake_region_runtime.ts`), unified `Continent Studio` authoring (`StudioRegionTab`, `StudioInspectorTab`, `StudioBoxesAndFlagsOverlay`, `RegionalNetworkSvgOverlay`, Johto `worldPlacement` + `interRegionLinks`), deleted legacy `KantoBoxesFlagsEditorView` & `RegionalBrushDock` + SVG export/import, and verified 0 ForcedReflows + 165 FPS + WCAG 100 accessibility):
  - **Phase 5 (optional, later)**: Retire `useLegacyHud` and legacy HUD dead code once the new HUD is fully consolidated.
- **Sanitize `fallow` v4.1.0 `health` & `unused-store-member` backlog (optional future cleanup)**: `dead-code` errors (`stale-suppression`, `unused-class-member`, `unused-type`, `duplicate-export`) are resolved, and with `@francogp/auditor v10.27.10` + `fallow-type-aware@4.1.0` `validate_fallow` passes (`0 errors / 0 warnings`). Remaining raw `fallow` items are `unused-store-member` warnings (23, several used via runtime/contracts) and `health` complexity hotspots (starting at `src/logic/battle/resolution.ts` and `test_aventura/logic/map/portDockPierEngine.ts`).

## Parked Ideas & Bugs

<!-- Items spotted mid-task. Agents append here instead of mixing unrelated changes into the active task. -->

- **PostgreSQL `anon` EXECUTE privilege & parallel RLS race in `mmo_security_and_rpcs.test.ts`** (spotted during `safe-commit` Gate 2.1 on `2026-12-28`, updated `2026-12-29`): `tests/node/security/mmo_security_and_rpcs.test.ts` fails standalone `anon` privilege checks intermittently or hits `war_dominance` RLS/PK assertion races when running in parallel against the shared ephemeral PostgreSQL container (passed `4/4` in `599ms` standalone). Investigate migration `20261223204500_global_guardian_spawns.sql` / `20261226160000_war_coins_and_defenders_rpcs.sql` and isolate container state across parallel DB tests.
- **120s Vitest CPU-contention timeouts in full `npm run test` batches** (spotted during `safe-commit` Gate 2.1 on `2026-12-29`): `tests/unit/battle/saves_backup_audit.spec.ts` (passed in `47.5s` standalone), `tests/node/auditors/validate_sql_migrations.test.ts` (passed standalone), and `test_aventura/tests/map/block10GameFreakPolish.test.ts` (passed `30/30` in `52.6s` standalone) exceed the default `120000ms` timeout under full multi-worker suite load. Audit concurrency limits or test optimization in `scripts/testing/run_tests.ts`.
- **3 pre-existing raw SCSS variables inside inline `style=""` attributes** (spotted when expanding `modalArchitectureContract.spec.ts` to all `src/components/` on `2026-12-29`): move inline SCSS vars into `<style scoped lang="scss">` in `DebugTrainerBattleLauncher.vue`, `DebugTrainerMetaCard.vue`, and `BattleInfoCardLevelRow.vue`, then remove them from `RAW_SCSS_INLINE_STYLE_PARKED_ALLOWLIST` (obsolete `AdventureCheatPanel.vue`, `AdventureEventModal.vue`, and `AdventureManualSidebar.vue` deleted in Phase 3).
