import type { PokemonMoveId } from '@/data/battle/moves';
import { gameBus } from '@/logic/events/gameBus';
import { toID } from '@/logic/utils/strings';
import type { BattleSide, BattleState } from '@/types/battle/battle';
import type { BattleContext } from '@/types/battle/battleContext';
import type { Pokemon } from '@/types/pokemon/pokemon';

import {
  getWildEscapeRule,
  isWildEscapeMove,
  type WildEscapeMoveId
} from './forcedSwitchRegistry.ts';

function isWildBattle(active: BattleState | null | undefined): active is BattleState {
  if (!active) return false;
  return !active.isTrainer && !active.isGym && !active.isPvP;
}

function hasPhazingImmunity(target: Pokemon): boolean {
  const abilityId = target.ability ? toID(target.ability) : '';
  if (abilityId === 'suctioncups') return true;
  if ((target.volatileCounters?.['ingrain'] ?? 0) > 0) return true;
  return false;
}

export interface WildEscapeAttemptOptions {
  /** Only match damaging wild escape moves (dragontail, circlethrow) or non-damaging ones. */
  readonly damagingOnly?: boolean;
  /** Skip target immunity check (e.g. when already validated externally). */
  readonly hasSubstitute?: boolean;
}

/**
 * Evaluates and applies official Gen 8-9 wild-battle escape rules for moves that
 * @pkmn/sim treats purely as trainer-battle switches (teleport, roar, whirlwind,
 * dragontail, circlethrow).
 */
export function tryResolveWildEscape(
  store: BattleContext,
  attacker: Pokemon,
  moveId: PokemonMoveId | null | undefined,
  options: WildEscapeAttemptOptions = {}
): boolean {
  const active = store.activeBattle.value;
  if (!isWildBattle(active) || active.over) return false;
  if (!isWildEscapeMove(moveId)) return false;

  const wildMoveId: WildEscapeMoveId = moveId;
  const rule = getWildEscapeRule(wildMoveId);
  if (options.damagingOnly === true && !rule.isDamaging) return false;
  if (options.damagingOnly === false && rule.isDamaging) return false;

  const attackerSide: BattleSide = attacker === active.player ? 'player' : 'enemy';
  const opponentSide: BattleSide = attackerSide === 'player' ? 'enemy' : 'player';
  const opponent = attackerSide === 'player' ? active.enemy : active.player;
  if (!opponent) return false;

  const escapingSide: BattleSide = rule.mode === 'self' ? attackerSide : opponentSide;
  const escapingMon = rule.mode === 'self' ? attacker : opponent;

  if (escapingMon.hp <= 0 || escapingMon.fainted) return false;

  if (rule.requiresLevelCheck && attacker.level < opponent.level) {
    return false;
  }

  if (rule.mode === 'target') {
    if (hasPhazingImmunity(opponent)) return false;
    if (options.hasSubstitute) return false;
  }

  active.fled = true;
  active.over = true;
  active.escapeSide = escapingSide;
  if (escapingSide === 'player') {
    active.playerFled = true;
  }

  const logStyle = escapingSide === 'player' ? 'log-player' : 'log-enemy';
  store.addLog(rule.getLog(escapingMon.name), logStyle, escapingMon);
  gameBus.emit('PLAY_ESCAPE_ANIM', {
    side: escapingSide,
    type: rule.escapeType,
    pokemon: escapingMon
  });

  return true;
}
