import { buildDefaultGateContext } from '../../logic/adventure/routeGateEvaluator.ts';
import { DEFAULT_SANDBOX_INVENTORY } from '../../types/adventure/adventurePlayerAdapter.ts';
import type { AdventureInventoryState } from '../../types/adventure/continentAdventureTypes.ts';
import type { AdventureGateContext } from '../../types/adventure/routeGateTypes.ts';

export const EMPTY_INVENTORY: Readonly<AdventureInventoryState> = {
  ...DEFAULT_SANDBOX_INVENTORY,
  Bicicleta: false
};

export function makeGateContext(
  overrides: Partial<AdventureGateContext> = {}
): AdventureGateContext {
  return {
    ...buildDefaultGateContext({ ...EMPTY_INVENTORY }),
    ...overrides
  };
}
