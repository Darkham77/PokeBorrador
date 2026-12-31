import type { DisplayText } from '@francogp/auditor';

import { requirePokemonMoveId, type PokemonMoveId } from '@/data/battle/moves';
import { RADIX_DECIMAL } from '@/logic/constants/gameplay.ts';
import { toID } from '@/logic/utils/strings.ts';

import type { BattleSide, BattleWinnerResult } from '../../types/battle/battle.ts';
import type { BattleContext } from '../../types/battle/battleContext.ts';
import type { LeagueRunPokemonMetric } from '../../types/league/league.ts';
import {
  isPokemonStatus,
  type Move,
  type Pokemon,
  type PokemonStatus
} from '../../types/pokemon/pokemon.ts';
import { pokemonDataProvider } from '../providers/pokemonDataProvider.ts';
import { tryResolveWildEscape } from './helpers/wildEscapeHelper.ts';
import type { SBCtx } from './showdownBridgeCtx.ts';
import { isMatchingUid } from './showdownUidMapper.ts';

function syncMatchingPokemon(team: (Pokemon | null)[] | undefined, target: Pokemon): void {
  if (!team) return;
  const match = team.find((p: Pokemon | null) => p && isMatchingUid(p.uid, target.uid));
  if (match && match !== target) {
    match.hp = target.hp;
    match.status = target.status;
    match.fainted = target.fainted;
  }
}

function syncCombatantToTeam(store: BattleContext, target: Pokemon | null): void {
  if (!store || !target?.uid) return;
  const active = store.activeBattle.value;
  if (!active) return;
  syncMatchingPokemon(active.enemyTeam, target);
  syncMatchingPokemon(active.playerTeam, target);
  syncMatchingPokemon(store.gs?.state?.team, target);
}

function formatDamageFromLog(victimName: string, fromClause: string): string {
  const fromLower = fromClause.toLowerCase(); // text-ok: UI text display localization string
  if (fromLower.includes('recoil')) return `¡${victimName} recibió daño por el retroceso!`;
  if (fromLower.includes('item: life orb')) return `¡${victimName} recibió daño de Vidasfera!`;
  if (fromLower.includes('psn') || fromLower.includes('brn')) {
    const cause = fromLower.includes('brn') ? 'la quemadura' : 'el veneno';
    return `¡${victimName} sufrió daño por ${cause}!`;
  }
  if (fromLower.includes('sandstorm') || fromLower.includes('hail')) {
    const weatherName = fromLower.includes('sandstorm') ? 'la tormenta de arena' : 'el granizo';
    return `¡${victimName} sufrió daño por ${weatherName}!`;
  }
  if (fromLower.includes('leech seed')) return `¡${victimName} fue dañado por las Drenadoras!`;
  if (fromLower.includes('stealth rock') || fromLower.includes('spikes'))
    return `¡${victimName} sufrió daño por las trampa(s)!`;
  if (fromLower.includes('item:')) {
    const itemName = fromClause.split('item:')[1]?.trim() || 'Objeto';
    return `¡${victimName} sufrió daño por ${itemName}!`;
  }
  return `¡${victimName} recibió daño!`;
}

const STATUS_MESSAGES: Partial<Record<PokemonStatus, string>> = {
  brn: 'fue quemado!',
  psn: 'fue envenenado!',
  tox: 'fue gravemente envenenado!',
  slp: 'se quedó dormido!',
  par: 'fue paralizado! ¡Quizás no pueda moverse!',
  frz: 'fue congelado!'
};

const CURE_STATUS_MESSAGES: Partial<Record<PokemonStatus, string>> = {
  slp: 'se despertó!',
  frz: 'se descongeló!',
  brn: 'se curó de la quemadura!',
  psn: 'se curó del envenenamiento!',
  tox: 'se curó del envenenamiento!',
  par: 'se curó de la parálisis!'
};

const SHOWDOWN_PARSED_FALLBACK_HP = 0 as const;

