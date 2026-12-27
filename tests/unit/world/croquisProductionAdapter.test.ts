import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { useCroquisProductionAdapter } from '@/composables/adventure/useCroquisProductionAdapter';
import { useGameStore } from '@/stores/game';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';

import type {
  AdventureWorldGraph,
  AdventureWorldNode
} from '../../../test_aventura/types/adventure/continentAdventureTypes.ts';

function makePokemon(overrides: Partial<Pokemon> = {}): Pokemon {
  return {
    id: 'pikachu',
    name: 'Pikachu',
    level: 10,
    hp: 30,
    maxHp: 30,
    status: '',
    moves: [{ name: 'Impactrueno', pp: 30, maxPP: 30, type: 'electric', power: 40 }],
    ...overrides
  } as unknown as Pokemon;
}

function makeFakeGraph(): AdventureWorldGraph {
  const palletNode = {
    id: 'pallet',
    name: 'Pueblo Paleta',
    isPrimary: true
  } as AdventureWorldNode;
  const viridianNode = {
    id: 'viridian',
    name: 'Ciudad Verde',
    isPrimary: true
  } as AdventureWorldNode;
  const route1Node = {
    id: 'route1',
    name: 'Ruta 1',
    isPrimary: false
  } as AdventureWorldNode;
  const nodes = [palletNode, viridianNode, route1Node];
  const nodesById = new Map(nodes.map((n) => [n.id, n]));
  return {
    mapKey: 'kanto_official',
    startNodeId: 'pallet',
    nodes,
    nodesById
  } as unknown as AdventureWorldGraph;
}

