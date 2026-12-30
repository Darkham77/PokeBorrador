# Purpose

Encapsulated prototyping sandbox, studio suite, and experimental environment for 2D adventure mechanics, procedural map engines, and tilemap editors.

## Ownership

Game Mechanics / World Exploration Prototyping.

## Local Contracts

- **One-Way Sandbox Dependency (`test_aventura/` -> `src/`)**: Production world navigation and canvas rendering (`AdventureWorldCanvas.vue`, `KantoAdventureView.vue`, pathfinding, `RegionPackage` loader, and baked Kanto WebP sprites under `public/assets/world/kanto/`) live in `src/` with zero imports from `test_aventura/`. Standalone sandbox tools inside `test_aventura/` (`App.vue`, Continent Studio editors, procedural generators, `tests/`) wrap and extend the `src/` runtime one-way.
- **Production Region Runtime Compilation**: Whenever Official Kanto, Johto, or custom exported Studio region semantics or runtime sprites change, regenerate `<outDir>/{<regionId>_package.json,<regionId>_visual.json,<regionId>_ground.webp,canon/*.webp}` via `npm run bake:region-runtime` (`scripts/assets/bake_region_runtime.ts`, or `scripts/assets/bake_official_kanto_runtime.ts` for Official Kanto defaults; never import raw `test_aventura/assets/` into production builds).
- **Encapsulated Assets Namespace**: Tiles, sprites, and prefabs used by this suite reside exclusively in `test_aventura/assets/` to ensure zero contamination of `public/assets/` or `_raw-assets/`.
- **Documentation Preservation**: Design documents located here record exploratory architectural models for the Kanto/Johto world graph.
- **BFS Seed-Marking Invariant (`floodFillGrid`)**: `floodFillGrid` (`test_aventura/logic/utils/gridBfsUtils.ts`) marks only neighbors `(nx, ny)` as visited, not initial seed cells. Callers such as `computeOceanMask` MUST mark each border seed `visited[y][x] = true` (guarded against duplicates) before invoking `floodFillGrid`.
- **Boolean Gate Preservation (`mergeStitchedGateRules`)**: When stitching a `mode: 'any'` rule (e.g. `snorlaxR12`/`snorlaxR16`) with a `mode: 'all'` rule (e.g. `cyclingRoadNorth`), preserve sub-rules via `allOf?: readonly RouteGateRule[]` instead of flattening them into a single `mode: 'all'`.
- **No Circular Building Gate Softlocks**: `fuchsia_safari_gate` MUST NOT carry `PROGRESSION_GATES.safariZone` because the `fuchsia_safari_pass` quest granting `pase_safari` takes place inside it.
- **Intentional Encounter-Free Gaps**: When `officialZoneGrid` is active in `KantoAdventureView.vue`, tiles with `ZONE_CODE_UNASSIGNED (0)` or `ZONE_CODE_SAFE (255)` must return `checkNode = null` (never fall back to `targetNode`).
- **Runtime Route ID Resolution**: `resolveNodeForZoneCode` must match `route_kanto_r<code>` (produced by `continentAdventureGraph.ts`), and `resolveCroquisNodeToMapRouteId` must resolve both `route_kanto_r*` and `kanto_r*` prefixes.
- **Roadside Cave PokéCenters**: `adventureGraphConsolidation.ts` attaches absorbed roadside PokéCenter (`actionKind === 'heal'`) hotspots to any adjacent cave node (`role === 'cave'`), such as `mt_moon` and `rock_tunnel`.

## Key Files

- [`App.vue`](./App.vue): Multitool Hub and top navigation bar for the 4 sandbox tools.
- [`main.ts`](./main.ts): Application bootstrap mounting Pinia and memory router.

## Work Guidance

- To test the visual suite, launch `npm run dev` and open `http://localhost:5173/test_aventura/index.html`.
- For unit testing, run `npm run test:node test_aventura/tests/` (or `npm test test_aventura/tests/`).

## Verification

- `npm run auditor:dox-integrity`
- `npm run auditor:lint`

## Child DOX Index

- [assets/AGENTS.md](./assets/AGENTS.md): Visual assets, tilesets, and studio textures catalog.
- [components/AGENTS.md](./components/AGENTS.md): Reusable UI components and studio canvas viewports.
- [composables/AGENTS.md](./composables/AGENTS.md): Composable helpers for texture atlas management.
- [config/AGENTS.md](./config/AGENTS.md): Map prop definitions, structural templates, and studio constants.
- [data/AGENTS.md](./data/AGENTS.md): Static datasets, manifests, and Johto map graph bundles.
- [docs/AGENTS.md](./docs/AGENTS.md): Design documentation and exploration architecture specs.
- [logic/AGENTS.md](./logic/AGENTS.md): Mathematical, procedural, and pathfinding logic engines.
- [stores/AGENTS.md](./stores/AGENTS.md): Pinia state stores for map generation and camera viewports.
- [styles/AGENTS.md](./styles/AGENTS.md): Scoped CSS animation keyframes and styles.
- [tests/AGENTS.md](./tests/AGENTS.md): Algorithmic unit tests for autotiling and generation mechanics.
- [types/AGENTS.md](./types/AGENTS.md): TypeScript contracts and domain models for maps.
- [views/AGENTS.md](./views/AGENTS.md): Top-level views and editor pages for the 4 suite tools.
