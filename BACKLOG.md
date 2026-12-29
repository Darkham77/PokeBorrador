# Purpose

Single source of truth for active focus and parked items across AI sessions. Rules live in [AGENTS.md](./AGENTS.md) under `Pragmatic Flow-Guide Contract (WIP = 1)`.

## Active (max 1)

<!-- Keep at most one item here. Do not start a second task until this item is committed or explicitly parked. -->

## Next

<!-- Prioritized queue ready to pull into Active once it is empty. -->

- **Fix HUD and modals**: Review and fix layout, styling, and interaction issues across HUD elements and modals.
- **PvE Pokémon League (Indigo Plateau)**: Complete pending integration items tracked in [docs/backlog_pendientes_pvp_ligas_torneos.md](./docs/backlog_pendientes_pvp_ligas_torneos.md) (§1).
- **Get PvP working**: Restore/complete end-to-end PvP battle flow and ranked/matchmaking integration (see [docs/backlog_pendientes_pvp_ligas_torneos.md](./docs/backlog_pendientes_pvp_ligas_torneos.md)).
- **Party system**: Design and implement a player party / co-op group system.
- **Audit Docker servers & evaluate channel-based unification**: Check how many Docker containers/servers are running due to high PC resource usage, and evaluate consolidating them into a single server split by channels (e.g., live game vs. testing channel with debug options enabled).
- **Out-of-combat HUD quick slots (hotbar)**: Add square shortcut slots on the overworld HUD to assign bag items (investigate useful items, starting with Repel) with configurable keybindings in Controls.

## Parked Ideas & Bugs

<!-- Items spotted mid-task. Agents append here instead of mixing unrelated changes into the active task. -->

- **PostgreSQL `anon` EXECUTE privilege on `get_or_create_active_guardian()`** (spotted during `safe-commit` Gate 2.1 on `2026-12-28`): `tests/node/security/mmo_security_and_rpcs.test.ts` fails in real PostgreSQL 17 with `AssertionError: anon must not have EXECUTE on get_or_create_active_guardian()` (`true !== false`). Investigate `20261223204500_global_guardian_spawns.sql` / `20261226160000_war_coins_and_defenders_rpcs.sql` and default role privileges.
