/**
 * test_aventura/tests/adventure/adventurePlayerAdapter.spec.ts
 *
 * Unit & integration tests for `AdventurePlayerAdapter` and `createSandboxAdventurePlayerAdapter`.
 *
 * @vitest-environment jsdom
 */

import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { ref } from 'vue';

import { safeStorage } from '@/logic/utils/storage';

import { DEFAULT_PLAYER_SKIN_ID, type PlayerSkinId } from '../../data/adventure/playerSkins.ts';
import {
  createSandboxAdventurePlayerAdapter,
  DEFAULT_SANDBOX_INVENTORY,
  type AdventurePlayerAdapter
} from '../../types/adventure/adventurePlayerAdapter.ts';
import type {
  AdventureCompanionId,
  AdventureInventoryState,
  AdventureWorldNode,
  BuildingInteractionEvent,
  WildHuntEncounterEvent
} from '../../types/adventure/continentAdventureTypes.ts';
import type {
  RouteGateKeyItemId,
  RouteGateStoryFlagId
} from '../../types/adventure/routeGateTypes.ts';
import KantoAdventureView from '../../views/KantoAdventureView.vue';

function makeSampleNode(): AdventureWorldNode {
  return {
    id: 'pallet',
    name: 'Pueblo Paleta',
    type: 'town',
    role: 'settlement',
    gridX: 10,
    gridY: 20,
    pixelX: 320,
    pixelY: 640,
    elevation: 0,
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
}

describe('AdventurePlayerAdapter — Sandbox & Host-Injected Contracts', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    safeStorage.clear();
  });

  it('initializes sandbox adapter with default inventory, persists flags/companion, and tracks badges', () => {
    const adapter = createSandboxAdventurePlayerAdapter();

    expect(adapter.inventory.value).toEqual(DEFAULT_SANDBOX_INVENTORY);
    expect(adapter.activeCompanion.value).toBe('none');
    expect(adapter.activeSkin.value).toBe(DEFAULT_PLAYER_SKIN_ID);
    expect(adapter.hasHealthyTeam.value).toBe(true);
    expect(adapter.badgeCount.value).toBe(0);

    adapter.setInventoryFlag('Surf', true);
    adapter.setInventoryFlag('Medallas', true);
    adapter.setCompanion('pikachu');
    adapter.setSkin('rocket_h');

    expect(adapter.inventory.value.Surf).toBe(true);
    expect(adapter.badgeCount.value).toBe(8);
    expect(adapter.activeCompanion.value).toBe('pikachu');
    expect(adapter.activeSkin.value).toBe('rocket_h');

    // Fresh sandbox adapter restores persisted state from safeStorage
    const restored = createSandboxAdventurePlayerAdapter();
    expect(restored.inventory.value.Surf).toBe(true);
    expect(restored.inventory.value.Medallas).toBe(true);
    expect(restored.activeCompanion.value).toBe('pikachu');
    expect(restored.activeSkin.value).toBe('rocket_h');
  });

  it('delegates sandbox onExploreZone and onBuildingInteract feedback callbacks', () => {
    const messages: string[] = [];
    const adapter = createSandboxAdventurePlayerAdapter({
      onFeedback: (msg) => messages.push(msg)
    });

    adapter.onExploreZone(makeSampleNode());
    expect(messages[0]).toContain('Pueblo Paleta');

    const healEvent: BuildingInteractionEvent = {
      poiId: 'pallet',
      poiName: 'Pueblo Paleta',
      buildingId: 'pc-1',
      buildingType: 'pokecenter',
      actionKind: 'heal',
      label: 'Centro Pokémon'
    };
    adapter.onBuildingInteract(healEvent);
    expect(messages[1]).toContain('Centro Pokémon');
    expect(messages[1]).toContain('curado');
  });

  it('allows KantoAdventureView to bind to a custom host-injected AdventurePlayerAdapter', async () => {
    const hostInventory = ref<AdventureInventoryState>({
      ...DEFAULT_SANDBOX_INVENTORY,
      Surf: true
    });
    const hostCompanion = ref<AdventureCompanionId>('squirtle');
    const hostSkin = ref<PlayerSkinId>('criador_m');
    const setInventoryFlag = vi.fn((hm, enabled) => {
      hostInventory.value = { ...hostInventory.value, [hm]: enabled };
    });
    const setAllInventoryFlags = vi.fn((next) => {
      hostInventory.value = { ...next };
    });
    const setCompanion = vi.fn((comp) => {
      hostCompanion.value = comp;
    });
    const setSkin = vi.fn((skin: PlayerSkinId) => {
      hostSkin.value = skin;
    });
    const onExploreZone = vi.fn();
    const onWildHuntEncounter = vi.fn((_ev: WildHuntEncounterEvent) => {});
    const onBuildingInteract = vi.fn();

    const customAdapter: AdventurePlayerAdapter = {
      inventory: hostInventory,
      activeCompanion: hostCompanion,
      activeSkin: hostSkin,
      hasHealthyTeam: ref(true),
      badgeCount: ref(4),
      keyItems: ref<ReadonlySet<RouteGateKeyItemId>>(new Set()),
      storyFlags: ref<ReadonlySet<RouteGateStoryFlagId>>(new Set()),
      setInventoryFlag,
      setAllInventoryFlags,
      setCompanion,
      setSkin,
      setBadgeCount: vi.fn(),
      toggleKeyItem: vi.fn(),
      toggleStoryFlag: vi.fn(),
      loadMapProgress: (graph) => ({
        currentNodeId: graph.startNodeId,
        discoveredNodeIds: graph.startNodeId ? [graph.startNodeId] : []
      }),
      saveMapProgress: vi.fn(),
      onExploreZone,
      onWildHuntEncounter,
      onBuildingInteract
    };

    const wrapper = mount(KantoAdventureView, {
      props: { adapter: customAdapter },
      global: {
        directives: {
          'gsap-hover': {}
        },
        stubs: {
          AdventureWorldCanvas: {
            template: '<div />',
            methods: {
              centerCameraOn: vi.fn(),
              prewarmRoute: vi.fn(),
              frameRoutePoints: vi.fn(),
              followWorldPoint: vi.fn()
            }
          },
          AdventureMapSelector: true,
          AdventureLocationHud: true,
          AdventureInventoryModal: {
            template:
              '<button id="stub-toggle-corte" @click="$emit(\'updateInventory\', \'Corte\', true)">toggle</button>'
          },
          AdventureDebugModal: true,
          BaseModal: true
        }
      }
    });

    await wrapper.find('#stub-toggle-corte').trigger('click');

    expect(setInventoryFlag).toHaveBeenCalledWith('Corte', true);
    expect(hostInventory.value.Corte).toBe(true);
    // Custom adapter never writes to sandbox localStorage
    expect(safeStorage.getItem('poke_vicio_adventure_inventory')).toBeNull();

    wrapper.unmount();
  });
});
