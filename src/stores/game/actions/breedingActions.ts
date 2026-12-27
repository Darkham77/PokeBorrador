import { buildHatchedPokemon } from '@/logic/breeding/eggFactory.ts';
import { CLASS_BONUS_MIN_LEVEL, CRIADOR_VIGOR_RESTORE_CHANCE } from '@/logic/constants/gameplay';
import { gameBus } from '@/logic/events/gameBus.ts';
import type { Pokemon, PokemonEgg, PokemonStorageLocation } from '@/types/pokemon/pokemon';
import type { GameState } from '@/types/system/game';

export interface UseBreedingActionsReturn {
  readonly executeHatch: (egg: PokemonEgg, prebuiltPokemon?: Pokemon) => Promise<Pokemon>;
}

export function useBreedingActions(
  state: GameState,
  scheduleSave: (delayMs?: number, forceRemote?: boolean) => void,
  addPokemon: (
    pokemon: Pokemon,
    options?: { notify: boolean }
  ) => { success: boolean; target: PokemonStorageLocation | null }
): UseBreedingActionsReturn {
  async function executeHatch(egg: PokemonEgg, prebuiltPokemon?: Pokemon): Promise<Pokemon> {
    const isDebugMode =
      Boolean(globalThis.__VITE_DEBUG__) || Boolean(globalThis.location?.search?.includes('debug'));
    const p = prebuiltPokemon ?? buildHatchedPokemon(egg, isDebugMode);

    state.eggs = state.eggs.filter((e) => e.uid !== egg.uid);
    addPokemon(p, { notify: false });
    gameBus.emit('EGG_HATCHED', { speciesId: p.id, isShiny: Boolean(p.isShiny) });

    // Criador (Nv. 5+): Eclosión Vigor (15% chance to restore vigor to a daycare parent)
    if (
      state.playerClass === 'criador' &&
      (state.classLevel ?? 1) >= CLASS_BONUS_MIN_LEVEL.criador.vigorRecovery &&
      Math.random() < CRIADOR_VIGOR_RESTORE_CHANCE
    ) {
      gameBus.emit('CRIADOR_ECLOSION_VIGOR');
    }

    scheduleSave();
    return p;
  }

  return { executeHatch };
}
