import { createPinia, setActivePinia } from 'pinia';
import { safeParse } from 'valibot';
import { describe, expect, it, vi } from 'vite-plus/test';

vi.mock('@/logic/battle/helpers/battleLifecycleInitializer', () => ({
  initBattleSequence: vi.fn(async () => {})
}));

import { BUFF_FIELDS, getItemById, getMaxBuffDuration, ITEM_IDS } from '@/data/inventory/items';
import { KANTO_GAUNTLETS } from '@/data/world/kantoGauntlets';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import { canEnterGauntlet } from '@/logic/adventure/gauntletEngine';
import { startBattleSequence } from '@/logic/battle/orchestrator';
import { BUFF_DURATION_60_MIN_SEC } from '@/logic/constants/items';
import { getEncounterPool } from '@/logic/encounters/routeSpawnMath';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { formatRadioBroadcast } from '@/logic/radio/radioBroadcastEngine';
import { saveDataSchema } from '@/logic/validation/schemas';
import {
  computeDeterministicRoamingBird,
  getCurrentRoamingBirdWindow,
  getRoamingBirdDisplayName,
  getRoamingBirdHint,
  ROAMING_BIRD_IDS,
  ROAMING_BIRD_ROUTES
} from '@/logic/war/roamingBirdEngine';
import { INITIAL_STATE } from '@/stores/gameInitialState';
import { requireISODateKey } from '@/types/system/game';
import { EMPTY_KANTO_PROGRESS, type KantoProgressState } from '@/types/world/adventure';

