import { reactive, ref } from 'vue';

import type { StaticEncounterId } from '@/types/world/adventure';

export type KantoBattleActivityContext = 'hunt' | 'fishing' | 'transit';
export type KantoBattleSurface = 'grass' | 'water' | 'fishing';

export interface KantoTuningState {
  walkSpeedPx: number;
  bikeSpeedPx: number;
  surfSpeedPx: number;
  flySpeedPx: number;
  transitEncounterPct: number;
  poiHuntGrassPct: number;
  poiHuntSurfPct: number;
  poiFishingPct: number;
  eggHatchSpeedPct: number;
}

const DEFAULT_KANTO_TUNING: Readonly<KantoTuningState> = {
  walkSpeedPx: 340,
  bikeSpeedPx: 620,
  surfSpeedPx: 360,
  flySpeedPx: 1600,
  transitEncounterPct: 25,
  poiHuntGrassPct: 20,
  poiHuntSurfPct: 20,
  poiFishingPct: 10,
  eggHatchSpeedPct: 100
};

export const kantoTuning = reactive<KantoTuningState>({
  ...DEFAULT_KANTO_TUNING
});

export function resetKantoTuning(): void {
  Object.assign(kantoTuning, DEFAULT_KANTO_TUNING);
}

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

/** Surface of the active Kanto 2D encounter (drives pure-water battle background for fishing/surf). */
export const kantoBattleSurface = ref<KantoBattleSurface>('grass');

/** Static overworld encounter ID currently in battle (e.g. `snorlax_r12`, `snorlax_r16`). */
export const activeStaticEncounterId = ref<StaticEncounterId | null>(null);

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
