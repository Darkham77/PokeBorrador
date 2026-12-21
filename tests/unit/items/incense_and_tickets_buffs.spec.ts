import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { BUFF_DURATION_10_MIN_SEC, BUFF_DURATION_20_MIN_SEC } from '@/logic/constants/items';
import { GLOBAL_BUFF_EFFECTS } from '@/logic/items/helpers/itemGlobalBuffs';
import { resolveFieldEncounterModifiers } from '@/logic/rules/fieldRulesCoordinator';
import { useGameStore } from '@/stores/game';
import type { MapLocation } from '@/types/pokemon/encounters';

describe('Plan 02 — Incenses, Repels & Shiny Ticket Buffs', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const gameStore = useGameStore();
    gameStore.state.incenseSecs = 0;
    gameStore.state.incenseType = null;
    gameStore.state.repelSecs = 0;
    gameStore.state.shinyBoostSecs = 0;
  });

  const INCENSE_CASES = [
    'incensefire',
    'incensewater',
    'incensegrass',
    'incensenormal',
    'incenseghost',
    'incensepsychic'
  ] as const;

  it.each(INCENSE_CASES)('stores canonical ItemId when activating %s', (itemId) => {
    const gameStore = useGameStore();
    const fn = GLOBAL_BUFF_EFFECTS[itemId];
    expect(fn).toBeDefined();
    const res = fn!(gameStore.state);
    expect(res.success).toBe(true);
    expect(gameStore.state.incenseType).toBe(itemId);
    expect(gameStore.state.incenseSecs).toBeGreaterThan(0);
  });

  it('sets repel duration to 10 min (600s) and superrepel to 20 min (1200s)', () => {
    const gameStore = useGameStore();
    GLOBAL_BUFF_EFFECTS.repel!(gameStore.state);
    expect(gameStore.state.repelSecs).toBe(BUFF_DURATION_10_MIN_SEC);

    gameStore.state.repelSecs = 0;
    GLOBAL_BUFF_EFFECTS.superrepel!(gameStore.state);
    expect(gameStore.state.repelSecs).toBe(BUFF_DURATION_20_MIN_SEC);
  });

  it('applies shinyBoostSecs multiplier (2.0x) inside resolveFieldEncounterModifiers', () => {
    const loc = {
      id: 'route1',
      name: 'Ruta 1',
      lv: [2, 5],
      wild: { day: ['pidgey'] }
    } as unknown as MapLocation;

    const baseMods = resolveFieldEncounterModifiers({
      team: [],
      mapId: 'route1',
      loc,
      weather: 'clear',
      shinyBoostSecs: 0,
      activeEvents: []
    });

    const ticketMods = resolveFieldEncounterModifiers({
      team: [],
      mapId: 'route1',
      loc,
      weather: 'clear',
      shinyBoostSecs: 300,
      activeEvents: []
    });

    expect(baseMods.shinyMultiplier).toBe(1);
    expect(ticketMods.shinyMultiplier).toBe(2);
  });

  it('does not square event shiny multiplier when options.shinyMultiplier is not pre-multiplied', () => {
    const loc = {
      id: 'route1',
      name: 'Ruta 1',
      lv: [2, 5],
      wild: { day: ['pidgey'] }
    } as unknown as MapLocation;

    const eventSpy = vi.fn();
    const mods = resolveFieldEncounterModifiers({
      team: [],
      mapId: 'route1',
      loc,
      weather: 'clear',
      shinyBoostSecs: 300,
      options: { shinyMultiplier: 1 },
      activeEvents: [
        {
          id: 'ev_shiny',
          name: 'Shiny Event',
          description: '2x shiny',
          active: true,
          config: { shinyMult: 2 }
        }
      ]
    });
    expect(eventSpy).not.toHaveBeenCalled();
    expect(mods.shinyMultiplier).toBe(4); // 2x event * 2x ticket (never 2*2*2)
  });
});
