import { createPinia, setActivePinia } from 'pinia';
import { describe, it, expect, beforeEach, vi } from 'vite-plus/test';
import { nextTick } from 'vue';

import { syncTeamHP } from '@/logic/battle/battleStateSync.ts';
import { evaluateMoveValidityAndLock } from '@/logic/battle/helpers/turnMoveValidator.ts';
import {
  syncTeamsFromLastWorkerState,
  syncWorkerTurnSuccessToClient
} from '@/logic/battle/showdownTurnSyncHelper.ts';
import { registerShowdownStoreResolvers } from '@/logic/battle/showdownWorkerInstance.ts';
import { useBattleStore } from '@/stores/battle/battle.ts';
import { useGameStore } from '@/stores/game.ts';
import type { BattleState } from '@/types/battle/battle';
import type { BattleContext } from '@/types/battle/battleContext';
import type { Move, Pokemon } from '@/types/pokemon/pokemon';

function makePokemon(uid: string, moves: Move[]): Pokemon {
  return {
    uid,
    id: 'charmeleon',
    name: 'Charmeleon',
    nickname: 'Charmeleon',
    level: 18,
    hp: 53,
    maxHp: 53,
    status: '',
    fainted: false,
    moves
  } as unknown as Pokemon;
}

describe('Battle PP decrement and synchronization', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('does not revert local move.pp when activeBattle.player mutates before a new playerRequest arrives', async () => {
    const battleStore = useBattleStore();
    const dragonBreath: Move = {
      id: 'dragonbreath',
      name: 'Dragoaliento',
      type: 'dragon',
      cat: 'special',
      power: 60,
      acc: 100,
      pp: 32,
      maxPP: 32,
      disabled: false
    };
    const player = makePokemon('p1-charmeleon-uid', [dragonBreath]);

    battleStore.state = {
      player,
      playerTeam: [player],
      enemyTeam: [],
      playerRequest: {
        active: [
          {
            moves: [
              { id: 'dragonbreath', move: 'Dragon Breath', pp: 32, maxpp: 32, disabled: false }
            ]
          }
        ],
        side: {
          pokemon: [{ ident: 'p1a: Charmeleon', uid: 'p1-charmeleon-uid', active: true }]
        }
      }
    } as unknown as BattleState;

    await nextTick();
    expect(battleStore.state.player?.moves[0]?.pp).toBe(32);

    // Simulate executeTurn decrementing PP while stale pre-turn playerRequest is still attached
    battleStore.state.player!.moves[0]!.pp = 31;
    await nextTick();
    await Promise.resolve();
    await nextTick();

    // Must NOT be reverted back to 32
    expect(battleStore.state.player?.moves[0]?.pp).toBe(31);

    // When a brand new playerRequest arrives from worker with authoritative PP (e.g. 30 for Pressure)
    battleStore.state.playerRequest = {
      active: [
        {
          moves: [{ id: 'dragonbreath', move: 'Dragon Breath', pp: 30, maxpp: 32, disabled: false }]
        }
      ],
      side: {
        pokemon: [{ ident: 'p1a: Charmeleon', uid: 'p1-charmeleon-uid', active: true }]
      }
    } as unknown as BattleState['playerRequest'];

    await vi.waitFor(() => {
      expect(battleStore.state?.player?.moves[0]?.pp).toBe(30);
    });
  });

  it('propagates p1TeamState movesPP from worker to gameStore.team, playerTeam, and active player even on OHKO with no p1Request', async () => {
    const gameStore = useGameStore();
    const battleStore = useBattleStore();
    registerShowdownStoreResolvers({
      getGameStore: () => ({
        get state() {
          return gameStore.state;
        }
      }),
      getBattleStore: () => ({
        get state() {
          return battleStore.state;
        }
      })
    });

    const teamMove: Move = {
      id: 'dragonbreath',
      name: 'Dragoaliento',
      type: 'dragon',
      cat: 'special',
      pp: 32,
      maxPP: 32
    };
    const battleTeamMove: Move = { ...teamMove };
    const activeMove: Move = { ...teamMove };

    const teamMon = makePokemon('uid-ohko-mon', [teamMove]);
    const battleTeamMon = makePokemon('uid-ohko-mon', [battleTeamMove]);
    const activeMon = makePokemon('uid-ohko-mon', [activeMove]);

    gameStore.state.team = [teamMon];
    battleStore.state = {
      player: activeMon,
      playerTeam: [battleTeamMon],
      enemyTeam: [],
      over: true
    } as unknown as BattleState;

    syncWorkerTurnSuccessToClient({
      logs: [],
      isOver: true,
      winner: 'Player',
      p1Request: undefined,
      p1TeamState: [
        {
          uid: 'uid-ohko-mon',
          hp: 53,
          maxHp: 53,
          status: '',
          fainted: false,
          movesPP: [{ id: 'dragonbreath', pp: 31, maxpp: 32 }]
        }
      ],
      p2TeamState: []
    });

    await syncTeamsFromLastWorkerState();

    expect(gameStore.state.team[0]?.moves[0]?.pp).toBe(31);
    expect(battleStore.state?.playerTeam?.[0]?.moves[0]?.pp).toBe(31);
    expect(battleStore.state?.player?.moves[0]?.pp).toBe(31);

    // Pressure case: worker deducts 2 PP
    syncWorkerTurnSuccessToClient({
      logs: [],
      isOver: false,
      winner: null,
      p1TeamState: [
        {
          uid: 'uid-ohko-mon',
          hp: 50,
          maxHp: 53,
          status: '',
          fainted: false,
          movesPP: [{ id: 'dragonbreath', pp: 29, maxpp: 32 }]
        }
      ],
      p2TeamState: []
    });

    await syncTeamsFromLastWorkerState();

    expect(gameStore.state.team[0]?.moves[0]?.pp).toBe(29);
    expect(battleStore.state?.playerTeam?.[0]?.moves[0]?.pp).toBe(29);
    expect(battleStore.state?.player?.moves[0]?.pp).toBe(29);
  });

  it('does not overwrite active.player PP on gameStore.team with stale playerTeam reference during syncTeamHP', () => {
    const teamMon = makePokemon('uid-split-ref', [
      {
        id: 'dragonbreath',
        name: 'Dragoaliento',
        type: 'dragon',
        cat: 'special',
        pp: 32,
        maxPP: 32
      }
    ]);
    const staleBattleTeamMon = makePokemon('uid-split-ref', [
      {
        id: 'dragonbreath',
        name: 'Dragoaliento',
        type: 'dragon',
        cat: 'special',
        pp: 32,
        maxPP: 32
      }
    ]);
    const updatedActiveMon = makePokemon('uid-split-ref', [
      {
        id: 'dragonbreath',
        name: 'Dragoaliento',
        type: 'dragon',
        cat: 'special',
        pp: 31,
        maxPP: 32
      }
    ]);

    const ctx = {
      gs: { state: { team: [teamMon] } },
      activeBattle: {
        value: {
          isPvP: false,
          playerUsedItem: false,
          player: updatedActiveMon,
          playerTeam: [staleBattleTeamMon],
          enemyTeam: []
        }
      }
    } as unknown as BattleContext;

    syncTeamHP(ctx);

    expect(teamMon.moves[0]?.pp).toBe(31);
    expect(staleBattleTeamMon.moves[0]?.pp).toBe(31);
    expect(updatedActiveMon.moves[0]?.pp).toBe(31);
  });

  it('does not treat a 1-move Pokemon as locked so PP is validated and decremented', () => {
    const move: Move = {
      id: 'tackle',
      name: 'Placaje',
      type: 'normal',
      cat: 'physical',
      power: 40,
      acc: 100,
      pp: 35,
      maxPP: 35
    };
    const mon = makePokemon('uid-one-move', [move]);
    let logged = false;
    const mockStore = {
      addLog: () => {
        logged = true;
      }
    } as unknown as BattleContext;

    const okResult = evaluateMoveValidityAndLock(mon, 0, false, mockStore);
    expect(okResult.isLocked).toBe(false);
    expect(okResult.isValid).toBe(true);
    expect(logged).toBe(false);

    move.pp = 0;
    const emptyResult = evaluateMoveValidityAndLock(mon, 0, false, mockStore);
    expect(emptyResult.isLocked).toBe(false);
    expect(emptyResult.isValid).toBe(false);
    expect(logged).toBe(true);
  });
});
