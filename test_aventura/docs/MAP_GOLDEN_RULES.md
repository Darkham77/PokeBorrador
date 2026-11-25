# Poké Vicio Overworld Map — 15 Golden Rules & Parcel-First Architecture

> Single compact constitution governing continental overworld generation (`test_aventura/`).
> Every rule in **Group A** is a hard physical invariant enforced in automated tests.
> Every rule in **Group B** is a visual/structural quality standard verified both by metrics and human visual inspection.

---

## Core Architectural Principle: Parcel-First ("Rooms & Corridors")

Instead of throwing random terrain/mountains/water first and trying to squeeze cities and bridges on top of collisions, continental overworlds follow the canonical Pokémon 4-layer pipeline:

1. **Layer 1 — Spatial Reservation (City Parcels + Route Boxes + Port Sea Corridor)**:
   - Allocate every settlement parcel (Towns, Cities, Gyms, Port + unobstructed sea-exit lane, League Plateau with integrated stairs, and 1–2 Badge 5+ Surf islands).
   - Allocate bounded **Route Boxes** (land corridors, river crossings, and Surf maritime channels) connecting the graph.
   - Maintain a single **Ownership / Reservation Matrix** so no downstream stage can overwrite a reserved city lot, port lane, cliff footprint, or building doorstep.
2. **Layer 2 — Impassable Natural Fill**:
   - Fill everything outside reserved parcels and route boxes with impassable natural world: continuous FireRed sea-rock ocean barriers, dense organic forest canopies, and organic multi-tier mountain massifs.
   - Apply organic waviness/noise **outward** on outer coastlines and mountain rims so silhouettes never look boxy, while keeping inner parcels and route boxes 100% protected.
3. **Layer 3 — Independent Local Decoration**:
   - Populate each City Parcel safely inside its own bounds (streets, buildings, curbs, plazas, benches).
   - Populate each Route Box safely inside its own bounds (tall grass clearings, 1-way jumpable ledges, signposts, flowers, straight water-only bridges, and wall-to-wall sealed gatehouses).
4. **Layer 4 — Strict Judge Verification + Mandatory 1:1 Player-Zoom Visual Sign-Off**:
   - Run the Strict Map Judge test suite (`test_aventura/tests/map/mapGoldenRulesJudge.test.ts`) across `128x128`, `256x256`, `400x400`, `Kanto`, and `Johto`.
   - **Mandatory 1:1 Player-Zoom Visual Inspection**: NEVER approve a map solely from zoomed-out satellite overviews (where 1 tile is ~5 px and overlapping props, 1-tile fences, or truck collisions are invisible). Every visual audit MUST include **1:1 native-scale crops** of: (1) Port + pickup truck + cargo, (2) a City perimeter & fences, (3) a Route with jumpable ledges + tall grass, and (4) a Mountain/Forest/Fountain boundary, inspected by eye before presenting results.

---

## Group A — 8 Hard Physical Invariants (Must NEVER Fail)

1. **Real Walkable & Surf Progression**:
   - From the starting town, every early/mid-game settlement (Badges 0–4) and the Port must be reachable on foot (without crossing water or cliffs).
   - **1 to 2 late-game island/coastal cities (Badge 5+, e.g. Cinnabar / Cianwood)** may be reachable strictly via **Surf maritime routes** framed by continuous sea-rock barriers.
   - The **Pokémon League** may use varied grand entrance settings across procedural seeds (elevated mountain plateau with connected stairs, ground-level ceremonial meadow/valley citadel, or coastal sanctuary), while canonical Kanto keeps its classic elevated Indigo Plateau; in **all** variants the League doorway must be 100% reachable (never walled off without stairs or paths).
2. **Water-Only Bridges & Unobstructed Port Exit**:
   - Wooden bridges may exist **exclusively on water cells** (zero bridge tiles on sand, grass, or dirt) as straight orthogonal spans.
   - No bridge, island, or barrier may cross in front of the Vermilion Port ship's open-ocean departure corridor.
3. **Zero Buildings on Cliffs, Water, or Beach Sand**:
   - No building footprint cell may overlap a mountain cliff, water cell, or loose beach sand. Every building doorway (`doorX, doorY + 1`) must remain unobstructed and connected to the local street/path.
4. **Zero Ghost Stone Plazas**:
   - Urban cobblestone/paved plaza tiles (`pavedPlazaCells`) may only exist inside a settlement footprint adjacent to real buildings (`<= 6` tiles on open plazas, or up to the enclosed outer wall within parcel bounds `<= 12` tiles on `full_stone_metropolis` + `walled_perimeter` cities)—never as empty slabs stranded in forests or wilderness.
