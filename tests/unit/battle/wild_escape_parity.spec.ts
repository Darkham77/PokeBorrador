import { setActivePinia, createPinia } from 'pinia';
import { describe, it, expect, beforeEach } from 'vite-plus/test';
import { ref } from 'vue';

import { BATTLE_STATES, BATTLE_SUBSTATES } from '@/logic/battle/battleStateMachine';
import { getWildEscapeRule, isWildEscapeMove } from '@/logic/battle/helpers/forcedSwitchRegistry';
import { parseShowdownLogLine } from '@/logic/battle/showdownBridge';
import { gameBus } from '@/logic/events/gameBus';
import { useBattleStore } from '@/stores/battle/battle';
import { useGameStore } from '@/stores/game';
import type { BattleContext } from '@/types/battle/battleContext';
import type { Pokemon } from '@/types/pokemon/pokemon';

function createMon(overrides: Partial<Pokemon> & { uid: string; name: string }): Pokemon {
  const maxHp = overrides.maxHp ?? 56;
  return {
    id: overrides.id ?? overrides.name.toLowerCase(),
    level: overrides.level ?? 21,
    hp: overrides.hp ?? maxHp,
    maxHp,
    type: overrides.type ?? 'normal',
    moves: overrides.moves ?? [],
    status: overrides.status ?? '',
    fainted: (overrides.hp ?? maxHp) <= 0,
    ability: overrides.ability ?? 'innerfocus',
    baseStats: { hp: maxHp, atk: 32, def: 32, spa: 42, spd: 38, spe: 27 },
    ivs: { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 },
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    gender: overrides.gender ?? 'M',
    nature: 'hardy',
    friendship: 70,
    exp: 0,
    nextLevelExp: 100,
    vigor: 100,
    maxVigor: 100,
    volatileCounters: overrides.volatileCounters ?? {},
    ...overrides
  } as unknown as Pokemon;
}

function createBridgeContext(
  player: Pokemon,
  enemy: Pokemon,
  options: { isTrainer?: boolean; isGym?: boolean; isPvP?: boolean } = {}
): {
  ctx: BattleContext;
  logs: string[];
  escapeEvents: Array<{ side?: string; type?: string; pokemon?: Pokemon }>;
  cleanup: () => void;
} {
  const battleStore = useBattleStore();
  const gameStore = useGameStore();
  gameStore.state.team = [player];

  const battleState = {
    isTrainer: options.isTrainer ?? false,
    isGym: options.isGym ?? false,
    isPvP: options.isPvP ?? false,
    locationId: 'route1',
    playerTeam: [player],
    enemyTeam: [enemy],
    player,
    enemy,
    over: false,
    fled: false,
    playerFled: false,
    turnCount: 1,
    escapeAttempts: 0,
    weather: null,
    wasSearching: false
  };

  battleStore.state = battleState as unknown as typeof battleStore.state;

  const logs: string[] = [];
  const escapeEvents: Array<{ side?: string; type?: string; pokemon?: Pokemon }> = [];
  const onEscape = (event: Event) => {
    escapeEvents.push((event as CustomEvent).detail);
  };
  gameBus.on('PLAY_ESCAPE_ANIM', onEscape);

  const ctx = {
    activeBattle: ref(battleState),
    fsm: battleStore.fsm,
    BATTLE_STATES,
    BATTLE_SUBSTATES,
    gs: gameStore,
    animations: {
      awaitTween: async () => {},
      handleReleaseRequest: async () => {},
      handleWithdrawRequest: async () => {},
      handleShakeRequest: async () => {}
    },
    attackerSide: ref(null),
    activeMove: ref(null),
    playerStages: ref({}),
    enemyStages: ref({}),
    faintedSides: ref(new Set<string>()),
    isIntroAnimating: ref(false),
    exitingEnemy: ref(null),
    exitingPlayer: ref(null),
    clearLogs: () => {},
    clearVolatileStatus: () => {},
    addLog: (msg: string) => {
      logs.push(msg);
    }
  } as unknown as BattleContext;

  return {
    ctx,
    logs,
    escapeEvents,
    cleanup: () => gameBus.off('PLAY_ESCAPE_ANIM', onEscape)
  };
}

