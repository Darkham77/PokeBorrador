export interface CroquisDebugBridge {
  readonly openDebug: () => void;
  readonly openInventory: () => void;
}

let activeBridge: CroquisDebugBridge | null = null;

export function registerCroquisDebugBridge(bridge: CroquisDebugBridge): void {
  activeBridge = bridge;
}

export function clearCroquisDebugBridge(): void {
  activeBridge = null;
}

export function getCroquisDebugBridge(): CroquisDebugBridge | null {
  return activeBridge;
}