5. **Zero Beach Fences or Blocked Exits**:
   - Fences and decorative bush rows may never be stamped on beach sand cells or blocking route entrances, doorways, or stair landings.
6. **Hermetic Route Gatehouses**:
   - Every route gatehouse must have a clean walkable corridor through its archway and impassable lateral seals anchored flush to surrounding trees or cliffs (zero walk-around bypasses).
7. **Functional Mountain Stairs & Single-Palette Cordilleras**:
   - Every elevated plateau hosting a landmark (such as the League) must include walkable stairs connected to the approach road. Each connected mountain massif uses a single coherent rocky palette (`brown` or `gray`).
8. **Single Ownership / Reservation Invariant**:
   - Reserved cells (Port sea corridor, building footprints, doorsteps, cliff walls, stair landings) are immutable to later decoration, path, or bridge passes.

---

## Group B — 7 Pokémon Aesthetic Mandates

1. **Organic Silhouettes (No Boxy Frames or Lego Rows)**:
   - Continents and presets must have natural peninsulas, bays, and varied coastlines—never a full-frame square box, never 3 boxy island-cities lined up like Lego bricks, and never giant naked sand blobs stranded mid-continent.
2. **Organic Mountain Ranges (No Giant Rectangles)**:
   - Mountain chains must form natural sinuous ridges and terraces (Mt. Moon / Victory Road style)—never massive solid rectangular blocks or closed rings trapping a town inside.
3. **Organic Dense Forest Canopies (No Orchard Columns)**:
   - Forests must form dense overlapping foliage walls with irregular clearings (Viridian Forest style). Planting trees in rigid identical vertical/horizontal columns (`| | | |`) is strictly forbidden.
4. **Continuous FireRed Maritime Rock Barriers**:
   - Ocean coastlines and Surf channels must be bordered by continuous sea-rock chains defining navigable sea lanes—never sparse isolated pebbles floating randomly in open water.
5. **Living GBA Routes**:
   - Every route corridor is framed by natural barriers and populated with clean tall-grass patches, useful 1-way jumpable ledges, signposts, wildflowers, and signature accents (bridges over rivers, cuttable shortcuts, berry groves).
6. **Distinct Urban Identities (FireRed Option A + Option 1)**:
   - Flat towns and routes use uniform classic green grass (`temperate_meadow` -> `poke_grass_plain.png`) with continuous autotiled dirt streets (`poke_dirt_path`) so city exits flow seamlessly into routes without stone-to-dirt scissor cuts or green-halo `poke_curb` overlays.
   - Crisp autotiled cobblestone (`CANONICAL_STONE_PLAZA_BRUSH`) is reserved strictly for civic focal plazas (Metropolis Fountain Plazas with vertical/horizontal benches and lamps) and the Pokémon League ceremonial plaza inside its Indigo Plateau pale-gravel courtyard (`volcanic_plateau`).
   - Subtle light-meadow clearings (`viridian_forest` -> `poke_grass_meadow_*`) appear only outside City Boxes and >= 2 tiles away from cliffs.
7. **Recognizable Kanto & Johto Presets**:
   - Canonical Kanto and Johto presets preserve their iconic geography (clean Cinnabar Island free of cliff-overlapping houses, unobstructed Vermilion Port, reachable Indigo Plateau, authentic non-square Johto silhouette).

---

## Parcel-First ("Cajas") Roadmap Status

- **Completed — Block 1 (`v1`–`v10`, `40/40` tests passing, `✨ Auto-Sanar (0)`)**:
  - Unified `128x128` & `256x256` Parcel-First engine wired to Studio sliders and 6 regional climate archetypes (`parcelClimateProfiles.ts`).
  - Continuous quantile-field mountain fill (1–3 tier canyons, gray granite & brown Mt. Moon clay), multi-axis rivers & organic lakes.
  - Authentic FireRed Option A ground discipline + Option 1 seamless dirt roads & civic cobblestone plazas.
  - Contact-sheet verified Block 1 assets: HM Cuttable Trees, HM Strength Boulders, Berry Seedling Gardens, Explorer Rest Camps, Gym Signs, symmetric League pedestals, Pewter Museum (`16x8`), and Pokémon Tower (`7x15`), with all broken/mislabeled sprites blacklisted.