function parseShowdownHp(hpString: string, currentMaxHp: number): number {
  const [hpRatio] = hpString.trim().split(' ');
  if (!hpRatio) return SHOWDOWN_PARSED_FALLBACK_HP;

  const hpParts = hpRatio.split('/');
  const parsedHp = parseInt(hpParts[0] || '0', RADIX_DECIMAL);
  if (isNaN(parsedHp)) return SHOWDOWN_PARSED_FALLBACK_HP;

  if (hpParts[1]) {
    const parsedMax = parseInt(hpParts[1], RADIX_DECIMAL);
    if (!isNaN(parsedMax) && parsedMax > 0) {
      const realMax = currentMaxHp || parsedMax;
      return Math.round((parsedHp / parsedMax) * realMax);
    }
  }
  return parsedHp;
}

const RED_HP_THRESHOLD_RATIO = 0.25 as const;

export function ensureLeagueMetric(
  store: BattleContext,
  pokemon: Pokemon
): LeagueRunPokemonMetric | null {
  const active = store.activeBattle.value;
  if (!active?.isLeague || !pokemon.uid) return null;
  if (!active.leagueRoomMetrics) {
    active.leagueRoomMetrics = {};
  }
  const existing = active.leagueRoomMetrics[pokemon.uid];
  if (existing) return existing;
  const created: LeagueRunPokemonMetric = {
    uid: pokemon.uid,
    speciesId: pokemon.id,
    name: pokemon.name,
    kos: 0,
    damageTaken: 0,
    survivedRedHp: 0,
    superEffectiveHits: 0
  };
  active.leagueRoomMetrics[pokemon.uid] = created;
  return created;
}

async function handleDamageToken(ctx: SBCtx): Promise<boolean> {
  const { store, parts, line, p, getPoke } = ctx;
  const victim = getPoke(parts[2] || '');
  const hpString = parts[3] || '';
  if (victim && hpString) {
    const prevHp = victim.hp ?? 0;
    const newHp = parseShowdownHp(hpString, victim.maxHp);
    victim.hp = newHp;
    if (victim === p) {
      const metric = ensureLeagueMetric(store, victim);
      if (metric) {
        const netDamage = Math.max(0, prevHp - newHp);
        const redThreshold = Math.floor((victim.maxHp || 1) * RED_HP_THRESHOLD_RATIO);
        const survivedRed = prevHp > redThreshold && newHp > 0 && newHp <= redThreshold ? 1 : 0;
        store.activeBattle.value!.leagueRoomMetrics![victim.uid] = {
          ...metric,
          damageTaken: metric.damageTaken + netDamage,
          survivedRedHp: metric.survivedRedHp + survivedRed
        };
      }
    }
    const fromClause = parts.find((part) => part.startsWith('[from]'));
    const isSilent = line.includes('[silent]');
    if (!isSilent) {
      const logMsg = fromClause
        ? formatDamageFromLog(victim.name, fromClause)
        : `¡${victim.name} recibió daño!`;
      store.addLog(logMsg, 'log-info', victim);
    }
    const side = victim === p ? 'player' : 'enemy';
    if (store.animations?.handleShakeRequest) {
      await store.animations.handleShakeRequest({ side });
    }
    syncCombatantToTeam(store, victim);

    if (!fromClause && victim.hp > 0 && !victim.fainted) {
      const attacker = victim === p ? ctx.e : ctx.p;
      if (attacker?.lastMove?.id) {
        tryResolveWildEscape(store, attacker, attacker.lastMove.id, { damagingOnly: true });
      }
    }
  }
  return true;
}

function handleHealToken(ctx: SBCtx): boolean {
  const { store, parts, getPoke } = ctx;
  const target = getPoke(parts[2] || '');
  const hpString = parts[3] || '';
  if (target && hpString) {
    target.hp = parseShowdownHp(hpString, target.maxHp);
    if (target.hp > 0) {
      target.fainted = false;
    }
    const fromClause = parts.find((part) => part.startsWith('[from]'));
    if (fromClause && fromClause.toLowerCase().includes('drain')) {
      // text-ok: UI text display localization string
      store.addLog(`¡${target.name} absorbió salud!`, 'log-info', target);
    } else {
      store.addLog(`¡${target.name} recuperó salud!`, 'log-info', target);
    }
    syncCombatantToTeam(store, target);
  }
  return true;
}

