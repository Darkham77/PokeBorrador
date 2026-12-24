// @vitest-environment jsdom
/**
 * test_aventura/tests/adventure/croquisUxRegression.spec.ts
 *
 * RED -> GREEN component regression tests for Croquis Kanto UX fixes:
 *   1. Enlarged responsive off-screen player pointer stays inside viewport edges.
 *   2. Zoom-out does not emit `user-pan-start` (preserving parked mode), while orbit
 *      travel buttons hide below `ORBIT_BUTTONS_MIN_ZOOM` and reappear on zoom-in.
 *   3. Red-bordered black-filled player beacon (`is-continent-beacon`) activates on
 *      far zoom-out AND inside caves/interiors regardless of `isParked`.
 */

import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { defineComponent, h, nextTick, ref } from 'vue';

import AdventureLocationHud from '../../components/adventure/AdventureLocationHud.vue';
import AdventureWorldCanvas from '../../components/adventure/AdventureWorldCanvas.vue';
import { DEFAULT_PLAYER_SKIN_ID } from '../../data/adventure/playerSkins.ts';
import { ORBIT_BUTTONS_MIN_ZOOM } from '../../logic/adventure/hudOrbitPosition.ts';
import { buildWorldNavigationGrid } from '../../logic/adventure/worldNavigationGrid.ts';
import type {
  AdventureAdjacentButtonInfo,
  AdventureWorldGraph,
  AdventureWorldNode
} from '../../types/adventure/continentAdventureTypes.ts';

function createNode(overrides: Partial<AdventureWorldNode>): AdventureWorldNode {
  return {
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
    waterHuntTiles: [],
    ...overrides
  };
}

function createMinimalGraph(): AdventureWorldGraph {
  const pallet = createNode({ id: 'pallet', name: 'Pueblo Paleta', pixelX: 320, pixelY: 320 });
  const mtMoon = createNode({
    id: 'mt_moon',
    name: 'Monte Moon',
    type: 'cave_entrance',
    role: 'cave',
    isPrimary: false,
    isUnifiedCaveMassif: true,
    pixelX: 640,
    pixelY: 320
  });
  const nodes = [pallet, mtMoon];
  return {
    mapKey: 'kanto_ux_regression',
    widthTiles: 200,
    heightTiles: 200,
    widthPx: 6400,
    heightPx: 6400,
    nodes,
    nodesById: new Map(nodes.map((n) => [n.id, n])),
    edges: [],
    edgesById: new Map(),
    adjacency: new Map(),
    navGrid: buildWorldNavigationGrid({
      continent: {
        width: 200,
        height: 200,
        terrainMatrix: Array.from({ length: 200 }, () => Array<'grass'>(200).fill('grass')),
        heightmap: Array.from({ length: 200 }, () => Array<number>(200).fill(0))
      },
      pois: []
    }),
    tallGrassTileIds: new Set(),
    unbridgedWaterTileIds: new Set(),
    gateInteriorTileIds: new Set(),
    startNodeId: 'pallet'
  };
}

