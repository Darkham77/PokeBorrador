/**
 * test_aventura/tests/studio/studioToolOptionsBar.spec.ts
 *
 * TIER 1 COMPONENT TESTS FOR STUDIO TOOL OPTIONS BAR
 *
 * Replaces `regionalBrushDock.spec.ts` after retiring `RegionalBrushDock.vue`.
 * Validates:
 *   1. Tool-contextual controls across `select`, `heal`, `paint`, `line`, `fill`, and `eyedropper`.
 *   2. Paint category tabs, rock palettes, brush sizes/shapes, auto-heal toggle, and Eyedropper
 *      category auto-sync.
 *   3. Mountain healing policy (`erode`/`fill`), autotile defect domain filter, Prev/Next stepping,
 *      and absence of the retired duplicate `#btn-opt-heal-all-map` button.
 *
 * @vitest-environment jsdom
 */

import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { nextTick } from 'vue';

import StudioToolOptionsBar from '../../components/studio/StudioToolOptionsBar.vue';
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

describe('StudioToolOptionsBar.vue', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('shows contextual controls per active tool and supports POI placement toggle in select mode', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useRegionalContinentStudioStore();

    const wrapper = mount(StudioToolOptionsBar, {
      global: {
        plugins: [pinia],
        directives: { 'gsap-hover': () => {} }
      }
    });

    store.setActiveTool('select');
    await nextTick();
    await wrapper.get('#btn-opt-add-poi').trigger('click');
    expect(store.isPlacingPoiMode).toBe(true);

    store.setActiveTool('heal');
    await nextTick();
    expect(wrapper.find('#btn-opt-heal-domain-mountain').exists()).toBe(true);
    expect(wrapper.find('#btn-opt-heal-all-map').exists()).toBe(false);
    await wrapper.get('#btn-opt-heal-domain-water').trigger('click');
    expect(store.healingBrushDomain).toBe('water');

    store.setActiveTool('brush');
    store.setBrushMode('paint');
    await nextTick();
    expect(wrapper.find('#btn-opt-heal-domain-mountain').exists()).toBe(false);
    expect(wrapper.find('#btn-opt-cat-terrain').exists()).toBe(true);
  });

  it('switches paint categories, mountain palette, brush options, and auto-syncs Eyedropper target', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useRegionalContinentStudioStore();
    store.setActiveTool('brush');
    store.setBrushMode('paint');

    const wrapper = mount(StudioToolOptionsBar, {
      global: {
        plugins: [pinia],
        directives: { 'gsap-hover': () => {} }
      }
    });

    await wrapper.get('#btn-opt-cat-mountain').trigger('click');
    await wrapper.get('#btn-paint-target-elevation_raise').trigger('click');
    expect(store.paintTarget).toBe('elevation_raise');
    expect(wrapper.find('#btn-opt-rock-palette-gray').exists()).toBe(true);
    expect(wrapper.find('#btn-opt-rock-palette-volcanic').exists()).toBe(false);

    await wrapper.get('#btn-opt-rock-palette-gray').trigger('click');
    expect(store.mountainPalette).toBe('gray');

    await wrapper.get('#btn-opt-brush-size-9').trigger('click');
    expect(store.brushSize).toBe(9);

    await wrapper.get('#btn-opt-shape-circle').trigger('click');
    expect(store.brushShape).toBe('circle');

    await wrapper.get('#chk-opt-auto-heal').setValue(false);
    expect(store.autoHealOnPaint).toBe(false);

    // Eyedropper update auto-syncs category tab to match target category ('route')
    store.setPaintTarget('bridge_wood');
    await nextTick();
    expect(wrapper.get('#btn-opt-cat-route').classes()).toContain('active');
    expect(wrapper.get('#btn-paint-target-bridge_wood').classes()).toContain('active');
  });

  it('applies mountain policy, filters defects by domain, and steps Prev/Next updating activeDefect', async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = useRegionalContinentStudioStore();
    const continent = buildMinimalContinent(16, 16);
    const mutableTerrain = continent.terrainMatrix.map((row) => [...row]);
    mutableTerrain[4]![4] = 'water';
    const mutableHeight = continent.heightmap.map((row) => [...row]);
    mutableHeight[10]![10] = 1;
    store.continentMap = {
      ...continent,
      terrainMatrix: mutableTerrain,
      heightmap: mutableHeight
    };
    store.pathGrid = Array.from({ length: 16 }, () => Array<boolean>(16).fill(false));
    store.manualPathGrid = Array.from({ length: 16 }, () => Array<boolean>(16).fill(false));
    store.bridgeGrid = Array.from({ length: 16 }, () => Array<boolean>(16).fill(false));
    store.refreshDetectedDefects();
    store.setActiveTool('heal');

    const wrapper = mount(StudioToolOptionsBar, {
      global: {
        plugins: [pinia],
        directives: { 'gsap-hover': () => {} }
      }
    });

    expect(store.detectedDefectCount).toBeGreaterThan(0);

    await wrapper.get('#select-studio-mountain-policy').setValue('fill');
    expect(store.mountainPolicy).toBe('fill');

    await wrapper.get('#select-defect-filter-domain').setValue('water');
    expect(store.defectFilterDomain).toBe('water');
    expect(store.filteredDefectRecords.every((d) => d.domain === 'water')).toBe(true);

    await wrapper.get('#btn-opt-next-defect').trigger('click');
    expect(store.activeDefectIndex).toBe(0);
    expect(store.cameraFocusRequest?.gridX).toBe(store.filteredDefectRecords[0]?.x);

    await wrapper.get('#btn-studio-defect-prev').trigger('click');
    expect(store.activeDefectIndex).toBe(store.filteredDefectRecords.length - 1);
  });
});
