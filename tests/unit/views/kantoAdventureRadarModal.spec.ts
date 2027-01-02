// @vitest-environment jsdom
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia, type Pinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { defineComponent, ref } from 'vue';

import { DEFAULT_PLAYER_SKIN_ID } from '@/data/world/playerSkins';
import { createWorldNavigationGridFromFlags } from '@/logic/adventure/worldNavigationGrid';
import { useUIStore } from '@/stores/ui';
import type { AdventurePlayerAdapter } from '@/types/world/adventurePlayerAdapter';
import type {
  AdventureInventoryState,
  AdventureWorldNode
} from '@/types/world/continentAdventureTypes';
import type { POINode } from '@/types/world/poiTypes';
import {
  EMPTY_ADVENTURE_CANVAS_WORLD_SOURCE,
  type KantoViewWorldRuntime
} from '@/types/world/worldRuntimeTypes';
import KantoAdventureView from '@/views/adventure/KantoAdventureView.vue';

const AdventureWorldCanvasStub = defineComponent({
  name: 'AdventureWorldCanvas',
  methods: {
    centerCameraOn: () => undefined
  },
  template: '<div class="adventure-world-canvas-stub" />'
});

const BaseModalStub = defineComponent({
  name: 'BaseModal',
  props: {
    id: { type: String, default: '' },
    show: { type: Boolean, default: false }
  },
  emits: ['close'],
  template: `
    <div v-if="show" :id="id" class="base-modal-stub">
      <slot />
      <slot name="footer" />
    </div>
  `
});

function createMinimalWorldRuntimeFixture(): KantoViewWorldRuntime {
  const palletPoi: POINode = {
    id: 'pallet',
    name: 'Pueblo Paleta',
    type: 'city',
    footprint: { width: 4, height: 4 },
    terrainPreference: 'flat_grass',
    gridX: 2,
    gridY: 2,
    elevation: 1
  };
  const palletNode: AdventureWorldNode = {
    id: 'pallet',
    name: 'Pueblo Paleta',
    type: 'city',
    role: 'settlement',
    gridX: 2,
    gridY: 2,
    pixelX: 100,
    pixelY: 100,
    elevation: 1,
    tier: 1,
    progressionIndex: 0,
    isPrimary: true,
    isFlyable: true,
    hasPokecenter: true,
    hasGym: false,
    hasShop: false,
    hasPort: false,
    isOnWater: false,
    hasTallGrass: false,
    tallGrassTiles: [],
    hasWaterHunt: false,
    waterHuntTiles: []
  };
  return {
    worldSource: {
      ...EMPTY_ADVENTURE_CANVAS_WORLD_SOURCE,
      pois: [palletPoi]
    },
    graph: {
      mapKey: 'kanto',
      widthTiles: 8,
      heightTiles: 8,
      widthPx: 128,
      heightPx: 128,
      nodes: [palletNode],
      edges: [],
      nodesById: new Map([['pallet', palletNode]]),
      edgesById: new Map(),
      adjacency: new Map([['pallet', []]]),
      navGrid: createWorldNavigationGridFromFlags({
        width: 8,
        height: 8,
        flags: new Uint16Array(64)
      }),
      tallGrassTileIds: new Set(),
      unbridgedWaterTileIds: new Set(),
      gateInteriorTileIds: new Set(),
      startNodeId: 'pallet'
    },
    zoneGrid: null,
    mapTitle: 'Kanto',
    canonicalPresetId: 'kanto'
  };
}

function createMinimalAdapterFixture(): AdventurePlayerAdapter {
  const emptyInventory: AdventureInventoryState = {
    Corte: false,
    Surf: false,
    Fuerza: false,
    Torbellino: false,
    Cascada: false,
    Flauta: false,
    Medallas: false,
    Vuelo: false,
    Bicicleta: false
  };
  return {
    inventory: ref(emptyInventory),
    activeCompanion: ref('none'),
    activeSkin: ref(DEFAULT_PLAYER_SKIN_ID),
    hasHealthyTeam: ref(true),
    badgeCount: ref(0),
    keyItems: ref(new Set()),
    storyFlags: ref(new Set()),
    setInventoryFlag: () => undefined,
    setAllInventoryFlags: () => undefined,
    setCompanion: () => undefined,
    setSkin: () => undefined,
    setBadgeCount: () => undefined,
    toggleKeyItem: () => undefined,
    toggleStoryFlag: () => undefined,
    loadMapProgress: () => ({ currentNodeId: 'pallet', discoveredNodeIds: ['pallet'] }),
    saveMapProgress: () => undefined,
    onExploreZone: () => undefined,
    onWildHuntEncounter: () => undefined,
    onBuildingInteract: () => undefined
  };
}

describe('KantoAdventureView — RADAR RÁPIDO modal (uiStore.isTouchDevice)', () => {
  let pinia: Pinia;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
  });

  it('renders #adv-radar-modal without crashing and toggles is-kb-selected with uiStore.isTouchDevice', async () => {
    const uiStore = useUIStore();
    uiStore.isTouchDevice = false;

    const wrapper = mount(KantoAdventureView, {
      props: {
        worldRuntime: createMinimalWorldRuntimeFixture(),
        adapter: createMinimalAdapterFixture()
      },
      global: {
        plugins: [pinia],
        directives: {
          'gsap-hover': () => undefined
        },
        stubs: {
          AdventureWorldCanvas: AdventureWorldCanvasStub,
          AdventureOrbitNav: true,
          PVIcon: true,
          BaseModal: BaseModalStub
        }
      }
    });

    await wrapper.find('#btn-radar').trigger('click');
    await wrapper.vm.$nextTick();

    const cityBtn = wrapper.find('#btn-radar-city-pallet');
    expect(cityBtn.exists()).toBe(true);
    expect(cityBtn.classes()).toContain('is-kb-selected');

    uiStore.isTouchDevice = true;
    await wrapper.vm.$nextTick();
    expect(cityBtn.classes()).not.toContain('is-kb-selected');
    wrapper.unmount();
  });
});
