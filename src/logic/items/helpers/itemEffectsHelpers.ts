import type { DisplayText } from '@francogp/auditor';

import type { ItemEffectResult } from '@/types/inventory/items';
import type { Pokemon } from '@/types/pokemon/pokemon';

import { TM_COMPAT, GAME_TMS_BY_ID, isTmId, type TMData } from '../../../data/pokemon/pokedex.ts';
import { canLearnMove } from '../../pokemon/pokemonLearnset.ts';
import { getHmItemDefinition } from './hmItems.ts';

/**
 * Resolves TM/HM learning availability and dynamic item effect.
 * HMs (`hm01`–`hm05`) are checked against the canonical evolutionary learnset
 * via `canLearnMove` and are never consumed upon use.
 */
export const getDynamicItemEffect = (itemName: string, p: Pokemon): ItemEffectResult | null => {
  const hmDef = getHmItemDefinition(itemName);
  if (hmDef) {
    if (!canLearnMove(p.id, hmDef.moveId)) {
      return { success: false, message: 'Incompatible.' };
    }
    if (p.moves.some((m) => m && m.id === hmDef.moveId)) {
      return { success: false, message: 'Ya conoce este movimiento.' };
    }
    return {
      success: true,
      message: `aprenderá ${hmDef.labelEs}`,
      deferred: true,
      resultType: 'learn_move',
      moveName: hmDef.moveId
    };
  }

  const tmMatch = itemName.match(/([Tt][Mm]|[Mm][Tt])(\d+)/);
  if (tmMatch) {
    const tmId = `TM${tmMatch[2]}`;
    const species = p.id;
    const compatList = (TM_COMPAT as Record<DisplayText, readonly string[]>)[species] || []; // open-record: Generic key-value data dictionary container
    if (!compatList.includes(tmId)) {
      return { success: false, message: 'Incompatible.' };
    }
    const tmData: TMData | undefined = isTmId(tmId) ? GAME_TMS_BY_ID[tmId] : undefined;
    if (!tmData) return { success: false, message: 'MT inválida.' };

    // Check if pokemon already knows the move
    if (p.moves.some((m) => m && m.name === tmData.name)) {
      return { success: false, message: 'Ya conoce este movimiento.' };
    }

    return {
      success: true,
      message: `aprenderá ${tmData.name}`,
      deferred: true,
      resultType: 'learn_move',
      moveName: tmData.moveId
    };
  }
  return null;
};