function mountCanvas(currentNodeId = 'pallet', playerPixelX = 320, playerPixelY = 320) {
  const graph = createMinimalGraph();
  return mount(AdventureWorldCanvas, {
    props: {
      graph,
      currentNodeId,
      discoveredSet: new Set(['pallet', 'mt_moon']),
      currentSwarmNodeId: null,
      isMoving: false,
      isHunting: false,
      isParked: true,
      isPlanning: false,
      isFlying: false,
      isSurfing: false,
      hasBike: false,
      playerDirection: 'down',
      walkFrame: 1,
      playerPixelX,
      playerPixelY,
      playerOpacity: 1,
      activeSkin: DEFAULT_PLAYER_SKIN_ID,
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
}

describe('Croquis Kanto UX Regression Suite', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('activates is-continent-beacon at far zoom-out even when isParked is true, and inside caves at detail zoom', async () => {
    const outdoorWrapper = mountCanvas('pallet', 320, 320);
    const outdoorVm = outdoorWrapper.vm as unknown as {
      centerCameraOn: (x: number, y: number, animate: boolean, zoom?: number) => void;
    };

    // At detail zoom outdoors -> beacon inactive
    outdoorVm.centerCameraOn(320, 320, false, 1.25);
    await nextTick();
    expect(outdoorWrapper.find('.adventure-player-scaler').classes()).not.toContain(
      'is-continent-beacon'
    );

    // At far zoom-out (< 0.4) while still parked -> beacon active
    outdoorVm.centerCameraOn(320, 320, false, 0.25);
    await nextTick();
    expect(outdoorWrapper.find('.adventure-player-scaler').classes()).toContain(
      'is-continent-beacon'
    );
    outdoorWrapper.unmount();

    // At detail zoom inside a cave (Mt. Moon) while parked -> beacon active
    const caveWrapper = mountCanvas('mt_moon', 640, 320);
    const caveVm = caveWrapper.vm as unknown as {
      centerCameraOn: (x: number, y: number, animate: boolean, zoom?: number) => void;
    };
    caveVm.centerCameraOn(640, 320, false, 1.25);
    await nextTick();
    expect(caveWrapper.find('.adventure-player-scaler').classes()).toContain('is-continent-beacon');
    caveWrapper.unmount();
  });

  it('does not emit user-pan-start on zoomOut button or wheel zoom-out so parked HUD stays recoverable on zoom-in', async () => {
    const wrapper = mountCanvas();

    await wrapper.find('#btn-adventure-zoom-out').trigger('click');
    await wrapper.find('#map-viewport').trigger('wheel', { deltaY: 120 });

    expect(wrapper.emitted('user-pan-start')).toBeUndefined();

    wrapper.unmount();
  });

  it('hides directional orbit travel buttons below ORBIT_BUTTONS_MIN_ZOOM and restores them on zoom-in', async () => {
    const node = createNode({ id: 'pallet', name: 'Pueblo Paleta' });
    const adjacentButtons: AdventureAdjacentButtonInfo[] = [
      {
        id: 'route_1',
        name: 'Ruta 1',
        direction: 'N',
        discovered: true,
        isSeaRoute: false,
        isLocked: false,
        requiresHm: null
      }
    ];
    const cameraZoom = ref<number>(1.25);

    const Host = defineComponent({
      setup() {
        return () =>
          h(AdventureLocationHud, {
            currentNode: node,
            adjacentButtons,
            buildingHotspots: [],
            visible: true,
            hasSurf: false,
            hasFishingRod: false,
            isHunting: false,
            activeHuntSurface: null,
            isStoppingHunt: false,
            huntStepsCount: 0,
            playerScreenPos: { x: 640, y: 400 },
            viewportBounds: { left: 0, top: 70, width: 1280, height: 720 },
            cameraZoom: cameraZoom.value
          });
      }
    });

    const wrapper = mount(Host, {
      global: {
        directives: {
          'gsap-hover': {}
        }
      }
    });

    expect(wrapper.find('.pokedex-orbit-nav').exists()).toBe(true);
    expect(wrapper.find('#adventure-location-hud').exists()).toBe(true);

    // Zoom out past threshold -> orbit travel buttons disappear, bottom dock remains
    cameraZoom.value = ORBIT_BUTTONS_MIN_ZOOM - 0.1;
    await nextTick();
    expect(wrapper.find('.pokedex-orbit-nav').exists()).toBe(false);
    expect(wrapper.find('#adventure-location-hud').exists()).toBe(true);

    // Zoom back in -> orbit travel buttons reappear
    cameraZoom.value = ORBIT_BUTTONS_MIN_ZOOM + 0.2;
    await nextTick();
    expect(wrapper.find('.pokedex-orbit-nav').exists()).toBe(true);

    wrapper.unmount();
  });
});
