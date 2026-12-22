import { ref } from 'vue';

export interface CroquisDebugBridge {
  readonly openDebug: () => void;
  readonly openInventory: () => void;
}

let activeBridge: CroquisDebugBridge | null = null;

/** Reactive counter incremented when the player chooses "Dejar de cazar" from battle finish overlay. */
export const kantoStopHuntSignal = ref(0);

export function requestStopKantoHunt(): void {
  kantoStopHuntSignal.value += 1;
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
