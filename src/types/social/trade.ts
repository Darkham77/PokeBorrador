import type { Pokemon } from '@/types/pokemon/pokemon';

export interface TradePartnerPokemonDto {
  readonly team: readonly Pokemon[];
  readonly box: readonly Pokemon[];
  readonly canRequestFromTeam?: boolean;
}
