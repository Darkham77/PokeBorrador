# Purpose

Pure runtime engines for the promoted official Kanto 2D map.

## Ownership

World Exploration & Map Integration Team.

## Local Contracts

- Zero imports from `test_aventura/` or `continentStudioStore`. All English-to-Spanish gate translations live strictly inside `src/composables/adventure/useCroquisProductionAdapter.ts`.
- All route gate IDs are strict canonical English Kanto unions from `src/types/world/adventure.ts`.
- Every quest in `src/data/world/kantoQuests.ts` MUST declare an explicit `trigger: KantoQuestTrigger` (`building`, `gate_obstacle`, `gauntlet`, `static_encounter`, or `automatic_milestone`). No `if (event.poiId === ...)` fallback routing is allowed in `onBuildingInteract`.
- Multi-quest buildings (e.g. `vermilion_fan_club`, `fuchsia_safari_gate`) evaluate eligibility with `canCompleteKantoQuest` and pick the first eligible quest in canonical declaration order.
- Reusable HMs (`hm01`–`hm05`) live in `src/logic/items/helpers/hmItems.ts`, validate via `canLearnMove`, are protected in `PROTECTED_ITEM_IDS`, and are NEVER consumed upon use.
- **New-Region Progression Checklist**:
  1. Declare every quest with an explicit typed `trigger` matched against real compiled building/route IDs.
  2. Never attach a `gate` or `buildingGates` rule requiring a key item or story flag to the same building that grants it.
  3. Sync gauntlet completions and static encounters to `completedQuests` via O(1) lookup dictionaries (`QUEST_IDS_BY_GAUNTLET_ID`, `QUEST_IDS_BY_STATIC_ENCOUNTER_ID`).
  4. Ship both a **Contract Validator** (matching triggers & zero circular gates) and a **Fixed-Point BFS Reachability Simulator** evaluating edge gates AND `buildingGates` from the starting node through all 8 badges and the Pokémon League.

- [`croquisDebugBridge.ts`](./croquisDebugBridge.ts): Module implementation.
- [`fishingRodHelpers.ts`](./fishingRodHelpers.ts): Permanent fishing rod catalog metadata, `getOwnedFishingRods` (SSoT over `kantoProgress.keyItems`), `resolveActiveFishingRod`, and `resolveRodAfterUnlock`.
- [`gauntletEngine.ts`](./gauntletEngine.ts): Module implementation.
- [`hudOrbitPosition.ts`](./hudOrbitPosition.ts): Pure world-to-screen projection and viewport-clamped close-orbit positioning math for the 4 directional tactile plates around Red.
- [`kantoMapMarkers.ts`](./kantoMapMarkers.ts): Pure O(1) resolver for daily guardians, faction dominance, and active class route markers on the Kanto 2D map.
- [`kantoNavPathfinder.ts`](./kantoNavPathfinder.ts): Module implementation.
- [`kantoQuestEvents.ts`](./kantoQuestEvents.ts): Module implementation.
- [`kantoSpriteAnimator.ts`](./kantoSpriteAnimator.ts): Module implementation.
- [`offscreenPlayerPointer.ts`](./offscreenPlayerPointer.ts): Module implementation.
- [`poiLabelScale.ts`](./poiLabelScale.ts): Pure zoom counter-scaling (`computePoiLabelZoomScale`) keeping POI/route labels legible across zoom levels and cave/mountain node predicate (`isCaveOrMountainNode`).
- [`transitEncounterEngine.ts`](./transitEncounterEngine.ts): Module implementation.
- [`routeGateEvaluator.ts`](./routeGateEvaluator.ts): Canonical Kanto route gate evaluator with explicit deferred-gate override.
- [`kantoQuestEngine.ts`](./kantoQuestEngine.ts): Pure quest eligibility, completion, trigger resolution, automatic milestone evaluator, and O(1) gauntlet/static-encounter lookups.
- [`visionRadiusEngine.ts`](./visionRadiusEngine.ts): Pure world-space vision radius calculator (day phase, season, weather, cave) and screen-pixel floor clamp for the Kanto 2D fog-of-war circle.

## Work Guidance

- Keep all pure runtime engines decoupled from Vue, Pinia, and `test_aventura/`.
- Pair every new region quest dataset with both a contract test and a fixed-point BFS reachability test.

## Verification

- `npm run auditor`
- `npm run test`
