import { ref } from 'vue';

export type KantoBattleActivityContext = 'hunt' | 'fishing' | 'transit';

export interface CroquisDebugBridge {
  readonly openDebug: () => void;
  readonly openInventory: () => void;
}

let activeBridge: CroquisDebugBridge | null = null;

/** Reactive counter incremented when the player chooses "Dejar de cazar" from battle finish overlay. */
export const kantoStopHuntSignal = ref(0);

/** Reactive counter incremented when the player chooses "Cancelar viaje" from battle finish overlay. */
export const kantoCancelTravelSignal = ref(0);

/** Current Kanto 2D activity that triggered the active battle (determines finish overlay labels). */
export const kantoBattleContext = ref<KantoBattleActivityContext>('hunt');

export function requestStopKantoHunt(): void {
  kantoStopHuntSignal.value += 1;
}

export function requestCancelKantoTravel(): void {
  kantoCancelTravelSignal.value += 1;
}

export function registerCroquisDebugBridge(bridge: CroquisDebugBridge): void {
  activeBridge = bridge;
}

export function clearCroquisDebugBridge(): void {
  activeBridge = null;
}

export function getCroquisDebugBridge(): CroquisDebugBridge | null {
  return activeBridge;
}
