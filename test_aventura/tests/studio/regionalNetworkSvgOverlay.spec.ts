/**
 * test_aventura/tests/studio/regionalNetworkSvgOverlay.spec.ts
 *
 * TIER 1 COMPONENT TESTS FOR REGIONAL NETWORK SVG OVERLAY
 *
 * Migrates `.autotile-defect-markers` (`is-brush-passthrough`) coverage from retired
 * `regionalBrushDock.spec.ts` and validates Phase 4 route selection, waypoint handles,
 * and midpoint insertion controls.
 *
 * @vitest-environment jsdom
 */

import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { nextTick } from 'vue';

import RegionalNetworkSvgOverlay from '../../components/studio/RegionalNetworkSvgOverlay.vue';
import type { ContinentMapResult } from '../../logic/map/continentGenerator.ts';
import { compileGeologicalAutotiling } from '../../logic/map/geologicalAutotilingEngine.ts';
import type { MacroBiome } from '../../logic/map/macroBiomeSynthesizer.ts';
import type { WaterTerrainKind } from '../../logic/map/waterAutotileEngine.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';

function buildMinimalContinent(width = 16, height = 16): ContinentMapResult {
  const terrainMatrix: WaterTerrainKind[][] = Array.from({ length: height }, () =>
    Array<WaterTerrainKind>(width).fill('grass')
  );
  const heightmap: number[][] = Array.from({ length: height }, () => Array<number>(width).fill(0));
  const biomeGrid: MacroBiome[][] = Array.from({ length: height }, () =>
    Array<MacroBiome>(width).fill('temperate_meadow')
  );
  const macroBiomes = {
    biomeGrid,
    transitionBufferGrid: Array.from({ length: height }, () => Array<boolean>(width).fill(false)),
    temperatureMap: new Float32Array(width * height),
    moistureMap: new Float32Array(width * height),
    stats: {
      temperate_meadow: width * height,
      mint_highland: 0,
      viridian_forest: 0,
      arid_desert: 0,
      volcanic_plateau: 0
    }
  };
  const geo = compileGeologicalAutotiling(terrainMatrix, heightmap, macroBiomes, {
    mountainPalette: 'brown'
  });

  return {
    width,
    height,
    seed: 1,
    mountainPalette: 'brown',
    terrainMatrix,
    heightmap,
    macroBiomes,
    resolvedWater: geo.resolvedWater,
    resolvedMountain: geo.resolvedMountain,
    resolvedMacroBiomes: geo.resolvedMacroBiomes,
    geologicalClusters: {
      massifs: [],
      paletteMatrix: Array.from({ length: height }, () =>
        Array<'brown' | 'gray' | 'volcanic'>(width).fill('brown')
      ),
      massifIdMatrix: Array.from({ length: height }, () => Array<string | null>(width).fill(null))
    },
    cells: geo.cells,
    placedStairs: []
  };
}

describe('RegionalNetworkSvgOverlay.vue', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('focuses defect markers only when brush is inactive and lets active brush clicks pass through', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useRegionalContinentStudioStore();
    const continent = buildMinimalContinent(16, 16);
    const mutableTerrain = continent.terrainMatrix.map((row) => [...row]);
    mutableTerrain[4]![4] = 'water';
    store.continentMap = {
      ...continent,
      terrainMatrix: mutableTerrain
    };
    store.pathGrid = Array.from({ length: 16 }, () => Array<boolean>(16).fill(false));
    store.manualPathGrid = Array.from({ length: 16 }, () => Array<boolean>(16).fill(false));
    store.bridgeGrid = Array.from({ length: 16 }, () => Array<boolean>(16).fill(false));
    store.refreshDetectedDefects();
    expect(store.filteredDefectRecords.length).toBeGreaterThan(0);

    store.isHealingBrushActive = false;
    store.setDefectFilterDomain('water');
    const wrapper = mount(RegionalNetworkSvgOverlay, {
      global: {
        plugins: [pinia],
        directives: { 'gsap-loop': {}, 'gsap-hover': () => {} }
      }
    });

    const markers = wrapper.findAll('.defect-marker-item');
    expect(markers.length).toBeGreaterThan(0);
    await markers[0]!.trigger('click');
    expect(store.activeDefectIndex).toBe(0);

    // Active brush mode: markers become passthrough so clicks directly on '!' heal/paint the tile
    store.activeDefectIndex = -1;
    store.isHealingBrushActive = true;
    await nextTick();
    expect(wrapper.get('.autotile-defect-markers').classes()).toContain('is-brush-passthrough');
    await markers[0]!.trigger('click');
    expect(store.activeDefectIndex).toBe(-1);
  });

  it('renders editable waypoint handles and inserts a midpoint waypoint on click for the selected route', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useRegionalContinentStudioStore();
    store.createBlankProject({ name: 'Test Waypoints', width: 256, regionId: 'johto' });
    const poiA = store.pois[0]!;
    const poiB = store.createPoiAt(36, 20, { id: 'city_wp_b', name: 'Ciudad Waypoint' });
    expect(poiB).not.toBeNull();

    const route = store.addRouteConnection(poiA.id, poiB!.id);
    expect(route).not.toBeNull();
    store.updateRouteWaypoints(route!.id, [
      { x: 20, y: 20 },
      { x: 40, y: 20 }
    ]);
    store.selectRoute(route!.id);

    const wrapper = mount(RegionalNetworkSvgOverlay, {
      global: {
        plugins: [pinia],
        directives: { 'gsap-loop': {}, 'gsap-hover': () => {} }
      }
    });

    expect(wrapper.find('#route-wp-handle-0').exists()).toBe(true);
    expect(wrapper.find('#route-wp-handle-1').exists()).toBe(true);
    expect(wrapper.find('#route-wp-insert-0').exists()).toBe(true);

    await wrapper.get('#route-wp-insert-0').trigger('click');
    expect(store.selectedRoute?.waypoints).toHaveLength(3);
    expect(store.selectedRoute?.waypoints[1]).toEqual({ x: 30, y: 20 });
  });
});