function handleFaintToken(ctx: SBCtx): boolean {
  const { store, parts, getPoke } = ctx;
  const target = getPoke(parts[2] || '');
  if (target) {
    const remainedAlive = target.hp > 0;
    target.hp = 0;
    target.fainted = true;
    target.status = '';
    if (target.volatileCounters) {
      target.volatileCounters = {};
    }
    if (remainedAlive) {
      store.addLog(`¡${target.name} se debilitó!`, 'log-info', target);
      if (ctx.getSide(parts[2] || '') === 'enemy' && ctx.p) {
        const metric = ensureLeagueMetric(store, ctx.p);
        if (metric) {
          store.activeBattle.value!.leagueRoomMetrics![ctx.p.uid] = {
            ...metric,
            kos: metric.kos + 1
          };
        }
      }
    }
    syncCombatantToTeam(store, target);
  }
  return true;
}

function handleStatusToken(ctx: SBCtx): boolean {
  const { store, parts, line, getPoke } = ctx;
  if (line.includes('[silent]')) return true;
  const target = getPoke(parts[2] || '');
  const statusType = parts[3] || '';
  if (target && statusType) {
    target.status = isPokemonStatus(statusType) ? statusType : '';
    const desc =
      isPokemonStatus(statusType) && statusType !== '' ? STATUS_MESSAGES[statusType] : undefined;
    const msg = desc
      ? `¡${target.name} ${desc}`
      : `¡${target.name} sufrió un problema de estado: ${statusType.toUpperCase()}!`; // text-ok: UI text display localization string
    store.addLog(msg, 'log-info', target);
    syncCombatantToTeam(store, target);
  }
  return true;
}

function handleCureStatusToken(ctx: SBCtx): boolean {
  const { store, parts, line, getPoke } = ctx;
  if (line.includes('[silent]')) return true;
  const target = getPoke(parts[2] || '');
  const curedStatus = parts[3] || '';
  if (target) {
    target.status = '';
    const desc =
      isPokemonStatus(curedStatus) && curedStatus !== ''
        ? CURE_STATUS_MESSAGES[curedStatus]
        : undefined;
    const msg = desc ? `¡${target.name} ${desc}` : `¡${target.name} se curó de su estado alterado!`;
    store.addLog(msg, 'log-info', target);
    syncCombatantToTeam(store, target);
  }
  return true;
}

function updateAttackerMoveVolatiles(
  attacker: Pokemon,
  side: BattleSide,
  cleanMoveId: PokemonMoveId,
  translatedName: string,
  moveData: ReturnType<typeof pokemonDataProvider.getMoveData>,
  turnLogs?: string[],
  getSide?: (id: string) => BattleSide | null
): void {
  const lastMove: Move = {
    id: cleanMoveId,
    name: translatedName,
    pp: 0,
    maxPP: 0
  };
  attacker.lastMove = lastMove;

  const hasPrepareThisTurn = turnLogs?.some((l) => {
    const lp = l.split('|').map((x) => x.trim());
    return lp[1] === '-prepare' && getSide?.(lp[2] || '') === side;
  });

  if (!hasPrepareThisTurn && attacker.volatileCounters) {
    delete attacker.volatileCounters['twoturnmove'];
  }

  const isLockedMove = moveData?.self?.volatileStatus === 'lockedmove';
  if (isLockedMove) {
    if (!attacker.volatileCounters) attacker.volatileCounters = {};
    attacker.volatileCounters['lockedmove'] = 1;
  }

  if (attacker.disabledTurns) {
    attacker.disabledTurns = Math.max(0, attacker.disabledTurns - 1);
    if (attacker.disabledTurns === 0) {
      attacker.disabledMove = null;
      if (attacker.moves) {
        attacker.moves.forEach((m) => {
          if (m) m.disabled = false;
        });
      }
    }
  }
}