describe('useCroquisProductionAdapter - building modals & whiteout safety', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('opens PokemonCenter modal when team needs healing and notifies when healthy', () => {
    const gameStore = useGameStore();
    const modalStore = useModalStore();
    const uiStore = useUIStore();
    const openSpy = vi.spyOn(modalStore, 'open').mockImplementation(() => null);
    const notifySpy = vi.spyOn(uiStore, 'notify').mockImplementation(() => {});

    gameStore.state.team = [makePokemon({ hp: 30, maxHp: 30 })];
    const adapter = useCroquisProductionAdapter();

    adapter.onBuildingInteract({
      poiId: 'viridian',
      poiName: 'Ciudad Verde',
      buildingId: 'viridian_pokecenter',
      buildingType: 'pokecenter',
      label: 'Centro Pokémon',
      actionKind: 'heal'
    });
    expect(openSpy).not.toHaveBeenCalled();
    expect(notifySpy).toHaveBeenCalledWith('Tu equipo ya está en perfectas condiciones.', '💖');

    gameStore.state.team = [makePokemon({ hp: 10, maxHp: 30 })];
    adapter.onBuildingInteract({
      poiId: 'viridian',
      poiName: 'Ciudad Verde',
      buildingId: 'viridian_pokecenter',
      buildingType: 'pokecenter',
      label: 'Centro Pokémon',
      actionKind: 'heal'
    });
    expect(openSpy).toHaveBeenCalledWith('PokemonCenter');
  });

  it('wires Shop, Daycare, IndigoPlateau, and Fishing modals', async () => {
    const gameStore = useGameStore();
    const modalStore = useModalStore();
    const openSpy = vi.spyOn(modalStore, 'open').mockImplementation(() => null);
    gameStore.state.team = [makePokemon({ hp: 30, maxHp: 30 })];
    gameStore.state.kantoProgress = {
      hms: [],
      keyItems: ['fishing_rod'],
      storyFlags: [],
      completedQuests: [],
      activeQuests: []
    };

    const adapter = useCroquisProductionAdapter();

    adapter.onBuildingInteract({
      poiId: 'viridian',
      poiName: 'Ciudad Verde',
      buildingId: 'viridian_mart',
      buildingType: 'pokemart',
      label: 'Tienda Pokémon',
      actionKind: 'shop'
    });
    expect(openSpy).toHaveBeenCalledWith('Shop');

    adapter.onBuildingInteract({
      poiId: 'route5',
      poiName: 'Ruta 5',
      buildingId: 'r5_daycare',
      buildingType: 'daycare',
      label: 'Guardería',
      actionKind: 'daycare'
    });
    expect(openSpy).toHaveBeenCalledWith('Daycare');

    adapter.onBuildingInteract({
      poiId: 'indigo_plateau',
      poiName: 'Meseta Añil',
      buildingId: 'indigo_league',
      buildingType: 'pokemon_league',
      label: 'Liga Pokémon',
      actionKind: 'league_challenge'
    });
    expect(openSpy).toHaveBeenCalledWith('IndigoPlateau');

    adapter.onWildHuntEncounter({
      routeNodeId: 'route12',
      routeName: 'Ruta 12',
      surface: 'fishing',
      tileX: 1,
      tileY: 1,
      stepsTaken: 1
    });
    await vi.waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith('Fishing', expect.anything());
    });
  });

  it('blocks explore and wild hunt when entire team is fainted', () => {
    const gameStore = useGameStore();
    const uiStore = useUIStore();
    const notifySpy = vi.spyOn(uiStore, 'notify').mockImplementation(() => {});
    gameStore.state.team = [makePokemon({ hp: 0, maxHp: 30 })];

    const adapter = useCroquisProductionAdapter();
    expect(adapter.hasHealthyTeam.value).toBe(false);

    adapter.onExploreZone({ id: 'route1', name: 'Ruta 1' } as AdventureWorldNode);
    expect(notifySpy).toHaveBeenCalledWith(expect.stringContaining('equipo debilitado'), '🏥');

    notifySpy.mockClear();
    adapter.onWildHuntEncounter({
      routeNodeId: 'route1',
      routeName: 'Ruta 1',
      surface: 'tall_grass',
      tileX: 1,
      tileY: 1,
      stepsTaken: 4
    });
    expect(notifySpy).toHaveBeenCalledWith(
      'Has sido derrotado en combate, tus Pokémon fueron atendidos.',
      '🏥'
    );
    expect(gameStore.state.team[0]!.hp).toBe(gameStore.state.team[0]!.maxHp);
  });

  it('recovers fainted team on loadMapProgress and notifies with defeat message', () => {
    const gameStore = useGameStore();
    const uiStore = useUIStore();
    const notifySpy = vi.spyOn(uiStore, 'notify').mockImplementation(() => {});
    const fainted = makePokemon({
      hp: 0,
      maxHp: 30,
      status: 'psn',
      moves: [{ name: 'Impactrueno', pp: 0, maxPP: 30, type: 'electric', power: 40 }]
    });
    gameStore.state.team = [fainted];
    if (gameStore.state.map) {
      gameStore.state.map.adventureNodeId = 'route1';
    }

    const adapter = useCroquisProductionAdapter();
    const snapshot = adapter.loadMapProgress(makeFakeGraph());

    expect(snapshot.currentNodeId).toBe('pallet');
    expect(fainted.hp).toBe(30);
    expect(fainted.status).toBe('');
    expect(fainted.moves[0]?.pp).toBe(30);
    expect(notifySpy).toHaveBeenCalledWith(
      'Has sido derrotado en combate, tus Pokémon fueron atendidos.',
      '🏥'
    );
  });

  it('derives bicycle and fishing rod ownership reactively from inventory and kantoProgress.keyItems', () => {
    const gameStore = useGameStore();
    gameStore.state.inventory = { bicycle: 0 };
    gameStore.state.kantoProgress = {
      hms: [],
      keyItems: [],
      storyFlags: [],
      completedQuests: [],
      activeQuests: []
    };
    const adapter = useCroquisProductionAdapter();

    expect(adapter.inventory.value.Bicicleta).toBe(false);
    expect(adapter.keyItems.value.has('cana_pescar')).toBe(false);

    gameStore.state.inventory = { bicycle: 1 };
    gameStore.state.kantoProgress = {
      hms: [],
      keyItems: ['good_rod'],
      storyFlags: [],
      completedQuests: [],
      activeQuests: []
    };
    expect(adapter.inventory.value.Bicicleta).toBe(true);
    expect(adapter.keyItems.value.has('cana_pescar')).toBe(true);
  });

  it('completes quests via onBuildingInteract (Vermilion -> Cerulean Bike Shop consuming voucher)', () => {
    const gameStore = useGameStore();
    const uiStore = useUIStore();
    vi.spyOn(uiStore, 'notify').mockImplementation(() => {});
    gameStore.state.inventory = {};
    gameStore.state.money = 0;
    const adapter = useCroquisProductionAdapter();

    // 1. Old Rod from Vermilion Fishing House (permanent key item, no inventory item)
    adapter.onBuildingInteract({
      poiId: 'vermilion',
      poiName: 'Ciudad Carmín',
      buildingId: 'vermilion_fishing_house',
      buildingType: 'fishing_house',
      label: 'Casa del Pescador',
      actionKind: 'landmark_info'
    });
    expect(gameStore.state.kantoProgress?.keyItems).toContain('fishing_rod');
    expect(gameStore.state.inventory.fishingrod).toBeUndefined();
    expect(gameStore.state.equippedFishingRod).toBe('old');

    // 2. Bike Voucher from Vermilion Fan Club
    adapter.onBuildingInteract({
      poiId: 'vermilion',
      poiName: 'Ciudad Carmín',
      buildingId: 'vermilion_fan_club',
      buildingType: 'fan_club',
      label: 'Club de Fans',
      actionKind: 'landmark_info'
    });
    expect(gameStore.state.kantoProgress?.keyItems).toContain('bike_voucher');

    // 3. Exchange Bike Voucher for Bicycle in Cerulean Bike Shop (consumes voucher)
    adapter.onBuildingInteract({
      poiId: 'cerulean',
      poiName: 'Ciudad Celeste',
      buildingId: 'cerulean_bike_shop',
      buildingType: 'bike_shop',
      label: 'Tienda de Bicis',
      actionKind: 'bike_shop'
    });
    expect(gameStore.state.kantoProgress?.keyItems).not.toContain('bike_voucher');
    expect(gameStore.state.kantoProgress?.hms).toContain('bicycle');
    expect(gameStore.state.inventory.bicycle).toBe(1);
    expect(adapter.inventory.value.Bicicleta).toBe(true);
  });

  it('grants Bill ticket, Route 16 Fly HM (even without Pokéflute), Safari HMs x3, and Saffron guard drink', () => {
    const gameStore = useGameStore();
    const uiStore = useUIStore();
    vi.spyOn(uiStore, 'notify').mockImplementation(() => {});
    gameStore.state.inventory = { freshwater: 1 };
    gameStore.state.kantoProgress = {
      hms: ['cut'],
      keyItems: [],
      storyFlags: [],
      completedQuests: [],
      activeQuests: []
    };
    const adapter = useCroquisProductionAdapter();

    // Bill's cottage must grant ss_anne_ticket instead of Oak lab message
    adapter.onBuildingInteract({
      poiId: 'bills_house',
      poiName: 'Casa de Bill',
      buildingId: 'bills_cottage',
      buildingType: 'lab',
      label: 'Laboratorio',
      actionKind: 'lab_visit'
    });
    expect(gameStore.state.kantoProgress.keyItems).toContain('ss_anne_ticket');

    // Route 16 Fly House grants fly HM + hm02 item even without Pokéflute
    adapter.onBuildingInteract({
      poiId: 'gate_r16_fly_north',
      poiName: 'Caseta Ruta 16',
      buildingId: 'r16_fly_house',
      buildingType: 'fan_club',
      label: 'Club de Fans',
      actionKind: 'landmark_info'
    });
    expect(gameStore.state.kantoProgress.hms).toContain('fly');
    expect(gameStore.state.inventory.hm02).toBe(1);
    expect(adapter.inventory.value.Vuelo).toBe(false);

    // Vuelo unlocks only once a team Pokémon knows 'fly'
    gameStore.state.team = [
      makePokemon({ moves: [{ id: 'fly', name: 'Vuelo', pp: 15, maxPP: 15 }] })
    ];
    expect(adapter.inventory.value.Vuelo).toBe(true);

    // Safari Zone x3: Pass -> Surf -> Strength
    const clickSafari = () =>
      adapter.onBuildingInteract({
        poiId: 'fuchsia',
        poiName: 'Ciudad Fucsia',
        buildingId: 'fuchsia_safari_gate',
        buildingType: 'safari_zone_gate',
        label: 'Zona Safari',
        actionKind: 'safari_gate'
      });
    clickSafari();
    expect(gameStore.state.kantoProgress.keyItems).toContain('safari_pass');
    clickSafari();
    expect(gameStore.state.kantoProgress.hms).toContain('surf');
    expect(gameStore.state.inventory.hm03).toBe(1);
    clickSafari();
    expect(gameStore.state.kantoProgress.hms).toContain('strength');
    expect(gameStore.state.inventory.hm04).toBe(1);

    // Saffron guard obstacle rejects when far, consumes drink when near
    const farRes = adapter.onGateObstacleClick?.(
      { baseEdgeId: 'kanto_r5_gate_link', reason: 'guardia' },
      { currentNodeId: 'pallet', isMoving: false }
    );
    expect(typeof farRes).toBe('string');
    expect(gameStore.state.kantoProgress.storyFlags).not.toContain('saffron_guard_drink');

    const nearRes = adapter.onGateObstacleClick?.(
      { baseEdgeId: 'kanto_r5_gate_link', reason: 'guardia' },
      { currentNodeId: 'route_kanto_r5', isMoving: false }
    );
    expect(nearRes).toBe(true);
    expect(gameStore.state.kantoProgress.storyFlags).toContain('saffron_guard_drink');
    expect(gameStore.state.inventory.freshwater).toBe(0);
    expect(adapter.storyFlags.value.has('guardia_azafran_agua')).toBe(true);
  });

  it('maps pokeflute and league_unlocked flags properly', () => {
    const gameStore = useGameStore();
    gameStore.state.kantoProgress = {
      hms: [],
      keyItems: ['pokeflute'],
      storyFlags: ['league_unlocked'],
      completedQuests: [],
      activeQuests: []
    };
    const adapter = useCroquisProductionAdapter();

    expect(adapter.inventory.value.Flauta).toBe(true);
    expect(adapter.keyItems.value.has('pokeflauta')).toBe(true);
    expect(adapter.storyFlags.value.has('liga_desbloqueada')).toBe(true);
  });
});
