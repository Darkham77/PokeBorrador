import type { PokemonType } from '@/data/battle/types';
import type { ItemId } from '@/data/inventory/itemIds';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import type { SoundDispatchType } from '@/logic/audio/soundDispatchMap';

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

export interface EggHatchedPayload {
  readonly speciesId: PokemonSpeciesId;
  readonly isShiny: boolean;
}

export interface ItemBoughtPayload {
  readonly itemId: ItemId;
  readonly qty: number;
  readonly totalCost: number;
  readonly currency: 'money' | 'bc' | 'war';
}

export interface MinigameCompletedPayload {
  readonly minigameId: MinigameId;
  readonly success: boolean;
  readonly score?: number;
}

export interface MinigameActionPayload {
  readonly minigameId: MinigameId;
  readonly action: string;
}

export interface GameBusEventMap {
  readonly PLAY_SOUND: SoundDispatchType;
  readonly CATCH_SUCCESS: { readonly side: 'enemy' };
  readonly CATCH_BREAK: { readonly side: 'enemy' };
  readonly PLAY_RELEASE_ENERGY: { readonly side: 'enemy' };
  readonly BATTLE_ENDED: BattleEndedPayload;
  readonly POKEMON_CAUGHT: PokemonCaughtPayload;
  readonly EGG_HATCHED: EggHatchedPayload;
  readonly ITEM_BOUGHT: ItemBoughtPayload;
  readonly MINIGAME_COMPLETED: MinigameCompletedPayload;
  readonly MINIGAME_ACTION: MinigameActionPayload;
  readonly AUTH_LOGOUT: undefined;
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