describe('Kanto Postgame, Ultra-Rare Tickets & Roaming Birds', () => {
  it('completely removes ticketcerulean and ceruleanTicketSecs from domain catalogs and state', () => {
    expect(ITEM_IDS).not.toContain('ticketcerulean');
    expect(BUFF_FIELDS).not.toContain('ceruleanTicketSecs');
    expect('ceruleanTicketSecs' in INITIAL_STATE).toBe(false);
  });

  it('blocks ticketshiny, ticketarticuno, and ticketmewtwo from all NPC shops', () => {
    for (const id of ['ticketshiny', 'ticketarticuno', 'ticketmewtwo'] as const) {
      const item = getItemById(id);
      expect(item.showInNormalShop).toBe(false);
      expect(item.showInBCShop).toBe(false);
      expect(item.showInWarShop).toBe(false);
    }
  });

  it('injects mewtwo in cerulean_cave only when mewtwoTicketSecs > 0', () => {
    const cave = pokemonDataProvider.getMaps().find((m) => m.id === 'cerulean_cave');
    expect(cave).toBeDefined();
    if (!cave) return;

    const withoutTicket = getEncounterPool(cave, 'day', 'clear', [], { mewtwoTicketSecs: 0 });
    expect(withoutTicket.pool).not.toContain('mewtwo');

    const withTicket = getEncounterPool(cave, 'day', 'clear', [], { mewtwoTicketSecs: 3600 });
    expect(withTicket.pool).toContain('mewtwo');
  });

  it('computes deterministic 6h GMT-3 windows and valid bird/route pairs', () => {
    const instant = Temporal.Instant.from('2026-12-30T15:00:00Z'); // 12:00 GMT-3 -> slot 2
    const win = getCurrentRoamingBirdWindow(instant);
    expect(win.slotIndex).toBe(2);
    expect(win.spawnDate).toBe('2026-12-30');

    const a = computeDeterministicRoamingBird(requireISODateKey('2026-12-30'), 2);
    const b = computeDeterministicRoamingBird(requireISODateKey('2026-12-30'), 2);
    expect(a).toEqual(b);
    expect(ROAMING_BIRD_IDS).toContain(a.speciesId);
    expect(ROAMING_BIRD_ROUTES[a.speciesId]).toContain(a.routeId);
  });

  it('emits cryptic radio hints without leaking routeId or exact route name', () => {
    for (const bird of ROAMING_BIRD_IDS) {
      for (const routeId of ROAMING_BIRD_ROUTES[bird]) {
        const hint = getRoamingBirdHint(routeId);
        expect(hint.toLowerCase()).not.toContain(routeId.toLowerCase());
        const msg = formatRadioBroadcast(
          {
            kind: 'roaming_bird',
            birdName: getRoamingBirdDisplayName(bird),
            hint
          },
          0
        );
        expect(msg.kind).toBe('roaming_bird');
        expect(msg.message.toLowerCase()).not.toContain(routeId.toLowerCase());
      }
    }
  });

  it('injects roaming bird in routeSpawnMath only when route matches AND articunoTicketSecs > 0', () => {
    const route10 = pokemonDataProvider.getMaps().find((m) => m.id === 'route10');
    expect(route10).toBeDefined();
    if (!route10) return;

    const noTicket = getEncounterPool(route10, 'day', 'clear', [], {
      articunoTicketSecs: 0,
      activeRoamingBird: { speciesId: 'zapdos', routeId: 'route10' }
    });
    expect(noTicket.pool).not.toContain('zapdos');

    const wrongRoute = getEncounterPool(route10, 'day', 'clear', [], {
      articunoTicketSecs: 3600,
      activeRoamingBird: { speciesId: 'zapdos', routeId: 'power_plant' }
    });
    expect(wrongRoute.pool).not.toContain('zapdos');

    const matching = getEncounterPool(route10, 'day', 'clear', [], {
      articunoTicketSecs: 3600,
      activeRoamingBird: { speciesId: 'zapdos', routeId: 'route10' }
    });
    expect(matching.pool).toContain('zapdos');
  });

  it('configures cerulean_cave_boss with 4 uncatchable floors and unlocks cerulean_cave', () => {
    const gauntlet = KANTO_GAUNTLETS.cerulean_cave_boss;
    expect(gauntlet.floors).toHaveLength(4);
    for (const floor of gauntlet.floors) {
      expect(floor.uncatchable).toBe(true);
      expect(floor.kind).toBe('wild_boss');
    }
    const finalFloor = gauntlet.floors[3]!;
    expect(finalFloor.team[0]?.speciesId).toBe('mewtwo');
    expect(finalFloor.team[0]?.level).toBe(75);
    expect(gauntlet.reward.storyFlags).toContain('cerulean_cave_unlocked');
  });

  it('requires Champion title to enter cerulean_cave_boss', () => {
    const denied = canEnterGauntlet('cerulean_cave_boss', EMPTY_KANTO_PROGRESS, new Set(), false);
    expect(denied.allowed).toBe(false);

    const allowed = canEnterGauntlet('cerulean_cave_boss', EMPTY_KANTO_PROGRESS, new Set(), true);
    expect(allowed.allowed).toBe(true);
  });

  it('defines postgame_cerulean_anomaly and postgame_johto_horizons quests with ss_aqua_ticket', () => {
    const anomaly = KANTO_QUESTS.postgame_cerulean_anomaly;
    expect(anomaly.category).toBe('postgame');
    expect(anomaly.requiredChampionTitle).toBe(true);
    expect(anomaly.reward.storyFlags).toContain('cerulean_cave_unlocked');

    const johto = KANTO_QUESTS.postgame_johto_horizons;
    expect(johto.category).toBe('postgame');
    expect(johto.prerequisites).toContain('postgame_cerulean_anomaly');
    expect(johto.reward.keyItems).toContain('ss_aqua_ticket');

    const progress: KantoProgressState = {
      ...EMPTY_KANTO_PROGRESS,
      keyItems: ['ss_aqua_ticket']
    };
    expect(progress.keyItems).toContain('ss_aqua_ticket');
  });

  it('enforces 60-minute max duration for ticketmewtwo/ticketarticuno and strips legacy ceruleanTicketSecs', () => {
    expect(getMaxBuffDuration('mewtwoTicketSecs')).toBe(BUFF_DURATION_60_MIN_SEC);
    expect(getMaxBuffDuration('articunoTicketSecs')).toBe(BUFF_DURATION_60_MIN_SEC);

    const parsed = safeParse(saveDataSchema, {
      ...INITIAL_STATE,
      ceruleanTicketSecs: 1800
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect('ceruleanTicketSecs' in parsed.output).toBe(false);
    }
  });

  it('consumes mewtwoTicketSecs and articunoTicketSecs immediately on pure wild startBattleSequence and saves', async () => {
    setActivePinia(createPinia());
    const playerMon = makePokemon('pikachu', 50);
    const mewtwoMon = makePokemon('mewtwo', 70);
    const zapdosMon = makePokemon('zapdos', 50);
    expect(playerMon).not.toBeNull();
    expect(mewtwoMon).not.toBeNull();
    expect(zapdosMon).not.toBeNull();
    if (!playerMon || !mewtwoMon || !zapdosMon) return;

    const saveSpy = vi.fn(async () => true);
    const baseCtx = {
      fsm: {
        currentState: { value: 'CONTEXT_SETUP' },
        transition: vi.fn(async () => {})
      },
      BATTLE_STATES: { CONTEXT_SETUP: 'CONTEXT_SETUP', INITIALIZING: 'INITIALIZING' },
      BATTLE_SUBSTATES: {
        RECEIVE_CONFIG: 'RECEIVE_CONFIG',
        APPLY_ITEM_MODIFIERS: 'APPLY_ITEM_MODIFIERS',
        WEIGHT_CALCULATION: 'WEIGHT_CALCULATION',
        INJECT_FILTERS: 'INJECT_FILTERS',
        READY_FOR_GEN: 'READY_FOR_GEN',
        VACATE_ALL_SEATS: 'VACATE_ALL_SEATS',
        CHECK_CONTEXT: 'CHECK_CONTEXT',
        ASYNC_THREAD: 'ASYNC_THREAD',
        GEN_TEAMS: 'GEN_TEAMS',
        MARK_EVENT: 'MARK_EVENT',
        PRELOAD_FINAL_COORDS: 'PRELOAD_FINAL_COORDS',
        SET_SEARCH_FLAG: 'SET_SEARCH_FLAG'
      },
      gs: {
        state: {
          ...INITIAL_STATE,
          team: [playerMon],
          mewtwoTicketSecs: 3600,
          articunoTicketSecs: 3600,
          map: { currentMap: 'cerulean_cave', region: 'kanto', lastNavigateAt: 0 }
        },
        save: saveSpy,
        registerPokedex: vi.fn()
      },
      activeBattle: { value: null },
      isBattleActive: { value: false },
      isFinishing: { value: false },
      isProcessing: { value: false },
      isIntroAnimating: { value: false },
      seats: { value: {} },
      eventStore: { activeEvents: [] },
      clearVolatileStatus: vi.fn(),
      clearLogs: vi.fn(),
      persistBattle: vi.fn(),
      battleLogs: { value: [] }
    };

    // Gauntlet battle must NOT consume wild tickets
    await startBattleSequence(
      baseCtx as unknown as Parameters<typeof startBattleSequence>[0],
      mewtwoMon,
      { isGauntlet: true, isDebug: true }
    );
    expect(baseCtx.gs.state.mewtwoTicketSecs).toBe(3600);
    expect(saveSpy).not.toHaveBeenCalled();

    // Pure wild Mewtwo encounter MUST consume mewtwoTicketSecs immediately and save(false)
    await startBattleSequence(
      baseCtx as unknown as Parameters<typeof startBattleSequence>[0],
      mewtwoMon,
      { isDebug: true }
    );
    expect(baseCtx.gs.state.mewtwoTicketSecs).toBe(0);
    expect(saveSpy).toHaveBeenCalledWith(false);

    // Pure wild Zapdos encounter MUST consume articunoTicketSecs immediately and save(false)
    saveSpy.mockClear();
    await startBattleSequence(
      baseCtx as unknown as Parameters<typeof startBattleSequence>[0],
      zapdosMon,
      { isDebug: true }
    );
    expect(baseCtx.gs.state.articunoTicketSecs).toBe(0);
    expect(saveSpy).toHaveBeenCalledWith(false);
  });
});
