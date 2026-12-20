// @vitest-environment jsdom
/**
 * test_aventura/tests/studio/reproduce_croquis_and_autoheal.spec.ts
 *
 * RED -> GREEN UI regression tests for:
 *   1. Croquis Kanto POI pins (`AdventureWorldCanvas.vue`) opting out of `globalHover` transform
 *      clobbering (`data-gsap-custom-hover="true"`) so hovering never shifts pins away from clicks.
 *   2. Continent Studio `Auto-Sanar` button (`#btn-regional-heal-all`) remaining visible in
 *      `StudioTopBar.vue` even when `detectedDefectCount === 0` and available in `StudioToolOptionsBar.vue`
 *      when the Heal tool is active.
 */

import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import AdventureWorldCanvas from '../../components/adventure/AdventureWorldCanvas.vue';
import StudioToolOptionsBar from '../../components/studio/StudioToolOptionsBar.vue';
import StudioTopBar from '../../components/studio/StudioTopBar.vue';
import { DEFAULT_PLAYER_SKIN_ID } from '../../data/adventure/playerSkins.ts';
import { buildWorldNavigationGrid } from '../../logic/adventure/worldNavigationGrid.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { AdventureWorldGraph } from '../../types/adventure/continentAdventureTypes.ts';

describe('Croquis POI pin hover stability & Continent Studio Auto-Sanar visibility', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('marks AdventureWorldCanvas POI pins with data-gsap-custom-hover so globalHover does not shift them on mouseover', async () => {
    const graph: AdventureWorldGraph = {
      mapKey: 'kanto_test',
      widthTiles: 40,
      heightTiles: 40,
      widthPx: 1280,
      heightPx: 1280,
      nodes: [
        {
          id: 'pallet',
          name: 'Pueblo Paleta',
          type: 'town',
          role: 'settlement',
          isPrimary: true,
          gridX: 10,
          gridY: 10,
          pixelX: 320,
          pixelY: 320,
          elevation: 0,
          tier: 0,
          progressionIndex: 0,
          isFlyable: true,
          hasPokecenter: false,
          hasGym: false,
          hasShop: false,
          hasPort: false,
          isOnWater: false,
          hasTallGrass: false,
          tallGrassTiles: [],
          hasWaterHunt: false,
          waterHuntTiles: []
        },
        {
          id: 'viridian',
          name: 'Ciudad Verde',
          type: 'city',
          role: 'settlement',
          isPrimary: true,
          gridX: 10,
          gridY: 4,
          pixelX: 320,
          pixelY: 128,
          elevation: 0,
          tier: 1,
          progressionIndex: 1,
          isFlyable: true,
          hasPokecenter: true,
          hasGym: true,
          hasShop: true,
          hasPort: false,
          isOnWater: false,
          hasTallGrass: false,
          tallGrassTiles: [],
          hasWaterHunt: false,
          waterHuntTiles: []
        }
      ],
      nodesById: new Map(),
      edges: [],
      edgesById: new Map(),
      adjacency: new Map(),
      navGrid: buildWorldNavigationGrid({
        continent: {
          width: 40,
          height: 40,
          terrainMatrix: Array.from({ length: 40 }, () => Array<'grass'>(40).fill('grass')),
          heightmap: Array.from({ length: 40 }, () => Array<number>(40).fill(0))
        },
        pois: []
      }),
      tallGrassTileIds: new Set(),
      unbridgedWaterTileIds: new Set(),
      gateInteriorTileIds: new Set(),
      startNodeId: 'pallet'
    };

    const wrapper = mount(AdventureWorldCanvas, {
      props: {
        graph,
        currentNodeId: 'viridian',
        discoveredSet: new Set(['pallet', 'viridian']),
        currentSwarmNodeId: null,
        isMoving: false,
        isHunting: false,
        isParked: false,
        isPlanning: false,
        isFlying: false,
        isSurfing: false,
        hasBike: false,
        playerDirection: 'down',
        activeSkin: DEFAULT_PLAYER_SKIN_ID,
        walkFrame: 0,
        playerPixelX: 320,
        playerPixelY: 128,
        playerOpacity: 1,
        activeCompanion: 'none',
        companionSpriteUrl: '',
        plannedRoutes: [],
        selectedPlanIndex: 0,
        buildingHotspots: [],
        dayNightOverlayColor: 'transparent',
        isFogActive: false
      },
      global: {
        directives: {
          'gsap-hover': {}
        }
      }
    });

    const palletPin = wrapper.find('#node-pallet');
    expect(palletPin.exists()).toBe(true);
    expect(palletPin.attributes('data-gsap-custom-hover')).toBe('true');

    await palletPin.trigger('click');
    expect(wrapper.emitted('select-poi')).toEqual([['pallet']]);

    const playerFocusBtn = wrapper.find('#btn-focus-red-sprite');
    expect(playerFocusBtn.exists()).toBe(true);
    await playerFocusBtn.trigger('click');
    expect(wrapper.emitted('focus-player')).toHaveLength(1);
  });

  it('always renders #btn-regional-heal-all ("Auto-Sanar") in StudioTopBar even with 0 defects and in StudioToolOptionsBar for Heal tool', () => {
    const store = useRegionalContinentStudioStore();
    expect(store.detectedDefectCount).toBe(0);

    const topBar = mount(StudioTopBar, {
      props: { zoom: 1 }
    });
    const healBtn = topBar.find('#btn-regional-heal-all');
    expect(healBtn.exists()).toBe(true);
    expect(healBtn.text()).toContain('Auto-Sanar');

    store.setActiveTool('heal');
    const optionsBar = mount(StudioToolOptionsBar);
    const optHealAllBtn = optionsBar.find('#btn-opt-heal-all-map');
    expect(optHealAllBtn.exists()).toBe(true);
    expect(optHealAllBtn.text()).toContain('Auto-Sanar');
  });
});
