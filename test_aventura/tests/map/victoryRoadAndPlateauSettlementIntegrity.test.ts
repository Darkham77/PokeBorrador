/**
 * test_aventura/tests/map/victoryRoadAndPlateauSettlementIntegrity.test.ts
 *
 * Tier 1 & Tier 2 unit test suite verifying:
 * 1. Victory Road dual-mouth tunnel pair linking Route 22/23 to Indigo Plateau stairs.
 * 2. Route 22/23 path purity with zero 1-cell wide bridge deformities.
 * 3. Cinnabar Island settlement: 100% building footprint on uniform flat elevation (zero cliff overhang).
 * 4. Zero tall grass in any urban footprint across Kanto and Johto.
 */

import { describe, expect, it } from 'vite-plus/test';

import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';

describe('Victory Road, Plateau Settlement & Urban Tall Grass Integrity (400x400 Parcel-First)', () => {
  it('guarantees Victory Road tunnel links Route 22/23 to Indigo Plateau and Indigo Plateau has walkable stairs', () => {
    const { continent, pois, routeNetwork } = buildCanonicalRegionMap('kanto');

    const vrEntry = pois.find((p) => p.id === 'victory_road_entry');
    const vrExit = pois.find((p) => p.id === 'victory_road_exit');
    const league = pois.find((p) => p.id === 'indigo');

    expect(vrEntry, 'Victory Road south entrance must exist').toBeDefined();
    expect(vrExit, 'Victory Road north exit must exist').toBeDefined();
    expect(league, 'Indigo Plateau must exist').toBeDefined();
    expect(league!.elevation).toBe(1);

    const vrWarp = routeNetwork.edges.find(
      (e) =>
        e.isTransitCaveWarp &&
        e.fromNodeId === 'victory_road_entry' &&
        e.toNodeId === 'victory_road_exit'
    );
    expect(vrWarp, 'Victory Road tunnel warp must link entry and exit').toBeDefined();

    // Indigo Plateau must have at least one stair connecting Route 23 to elevation 1
    const indigoStairs = continent.placedStairs.filter(
      (st) =>
        st.x >= league!.gridX - 4 &&
        st.x <= league!.gridX + league!.footprint.width + 4 &&
        st.y >= league!.gridY &&
        st.y <= league!.gridY + league!.footprint.height + 8
    );
    expect(indigoStairs.length, 'Indigo Plateau must have south stairs').toBeGreaterThanOrEqual(1);
  });

  it('guarantees Route 22/23 has zero 1-cell wide bridge deformities', () => {
    const { routeNetwork } = buildCanonicalRegionMap('kanto');

    for (let y = 50; y <= 180; y++) {
      for (let x = 20; x <= 70; x++) {
        if (!routeNetwork.bridgeGrid[y]?.[x]) continue;
        const bNeighbors = [
          { dx: 0, dy: -1 },
          { dx: 0, dy: 1 },
          { dx: -1, dy: 0 },
          { dx: 1, dy: 0 }
        ].filter((n) => routeNetwork.bridgeGrid[y + n.dy]?.[x + n.dx]);
        expect(
          bNeighbors.length,
          `Bridge at (${x},${y}) must not be an isolated 1-cell strip`
        ).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('guarantees Cinnabar Island buildings sit 100% on uniform flat ground with zero cliff overhang', () => {
    const { continent, pois } = buildCanonicalRegionMap('kanto');
    const cinnabar = pois.find((p) => p.id === 'cinnabar');
    expect(cinnabar).toBeDefined();
    expect(cinnabar!.urbanLayout!.buildings.length).toBeGreaterThan(0);

    for (const b of cinnabar!.urbanLayout!.buildings) {
      for (let dy = 0; dy < b.height; dy++) {
        for (let dx = 0; dx < b.width; dx++) {
          const cellElev = continent.heightmap[b.y + dy]?.[b.x + dx];
          expect(
            cellElev,
            `Building ${b.id} cell at (${b.x + dx}, ${b.y + dy}) must sit on flat elevation 0`
          ).toBe(0);
        }
      }
    }
  });

  it('guarantees 100% zero tall grass tiles inside any urban footprint across Kanto and Johto', () => {
    for (const preset of ['kanto', 'johto'] as const) {
      const { pois, wilderness } = buildCanonicalRegionMap(preset);

      for (const poi of pois) {
        if (poi.type !== 'city' && poi.type !== 'metropolis' && poi.type !== 'town') continue;

        for (let y = poi.gridY; y < poi.gridY + poi.footprint.height; y++) {
          for (let x = poi.gridX; x < poi.gridX + poi.footprint.width; x++) {
            const isTallGrass = wilderness.tallGrassGrid[y]?.[x];
            expect(
              isTallGrass,
              `Tall grass must NOT exist inside ${poi.name} (${poi.id}) in ${preset} at (${x}, ${y})`
            ).toBeFalsy();
          }
        }
      }
    }
  });
});