async function playMoveAnimationSequence(
  store: SBCtx['store'],
  side: BattleSide,
  cleanMoveId: PokemonMoveId,
  translatedName: string,
  moveData: ReturnType<typeof pokemonDataProvider.getMoveData>
): Promise<void> {
  if (store.attackerSide) store.attackerSide.value = side;
  if (store.activeMove) {
    store.activeMove.value = {
      id: cleanMoveId,
      name: translatedName,
      type: moveData?.type || 'normal',
      cat: moveData?.cat || 'physical',
      power: moveData?.power,
      acc: moveData?.acc,
      pp: 0,
      maxPP: 0,
      priority: moveData?.priority || 0,
      effect: moveData?.effect,
      target: ((moveData as { target?: string })?.target || 'normal') as 'enemy' | 'self' | 'all'
    };
  }

  if (store.animations?.awaitTween) {
    await store.animations.awaitTween(`attack-${side}`);
  }

  if (store.attackerSide) store.attackerSide.value = null;
  if (store.activeMove) store.activeMove.value = null;
}

async function handleMoveToken(ctx: SBCtx): Promise<boolean> {
  const { store, parts, line, p, getPoke, getSide, turnLogs } = ctx;
  const side = getSide(parts[2] || '');
  const attacker = getPoke(parts[2] || '');
  const rawMove = parts[3] ? parts[3] : 'Movimiento';
  const cleanMoveId = requirePokemonMoveId(toID(rawMove));
  const moveData = pokemonDataProvider.getMoveData(cleanMoveId);
  const translatedName = moveData ? moveData.name : rawMove;
  const isFromEffect = line.includes('[from]');
  const isMissed = line.includes('[miss]') || line.includes('[notarget]');

  if (attacker && side) {
    const style = attacker === p ? 'log-player' : 'log-enemy';
    store.addLog(
      `¡${attacker.name} usó ${translatedName}!${isFromEffect ? ' (efecto)' : ''}`,
      style,
      attacker
    );

    updateAttackerMoveVolatiles(
      attacker,
      side,
      cleanMoveId,
      translatedName,
      moveData,
      turnLogs,
      getSide
    );

    if (!isMissed) {
      await playMoveAnimationSequence(store, side, cleanMoveId, translatedName, moveData);
    }
  }
  return true;
}

function handlePrepareToken(ctx: SBCtx): boolean {
  const { store, parts, line, p, getPoke } = ctx;
  const attacker = getPoke(parts[2] ?? '');
  const rawMove = parts[3] ? parts[3] : 'Movimiento';
  const cleanMoveId = requirePokemonMoveId(toID(rawMove));
  const moveData = pokemonDataProvider.getMoveData(cleanMoveId);
  const translatedName = moveData ? moveData.name : rawMove;
  if (attacker) {
    if (!attacker.volatileCounters) attacker.volatileCounters = {};
    attacker.volatileCounters['twoturnmove'] = 1;
    const prepareMoveObj: Move = {
      id: cleanMoveId,
      name: translatedName,
      pp: 0,
      maxPP: 0,
      type: 'normal',
      cat: 'physical',
      priority: 0,
      power: undefined,
      acc: undefined,
      effect: undefined,
      target: undefined
    };
    attacker.lastMove = prepareMoveObj;
    if (!line.includes('[silent]')) {
      const style = attacker === p ? 'log-player' : 'log-enemy';
      store.addLog(`¡${attacker.name} está cargando ${translatedName}!`, style, attacker);
    }
  }
  return true;
}

function handleCureStatusAllToken(ctx: SBCtx): boolean {
  const { store } = ctx;
  if (store.activeBattle.value) {
    const battle = store.activeBattle.value;
    if (battle.playerTeam)
      battle.playerTeam.forEach((mon: Pokemon | null) => {
        if (mon) mon.status = '';
      });
    if (battle.enemyTeam)
      battle.enemyTeam.forEach((mon: Pokemon | null) => {
        if (mon) mon.status = '';
      });
  }
  store.addLog(
    '¡Todos los Pokémon del equipo fueron curados de sus problemas de estado!',
    'log-info'
  );
  return true;
}

function handleSetHpToken(ctx: SBCtx): boolean {
  const { store, parts, getPoke } = ctx;
  const target = getPoke(parts[2] || '');
  const hpString = parts[3] || '';
  if (target && hpString) {
    target.hp = parseShowdownHp(hpString, target.maxHp);
    syncCombatantToTeam(store, target);
  }
  return true;
}

