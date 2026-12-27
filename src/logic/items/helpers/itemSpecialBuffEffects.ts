import type { ItemId } from '@/data/inventory/items';
import { MAX_POKEMON_LEVEL } from '@/data/system/constants';
import { MIN_VIGOR_VAL, SINGLE_VIGOR_RESTORE, SINGLE_LEVEL_GAIN } from '@/logic/constants/items';
import { canRestorePokemonVigor, getMaxVigor, getVigor } from '@/logic/pokemon/pokemonVigorHelper';
import { getServerInstant } from '@/logic/utils/timeUtils';
import type { ItemEffectResult } from '@/types/inventory/items';
import type { Pokemon } from '@/types/pokemon/pokemon';

import { buildItemResult } from './itemEffectResultHelper.ts';

const pokeEffect = (fn: (p: Pokemon) => ItemEffectResult) => (p: unknown) => fn(p as Pokemon);

function applyVigorRestoreEffect(p: Pokemon, restoreFull: boolean): ItemEffectResult {
  const maxVigor = getMaxVigor(p);
  if (p.isAncestral || maxVigor <= MIN_VIGOR_VAL) {
    return buildItemResult(false, 'Este Pokémon no puede recuperar vigor.');
  }
  if (!canRestorePokemonVigor(p)) {
    return buildItemResult(false, 'Vigor al máximo.');
  }
  const currentVigor = getVigor(p);
  p.vigor = restoreFull ? maxVigor : Math.min(maxVigor, currentVigor + SINGLE_VIGOR_RESTORE);
  if (p.inDaycare && currentVigor === MIN_VIGOR_VAL && p.vigor > MIN_VIGOR_VAL) {
    p.daycareDepositedAt = getServerInstant().toString();
  }
  return buildItemResult(
    true,
    restoreFull
      ? `recuperó todo su vigor (${p.vigor}/${maxVigor})`
      : `recuperó ${SINGLE_VIGOR_RESTORE} de vigor (${p.vigor}/${maxVigor})`
  );
}

export const ITEM_SPECIAL_BUFF_EFFECTS: Partial<Record<ItemId, (p: unknown) => ItemEffectResult>> =
  {
    rarecandy: pokeEffect((p) => {
      if (p.level >= MAX_POKEMON_LEVEL) return buildItemResult(false, 'Ya tiene el nivel máximo.');
      p.exp = p.expNeeded;
      return buildItemResult(true, `subió al nivel ${p.level + SINGLE_LEVEL_GAIN}`, {
        resType: 'levelup'
      });
    }),
    vigorcandy: pokeEffect((p) => applyVigorRestoreEffect(p, false)),
    vigorrestorer: pokeEffect((p) => applyVigorRestoreEffect(p, true)),
    moverelearner: pokeEffect((_p) =>
      buildItemResult(true, 'abriendo menú de movimientos', {
        resType: 'relearner',
        isDeferred: true
      })
    ),
    naturepatch: pokeEffect((_p) =>
      buildItemResult(true, 'iniciando cambio de naturaleza', {
        resType: 'nature_patch',
        isDeferred: true
      })
    ),
    abilitypill: pokeEffect((_p) =>
      buildItemResult(true, 'iniciando cambio de habilidad', {
        resType: 'ability_pill',
        isDeferred: true
      })
    ),
    ppup: pokeEffect((_p) =>
      buildItemResult(true, 'selecciona un movimiento para mejorar', {
        resType: 'pp_up',
        isDeferred: true
      })
    ),
    ppmax: pokeEffect((_p) =>
      buildItemResult(true, 'selecciona un movimiento para maximizar sus PP', {
        resType: 'ppmax',
        isDeferred: true
      })
    )
  };
