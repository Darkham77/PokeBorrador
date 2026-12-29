import type { PokemonType } from '@/data/battle/types';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';

const BATTLE_OPPONENT_KINDS = ['wild', 'trainer', 'gym', 'pvp', 'war_defender', 'league'] as const;
export type BattleOpponentKind = (typeof BATTLE_OPPONENT_KINDS)[number];

const MINIGAME_IDS = ['fishing', 'archaeology', 'voltorb_flip', 'safari'] as const;
export type MinigameId = (typeof MINIGAME_IDS)[number];

export interface BattleEndedPayload {
  readonly result: 'win' | 'loss';
  readonly opponentType: BattleOpponentKind;
  readonly enemySpecies: PokemonSpeciesId;
  readonly isSuperEffective: boolean;
  readonly moneyAwarded: number;
}

export interface PokemonCaughtPayload {
  readonly speciesId: PokemonSpeciesId;
  readonly level: number;
  readonly types: readonly PokemonType[];
  readonly isShiny: boolean;
}

export interface MinigameCompletedPayload {
  readonly minigameId: MinigameId;
  readonly success: boolean;
  readonly score?: number;
}

/**
 * gameBus.ts
 * A simple global event bus to decouple logic from visual components.
 * Replaces the old PhaserBridge to remove all engine dependencies.
 */
class GameBus extends EventTarget {
  public emit(event: string, detail: unknown = {}): void {
    this.dispatchEvent(new CustomEvent(event, { detail }));
  }

  public on(event: string, callback: EventListenerOrEventListenerObject): void {
    this.addEventListener(event, callback);
  }

  public off(event: string, callback: EventListenerOrEventListenerObject): void {
    this.removeEventListener(event, callback);
  }

  // Compatibility method for the old bridge
  public sendCommand(_scene: string, command: string, payload: unknown): void {
    this.emit(command, payload);
  }
}

export const gameBus = new GameBus();
