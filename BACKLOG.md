# Purpose

Single source of truth for active focus and parked items across AI sessions. Rules live in [AGENTS.md](./AGENTS.md) under `Pragmatic Flow-Guide Contract (WIP = 1)`.

## Active (max 1)

<!-- Keep at most one item here. Do not start a second task until this item is committed or explicitly parked. -->

## Next

<!-- Prioritized queue ready to pull into Active once it is empty. -->

- **PvE Pokémon League (Indigo Plateau)**: Complete pending integration items tracked in [docs/backlog_pendientes_pvp_ligas_torneos.md](./docs/backlog_pendientes_pvp_ligas_torneos.md) (§1).
- **Get PvP working**: Restore/complete end-to-end PvP battle flow and ranked/matchmaking integration (see [docs/backlog_pendientes_pvp_ligas_torneos.md](./docs/backlog_pendientes_pvp_ligas_torneos.md)).
- **Party system**: Design and implement a player party / co-op group system.
- **Audit Docker servers & evaluate channel-based unification**: Check how many Docker containers/servers are running due to high PC resource usage, and evaluate consolidating them into a single server split by channels (e.g., live game vs. testing channel with debug options enabled).
- **Out-of-combat HUD quick slots (hotbar)**: Add square shortcut slots on the overworld HUD to assign bag items (investigate useful items, starting with Repel) with configurable keybindings in Controls.
- **Integrate `AdventureLocationHud.vue` into the real game HUD & retire `test_aventura` copy**: Move the location/action dock and hunt controls out of [test_aventura/components/adventure/AdventureLocationHud.vue](./test_aventura/components/adventure/AdventureLocationHud.vue) into the production HUD (`src/components/adventure/` + `hudLayout` store) so it stops depending on `test_aventura` and supports resizing/repositioning from **Settings → HUD** like the other widgets.
- **Sanitize `fallow` v4.1.0 `health` & `unused-store-member` backlog (optional future cleanup)**: `dead-code` errors (`stale-suppression`, `unused-class-member`, `unused-type`, `duplicate-export`) are resolved, and with `@francogp/auditor v10.27.10` + `fallow-type-aware@4.1.0` `validate_fallow` passes (`0 errors / 0 warnings`). Remaining raw `fallow` items are `unused-store-member` warnings (23, several used via runtime/contracts) and `health` complexity hotspots (starting at `src/logic/battle/resolution.ts` and `test_aventura/logic/map/portDockPierEngine.ts`).

## Parked Ideas & Bugs

<!-- Items spotted mid-task. Agents append here instead of mixing unrelated changes into the active task. -->

- **PostgreSQL `anon` EXECUTE privilege on `get_or_create_active_guardian()`** (spotted during `safe-commit` Gate 2.1 on `2026-12-28`): `tests/node/security/mmo_security_and_rpcs.test.ts` fails in real PostgreSQL 17 with `AssertionError: anon must not have EXECUTE on get_or_create_active_guardian()` (`true !== false`). Investigate `20261223204500_global_guardian_spawns.sql` / `20261226160000_war_coins_and_defenders_rpcs.sql` and default role privileges.
- **6 pre-existing raw SCSS variables inside inline `style=""` attributes** (spotted when expanding `modalArchitectureContract.spec.ts` to all `src/components/` on `2026-12-29`): move inline SCSS vars into `<style scoped lang="scss">` in `DebugTrainerBattleLauncher.vue`, `DebugTrainerMetaCard.vue`, `AdventureCheatPanel.vue`, `AdventureEventModal.vue`, `AdventureManualSidebar.vue`, and `BattleInfoCardLevelRow.vue`, then remove them from `RAW_SCSS_INLINE_STYLE_PARKED_ALLOWLIST`.