describe('Wild Escape Move Parity (isWild vs @pkmn/sim)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  describe('forcedSwitchRegistry wild escape metadata', () => {
    it('classifies all 5 Gen 8-9 wild escape moves', () => {
      expect(isWildEscapeMove('teleport')).toBe(true);
      expect(isWildEscapeMove('roar')).toBe(true);
      expect(isWildEscapeMove('whirlwind')).toBe(true);
      expect(isWildEscapeMove('dragontail')).toBe(true);
      expect(isWildEscapeMove('circlethrow')).toBe(true);
      expect(isWildEscapeMove('uturn')).toBe(false);
      expect(isWildEscapeMove('tackle')).toBe(false);

      expect(getWildEscapeRule('teleport')).toMatchObject({
        mode: 'self',
        requiresLevelCheck: false,
        ignoresTrap: true,
        isDamaging: false,
        escapeType: 'teleport'
      });
      expect(getWildEscapeRule('roar')).toMatchObject({
        mode: 'target',
        requiresLevelCheck: true,
        ignoresTrap: false,
        isDamaging: false,
        escapeType: 'flee'
      });
      expect(getWildEscapeRule('dragontail')).toMatchObject({
        mode: 'target',
        requiresLevelCheck: true,
        ignoresTrap: false,
        isDamaging: true,
        escapeType: 'knockback'
      });
    });
  });

  describe('Real replay regression: wild Abra Teleport', () => {
    it('ends wild battle and emits teleport escape when wild Abra uses Teleport with teamsize 1', async () => {
      const bulbasaur = createMon({
        uid: '512ec422-b4fc-401c-b40f-0a5d94536734',
        id: 'bulbasaur',
        name: 'Bulbasaur',
        level: 21,
        hp: 16,
        maxHp: 56
      });
      const abra = createMon({
        uid: '3a0c7b14-a70d-42fe-a787-58e8b53bc323',
        id: 'abra',
        name: 'Abra',
        level: 14,
        hp: 10,
        maxHp: 31,
        ability: 'innerfocus'
      });

      const { ctx, logs, escapeEvents, cleanup } = createBridgeContext(bulbasaur, abra, {
        isTrainer: false,
        isGym: false,
        isPvP: false
      });

      try {
        await parseShowdownLogLine(
          ctx,
          '|move|p2a: 3a0c7b14|Teleport||[uids]p2a:3a0c7b14=3a0c7b14-a70d-42fe-a787-58e8b53bc323|[still]'
        );
        await parseShowdownLogLine(
          ctx,
          '|-fail|p2a: 3a0c7b14|[uids]p2a:3a0c7b14=3a0c7b14-a70d-42fe-a787-58e8b53bc323'
        );

        expect(ctx.activeBattle.value?.over).toBe(true);
        expect(ctx.activeBattle.value?.fled).toBe(true);
        expect(ctx.activeBattle.value?.playerFled).toBe(false);
        expect(ctx.activeBattle.value?.escapeSide).toBe('enemy');
        expect(escapeEvents).toEqual([
          expect.objectContaining({ side: 'enemy', type: 'teleport' })
        ]);
        expect(logs.some((l) => l.includes('se teletransportó fuera del combate'))).toBe(true);
      } finally {
        cleanup();
      }
    });

    it('ends wild battle with playerFled when player uses Teleport in a wild encounter', async () => {
      const abra = createMon({
        uid: 'player-abra-1',
        id: 'abra',
        name: 'Abra',
        level: 16,
        hp: 30,
        maxHp: 35
      });
      const rattata = createMon({
        uid: 'wild-rattata-1',
        id: 'rattata',
        name: 'Rattata',
        level: 5,
        hp: 20,
        maxHp: 20
      });

      const { ctx, escapeEvents, cleanup } = createBridgeContext(abra, rattata);
      try {
        await parseShowdownLogLine(ctx, '|move|p1a: player-abra-1|Teleport||[still]');
        await parseShowdownLogLine(ctx, '|-fail|p1a: player-abra-1');

        expect(ctx.activeBattle.value?.over).toBe(true);
        expect(ctx.activeBattle.value?.fled).toBe(true);
        expect(ctx.activeBattle.value?.playerFled).toBe(true);
        expect(ctx.activeBattle.value?.escapeSide).toBe('player');
        expect(escapeEvents).toEqual([
          expect.objectContaining({ side: 'player', type: 'teleport' })
        ]);
      } finally {
        cleanup();
      }
    });

    it('does NOT flee when trainer Abra uses Teleport with no bench', async () => {
      const bulbasaur = createMon({ uid: 'p1', id: 'bulbasaur', name: 'Bulbasaur', level: 21 });
      const abra = createMon({ uid: 'e1', id: 'abra', name: 'Abra', level: 14 });

      const { ctx, escapeEvents, cleanup } = createBridgeContext(bulbasaur, abra, {
        isTrainer: true
      });
      try {
        await parseShowdownLogLine(ctx, '|move|p2a: e1|Teleport||[still]');
        await parseShowdownLogLine(ctx, '|-fail|p2a: e1');

        expect(ctx.activeBattle.value?.over).toBe(false);
        expect(ctx.activeBattle.value?.fled).toBe(false);
        expect(escapeEvents).toHaveLength(0);
      } finally {
        cleanup();
      }
    });
  });

  describe('Roar and Whirlwind wild escape level check and immunities', () => {
    it('ends wild battle when player Roar hits a lower-or-equal level wild Pokémon', async () => {
      const growlithe = createMon({ uid: 'p1', id: 'growlithe', name: 'Growlithe', level: 20 });
      const pidgey = createMon({ uid: 'e1', id: 'pidgey', name: 'Pidgey', level: 15 });

      const { ctx, escapeEvents, cleanup } = createBridgeContext(growlithe, pidgey);
      try {
        await parseShowdownLogLine(ctx, '|move|p1a: p1|Roar|p2a: e1|[still]');
        await parseShowdownLogLine(ctx, '|-fail|p1a: p1');

        expect(ctx.activeBattle.value?.over).toBe(true);
        expect(ctx.activeBattle.value?.fled).toBe(true);
        expect(ctx.activeBattle.value?.escapeSide).toBe('enemy');
        expect(escapeEvents).toEqual([expect.objectContaining({ side: 'enemy', type: 'flee' })]);
      } finally {
        cleanup();
      }
    });

    it('fails to end wild battle when player Whirlwind user level is lower than wild target', async () => {
      const pidgey = createMon({ uid: 'p1', id: 'pidgey', name: 'Pidgey', level: 10 });
      const entei = createMon({ uid: 'e1', id: 'entei', name: 'Entei', level: 40 });

      const { ctx, escapeEvents, cleanup } = createBridgeContext(pidgey, entei);
      try {
        await parseShowdownLogLine(ctx, '|move|p1a: p1|Whirlwind|p2a: e1|[still]');
        await parseShowdownLogLine(ctx, '|-fail|p1a: p1');

        expect(ctx.activeBattle.value?.over).toBe(false);
        expect(ctx.activeBattle.value?.fled).toBe(false);
        expect(escapeEvents).toHaveLength(0);
      } finally {
        cleanup();
      }
    });

    it('fails to end wild battle when target has Suction Cups or Ingrain', async () => {
      const arcanine = createMon({ uid: 'p1', id: 'arcanine', name: 'Arcanine', level: 50 });
      const octillery = createMon({
        uid: 'e1',
        id: 'octillery',
        name: 'Octillery',
        level: 20,
        ability: 'suctioncups'
      });

      const { ctx, escapeEvents, cleanup } = createBridgeContext(arcanine, octillery);
      try {
        await parseShowdownLogLine(ctx, '|move|p1a: p1|Roar|p2a: e1|[still]');
        await parseShowdownLogLine(ctx, '|-fail|p1a: p1');

        expect(ctx.activeBattle.value?.over).toBe(false);
        expect(ctx.activeBattle.value?.fled).toBe(false);
        expect(escapeEvents).toHaveLength(0);
      } finally {
        cleanup();
      }
    });
  });

  describe('Dragon Tail and Circle Throw wild escape after non-lethal damage', () => {
    it('ends wild battle with knockback after non-lethal Dragon Tail damage when level >= target', async () => {
      const dragonite = createMon({ uid: 'p1', id: 'dragonite', name: 'Dragonite', level: 30 });
      const snorlax = createMon({
        uid: 'e1',
        id: 'snorlax',
        name: 'Snorlax',
        level: 25,
        hp: 100,
        maxHp: 100
      });

      const { ctx, escapeEvents, cleanup } = createBridgeContext(dragonite, snorlax);
      const turnLogs = ['|move|p1a: p1|Dragon Tail|p2a: e1', '|-damage|p2a: e1|60/100'];
      try {
        await parseShowdownLogLine(ctx, turnLogs[0]!, turnLogs);
        await parseShowdownLogLine(ctx, turnLogs[1]!, turnLogs);

        expect(ctx.activeBattle.value?.over).toBe(true);
        expect(ctx.activeBattle.value?.fled).toBe(true);
        expect(ctx.activeBattle.value?.escapeSide).toBe('enemy');
        expect(escapeEvents).toEqual([
          expect.objectContaining({ side: 'enemy', type: 'knockback' })
        ]);
      } finally {
        cleanup();
      }
    });

    it('does NOT trigger escape if Dragon Tail knocks out the wild target', async () => {
      const dragonite = createMon({ uid: 'p1', id: 'dragonite', name: 'Dragonite', level: 50 });
      const rattata = createMon({
        uid: 'e1',
        id: 'rattata',
        name: 'Rattata',
        level: 5,
        hp: 20,
        maxHp: 20
      });

      const { ctx, escapeEvents, cleanup } = createBridgeContext(dragonite, rattata);
      const turnLogs = [
        '|move|p1a: p1|Dragon Tail|p2a: e1',
        '|-damage|p2a: e1|0 fnt',
        '|faint|p2a: e1'
      ];
      try {
        await parseShowdownLogLine(ctx, turnLogs[0]!, turnLogs);
        await parseShowdownLogLine(ctx, turnLogs[1]!, turnLogs);

        expect(ctx.activeBattle.value?.fled).toBe(false);
        expect(escapeEvents).toHaveLength(0);
      } finally {
        cleanup();
      }
    });
  });
});