function handlePlayerToken(ctx: SBCtx): boolean {
  const { store, parts } = ctx;
  const sideId = parts[2];
  const name = parts[3];
  if (sideId && name && store.activeBattle.value) {
    if (!store.activeBattle.value.playerNames) {
      store.activeBattle.value.playerNames = {};
    }
    store.activeBattle.value.playerNames[name.trim()] = sideId === 'p1' ? 'player' : 'enemy';
  }
  return true;
}

export const WINNER_LOG_SOURCES = ['player', 'enemy_trainer'] as const;
type WinnerLogSource = (typeof WINNER_LOG_SOURCES)[number];

function handleWinTieToken(ctx: SBCtx): boolean {
  const { store, type, parts } = ctx;
  const winnerName = (parts[2] || 'Entrenador').trim();
  let source: WinnerLogSource = 'enemy_trainer';
  let winnerResult: BattleWinnerResult | undefined;
  if (type === 'tie') {
    winnerResult = 'tie';
  } else {
    const playerNames = store.activeBattle.value?.playerNames || {};
    const names = winnerName.split(/\s*&\s*/).map((name) => name.trim());
    const hasPlayerNames = Object.keys(playerNames).length > 0;
    const localTrainerName = store.gs?.state?.trainer?.trim();
    const isPlayerWin =
      names.some((name) => playerNames[name] === 'player') ||
      (!hasPlayerNames && (localTrainerName ? names.includes(localTrainerName) : false)) ||
      winnerName === 'Player' ||
      winnerName === 'p1';
    const isEnemyWin =
      names.some((name) => playerNames[name] === 'enemy') ||
      winnerName === 'Enemy' ||
      winnerName === 'p2' ||
      winnerName === 'Wild';

    if (isPlayerWin) {
      source = 'player';
      winnerResult = 'player';
    } else if (isEnemyWin || hasPlayerNames) {
      source = 'enemy_trainer';
      winnerResult = 'enemy';
    }
  }
  if (store.activeBattle.value) {
    store.activeBattle.value.over = true;
    if (winnerResult !== undefined) {
      store.activeBattle.value.winnerResult = winnerResult;
    }
  }
  const msg =
    type === 'tie'
      ? '¡El combate ha terminado en empate!'
      : `¡El combate ha terminado! Ganador: ${winnerName}`;
  store.addLog(msg, 'log-info', source);
  return true;
}

const CORE_EVENT_DISPATCHER: Record<DisplayText, (ctx: SBCtx) => Promise<boolean> | boolean> = {
  // open-record: Showdown core protocol event dispatch table
  move: handleMoveToken,
  '-prepare': handlePrepareToken,
  '-damage': handleDamageToken,
  '-heal': handleHealToken,
  faint: handleFaintToken,
  '-status': handleStatusToken,
  '-curestatus': handleCureStatusToken,
  '-curestatusall': handleCureStatusAllToken,
  '-sethp': handleSetHpToken,
  player: handlePlayerToken,
  win: handleWinTieToken,
  tie: handleWinTieToken,
  gen: () => true,
  queue: () => true,
  teampreview: () => true,
  start: () => true,
  poke: () => true,
  clearpoke: () => true
};

const IGNORED_ENEMY_LOG_TOKENS = [
  'move',
  '-damage',
  '-heal',
  '-status',
  '-curestatus',
  '-sethp',
  'faint'
] as const;
type IgnoredEnemyLogToken = (typeof IGNORED_ENEMY_LOG_TOKENS)[number];

const IGNORED_ENEMY_LOG_TYPES: ReadonlySet<IgnoredEnemyLogToken> = new Set(
  IGNORED_ENEMY_LOG_TOKENS
);

/**
 * Dispatches core combat events (move, damage, heal, faint, status, etc.) via Strategy Action Map.
 */
export async function handleCoreEvents(ctx: SBCtx): Promise<boolean> {
  const { store, type } = ctx;

  if (store.activeBattle.value && Reflect.get(store.activeBattle.value, 'ignoreEnemyLogs')) {
    if (IGNORED_ENEMY_LOG_TYPES.has(type as IgnoredEnemyLogToken)) {
      return true;
    }
  }

  const handler = CORE_EVENT_DISPATCHER[type];
  if (handler) {
    return await handler(ctx);
  }
  return false;
}