- **Completed — Block 2 (Asymmetric Geography, Coastal Silence Bridges, Multi-Coast Surf Islands & Dual-Mouth Mountain Tunnels)**:
  1. Broke rigid `4x4` macro-sector lattice symmetry in `parcelFreeLayout256.ts` + `parcelFreeLayoutFeatures.ts` via irregular band widths, diagonal brick-stagger, AABB-guarded wide city jitter, and 5 asymmetric macro-silhouettes (`organic_arc`, `twin_valleys`, `diagonal_sweep`, `coastal_peninsula`, `grand_ring`).
  2. Added long coastal bay bridges (`silence_wood` Silence Bridge boardwalk style with verified 1-tile fishing balconies) strictly over open ocean bays/straits (`silenceBridgeKeys` wired through `canvasTerrainPathBlitter.ts` -> `resolveCanonicalBridges`), honoring `allowBridges: false`.
  3. Enabled multi-coast Badge 5+ Surf Islands across all 4 ocean flanks (`north`, `south`, `east`, `west`) with adaptive continent-facing gateways and continuous BFS-traced shallow-water Surf channels (`traceOceanSurfWaypoints`).
  4. Added dual-mouth mountain tunnel caves piercing shared massifs with a central rock divider spur between distinct valleys, emitting paired `cave_entrance` POIs (`transitPairId`, `isTransitCaveEntry`/`Exit`, `transitTargetId`) and `isTransitCaveWarp` edges.
  5. Hardened `WorldOccupancyBoard.tryClaimBuilding` (strict City Box containment), `parcelCityComposer.ts` (2-tile doorstep alignment, pine-after-streets ordering, Oak's Lab priority, east-flank League routing), and `2x2` diagonal coastal sand pinch cleanup for 0 raw autotile defects.
  6. Closed 5 user-reported 1:1 visual QA fixes (`41/41` tests in `parcelBoxWorldEngine.test.ts`): canonical `7x6` port dock with 3-tile-wide stone pier, zero orphan `1x1` grass capes & smooth coastal `grass | sand | water` rounding, real wall-to-wall HM01 Cut & MO04 Strength roadblocks on `pathGrid` (pine-first flanks, zero empty fenced pens), and authentic Route-1 anchored jumpable ledges with 3-row tall-grass bypass strips.
- **Completed — Block 3 (3A + 3B, `v0.8.0`, `124/124` test files / `915/915` tests passing, `✨ Auto-Sanar (0)`)**:
  1. **Block 3A**: Promoted Parcel-First ("Cajas") as the primary Continent Studio generator across `128²`, `256²`, and `400²` (`parcelFreeLayoutScale.ts`, `6×6` lattice @ 400) with regional climate selector (`climateArchetype`), canonical `Kanto`/`Johto` presets, and full `mapGoldenRulesJudge.test.ts` coverage (`136/136`).
  2. **Block 3B**: Added both-flank maritime Surf channel rock framing (`maritimeBarrierEngine.ts`), iconic route sub-zones (`parcelRouteSubzones.ts`: Viridian forest labyrinth ribs, Silence-Bridge approach signs, alpine lookouts), 13 context-aware 4-direction FireRed NPC archetypes (`parcelNpcComposer.ts` + 52 sprites in `canon/npcs/`), and SHA-256/1:1 deduplicated 2nd-batch Kanto prefabs (`house_pewter_slate` 5x5, complete `11x7` `power_plant` from `firered_route_10.png`, `poke_pot_clay_urn.png`, `poke_signpost_wood_small.png`, and docked `poke_ship_seagallop_east/west.png`).
- **Completed — Block 4A (4A–4A.6: Composable GBA Cities, Beaches, Coherent Perimeters & Living Overworld Pokémon)**:
  - Compact 10-typology GBA/Johto/Hoenn districts (`parcelCityGridTypologies.ts`, `parcelCityOrganicTypologies.ts`), 4-axis composable urban genome (`parcelCityPalettes.ts`, banning `highland_gravel` and rustic wood rails in stone cities), geographically varied beaches (`ensureCoastalSand2x2Backing`), merged `CANONICAL_SAND_BEACH_BRUSH` coastal cities, complete 4-corner flush `urban_hedge` / `urban_railing` stone perimeters, anti-repetition caps (`<= 2` urns, unique city Pokémon), and Option 3 `merrp` overworld Pokémon (`parcelPokemonComposer.ts`).
- **Next — Block 4B & 4C (Puzzle-Driven Routes & Exploration Rewards)**:
  1. **Block 4B (Puzzle-Driven Distinct Routes)**: Archetype-defining route geometry (internal cliff spurs & ledges in `mountain_pass`, wall-to-wall Route-1 ledge/tall-grass belts, branching dense forest labyrinths, zigzag bridge islets, organic meandering rivers, zero floating fences or duplicate signs).
  2. **Block 4C (Route Life & Exploration Rewards)**: Higher tactical trainer density (2–5 per route) and visible ground item Poké Balls rewarding detours behind HM Cut trees, ledges, and forest forks.
