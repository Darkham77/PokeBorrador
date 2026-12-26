# World Quests, Guided Kanto Campaign & Map Beacons (`!`)

Status: Approved (post-EGM Goldfish review)

## 1. Purpose

Replace unguided HM-only quest ordering (which showed `vermilion_old_rod` at 0 badges in Pallet Town) with a clear, beginner-friendly Kanto campaign starting directly at **Brock (Pewter Gym)**, paired with uniform-size zoom-invariant exclamation mark (`!`) map beacons and a screen-space popover with **"Ir / Trazar ruta"**.

## 2. Design Decisions (Resolved via EGM Goldfish Review)

1. **First mission (#1)**: Directly `Tu Primera Medalla: Brock` at Pewter Gym (`pewter_gym`), with guiding text mentioning Route 1 and Viridian Forest.
2. **Map Beacons (`!`)**:
   - Uniform visual size across all categories (`34px × 34px`), counter-scaled with `--quest-beacon-inv-scale` (`clamp(1 / zoom, 0.4, 12)`) so pins remain bright and legible from full-map zoom-out (`minZoom`) to max zoom.
   - Category colors:
     - `main_story`: bright yellow (`!`) — single active main-story pin.
     - `side`: bright blue (`!`) — unlocked/available optional quests (co-located quests deduplicated into 1 pin).
     - `event`: bright green (`!`) — reserved category supported end-to-end by `AdventureQuestBeacon` and `AdventureWorldCanvas.vue`.
   - Clicking any beacon opens `QuestBeaconPopover.vue` in screen-space (`@pointerdown.stop`, `Escape` to close, works in both MMO HUD and Legacy HUD) with an **"Ir / Trazar ruta"** button that invokes `planTravelToQuestBeacon`.
3. **Persistence & Future Extensibility (No YAGNI bloat)**:
   - Keep `kantoProgress.completedQuests` strictly append-only (`picklist(KANTO_QUEST_IDS)`) so all existing saves validate cleanly under Valibot `saveDataSchema` with zero migration shims.
   - Future regions use their own dedicated optional progress slice; repeatable/timed events remain separate from permanent regional `completedQuests`.
   - All `src/` ↔ `test_aventura/` coupling stays strictly through DTO interfaces in `test_aventura/types/adventure/poiMarkerTypes.ts`.
4. **Guidance Ordering vs. Completion**:
   - `prerequisites` controls HUD guidance ordering and side-quest visibility ONLY. Early completion by veteran players always succeeds immediately.
   - Automatic milestones run silently on boot (`silent: true`) to backfill existing saves without toast spam.
   - `resolveQuestGuidance(ctx)` is the single source of truth shared by `KantoMmoHudOverlay.vue`, `KantoQuestLogHud.vue`, and `CroquisKantoEmbed.vue`.

## 3. Critical Bugs Resolved During Review

1. **Snorlax R12/R16 softlock**: Removed `pokeflauta` and generic `snorlax_despierto` from `PROGRESSION_GATES.snorlaxR12` / `snorlaxR16` so Snorlax remains rendered and clickable until actually battled (`snorlax_r12_cleared` / `snorlax_r16_cleared`). Added `kanto_r11_gate_link` and `allowedApproachRouteIds` (`['route12', 'route11']`) so players approaching from Route 11 can engage Snorlax R12, and propagated `quest.reward.storyFlags` (`'snorlax_awake'`) on static encounter clear.
2. **S.S. Anne (`vermilion_port`) deadlock**: Added `entryNodeId: 'vermilion_port'` and `fallbackSafeNodeId: 'vermilion'` to `KANTO_GAUNTLETS.ss_anne` so entering Puerto Carmín triggers the gauntlet.
3. **`hasChampionTitle` & `unlockedCosmetics` persistence gap**: Added both optional fields to `saveDataSchema` and `serializeState()`, and derived `leagueStore.hasChampionTitle` reactively from `gameStore.state.hasChampionTitle`.
4. **Saffron Guards edge matchers**: Expanded `saffron_guard_drink.trigger.edgeIdMatches` to cover merged `*_gate_approach` and `stitched_junction_r[5-8]` edges.
5. **Co-located beacons & obsolete vouchers**: Deduplicated beacons by spatial target key (`main_story` > `event` > `side`), hid non-beacon auto-rewards (`indigo_league_unlocked`, `saffron_silph_card_key`), and suppressed `vermilion_bike_voucher` when `cerulean_bicycle` is already completed.

## 4. Kanto Main Story Campaign Order (`gyms.ts`-aligned)

1. `kanto_gym_pewter` → `pewter_gym`
2. `kanto_gym_cerulean` → `cerulean_gym`
3. `cape_ss_anne_ticket` → `bills_cottage`
4. `vermilion_hm_cut` → `vermilion_port` (S.S. Anne)
5. `kanto_gym_vermilion` → `vermilion_gym`
6. `kanto_gym_celadon` → `celadon_gym`
7. `celadon_silph_scope` → `celadon_game_corner`
8. `lavender_pokemon_tower` → `lavender_pokemon_tower`
9. `route12_snorlax` → Snorlax R12 (`route_kanto_r12_north` / `route_kanto_r11`)
10. `kanto_gym_fuchsia` → `fuchsia_gym`
11. `fuchsia_safari_pass` → `fuchsia_safari_gate`
12. `fuchsia_hm_surf` → `fuchsia_safari_gate`
13. `fuchsia_hm_strength` → `fuchsia_safari_gate`
14. `saffron_guard_drink` → Saffron Guard (`route_kanto_r7/r5/r6/r8`)
15. `saffron_silph_co_cleared` → `saffron_silph_co`
16. `kanto_gym_saffron` → `saffron_gym`
17. `cinnabar_secret_key` → `cinnabar_mansion`
18. `kanto_gym_cinnabar` → `cinnabar_gym`
19. `kanto_gym_viridian` → `viridian_gym`
20. `indigo_league_unlocked` (background auto-reward at 8 badges, `showMapBeacon: false`)
21. `kanto_pokemon_league_champion` → `indigo_pokemon_league`

### Side Quests (`side`, blue `!`)

- `vermilion_old_rod` (prereq `kanto_gym_cerulean`) → `vermilion_fan_club`
- `vermilion_bike_voucher` (prereq `kanto_gym_cerulean`, hidden if `cerulean_bicycle` done) → `vermilion_fan_club`
- `cerulean_bicycle` (prereq `vermilion_bike_voucher`) → `cerulean_bike_shop`
- `route2_hm_flash` (prereq `vermilion_hm_cut`) → `route_kanto_r2_east`
- `route16_snorlax` (prereq `lavender_pokemon_tower`) → `route_kanto_r16`
- `route16_hm_fly` (prereq `vermilion_hm_cut`, `kanto_gym_celadon`) → `r16_fly_house`
- `saffron_silph_card_key` (prereq `saffron_guard_drink`, `lavender_pokemon_tower`, `showMapBeacon: false`)

## 5. Verification Strategy

- `tests/unit/adventure/kantoQuestProgression.test.ts` (Node): DAG integrity, metadata target resolution, selector priority/dedup/suppression, silent backfill, `0 -> 8 badges -> League` reachability walkthrough with 0-badge wild level-ceiling guard, and `hasChampionTitle` save round-trip.
- `test_aventura/tests/officialKantoWorld.test.ts`: Updated Snorlax R12/R16 battle-gated assertions.
- `scripts/e2e/system/kanto_quest_guidance.simulation.ts` (Playwright): Fresh 0-badge account sees Brock quest (not Old Rod), yellow `!` visible over Pewter Gym across zoom levels, clicking opens popover with **"Ir / Trazar ruta"**.
