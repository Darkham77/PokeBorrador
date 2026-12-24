/**
 * src/logic/battle/engine/showdownObedienceHook.ts
 *
 * Deterministic, idempotent `@pkmn/sim` BeforeMove hook enforcing badge-based
 * obedience on side `'p1'` for PvE battles (Gen V–IX style, 0 PP deducted).
 */

import type { ActiveMove, Battle, Pokemon as SimPokemon } from '@pkmn/sim';

import { evaluateObedience, getLoafingMessage } from '../../pokemon/levelCapEngine.ts';

const EXEMPT_OBEDIENCE_VOLATILES = [
  'lockedmove',
  'twoturnmove',
  'rollout',
  'iceball',
  'bide',
  'uproar'
] as const;

const installedBattles = new WeakSet<Battle>();

function isMoveExemptFromObedience(pokemon: SimPokemon, move: ActiveMove): boolean {
  if (move.isExternal) return true;
  if (pokemon.getLockedMove()) return true;
  for (const volatileId of EXEMPT_OBEDIENCE_VOLATILES) {
    if (pokemon.volatiles[volatileId]) return true;
  }
  return false;
}

/**
 * Installs a deterministic, idempotent `BeforeMove` obedience hook on `battle` for side `'p1'`
 * when `obedienceCap < 100`.
 *
 * Uses priority `0` so it executes AFTER native status handlers (`slp: 10`, `frz: 10`,
 * `flinch: 8`, `confusion: 3`, `par: 1`), while still intercepting `snore`/`sleeptalk`
 * (`move.sleepUsable === true`).
 */
export function installObedienceHook(battle: Battle, obedienceCap: number | undefined): void {
  if (obedienceCap === undefined) return;
  if (!Number.isFinite(obedienceCap) || obedienceCap < 0) {
    throw new Error(`[ObedienceHook] Invalid obedienceCap: ${String(obedienceCap)}`);
  }
  if (obedienceCap >= 100) return;
  if (installedBattles.has(battle)) return;
  installedBattles.add(battle);

  const onBeforeMove = (
    pokemon: SimPokemon,
    _target: SimPokemon,
    move: ActiveMove
  ): boolean | undefined => {
    if (!pokemon || pokemon.side.id !== 'p1' || !move) return;
    if (isMoveExemptFromObedience(pokemon, move)) return;

    // In Poké Vicio's Showdown worker, `pokemon.name` holds a short UID prefix for slot matching.
    const pokemonName = pokemon.species.name;
    const isSleepingUsingSleepMove = pokemon.status === 'slp' && Boolean(move.sleepUsable);

    const evaluation = evaluateObedience({
      pokemonName,
      pokemonLevel: pokemon.level,
      obedienceCap,
      isSleepingUsingSleepMove,
      nextRoll: () => battle.prng.random()
    });

    if (evaluation.status === 'obey') return;

    if (evaluation.behavior === 'fell_asleep') {
      const slept = !pokemon.status && pokemon.setStatus('slp', pokemon);
      if (slept) {
        battle.add('-message', evaluation.message);
      } else {
        const fallback = getLoafingMessage(pokemonName, battle.prng.random());
        battle.add('-message', fallback.message);
      }
      return false;
    }

    if (evaluation.behavior === 'hurt_self_in_confusion') {
      battle.add('-message', evaluation.message);
      battle.activeTarget = pokemon;
      const damage = battle.actions.getConfusionDamage(pokemon, 40);
      battle.damage(damage, pokemon, pokemon, battle.dex.conditions.get('confused'));
      return false;
    }

    battle.add('-message', evaluation.message);
    return false;
  };

  // `@pkmn/sim`'s runtime `onEvent(eventid, format, priority, callback)` accepts a numeric
  // priority and callback even though its generated `.d.ts` types `...rest` as `AnyObject[]`.
  const onEventFn = Reflect.get(battle, 'onEvent') as (...args: unknown[]) => void;
  Reflect.apply(onEventFn, battle, ['BeforeMove', battle.format, 0, onBeforeMove]);
}
