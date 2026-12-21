import type { ItemId } from '@/data/inventory/items';
import {
  LEAGUE_CHALLENGER_IDS,
  type LeagueChallenger,
  type LeagueChallengerId
} from '@/types/league/league';

export const LEAGUE_FIRST_CLEAR_MONEY = 25_000;
export const LEAGUE_FIRST_CLEAR_BC = 300;
export const LEAGUE_REMATCH_MONEY = 15_000;
export const LEAGUE_REMATCH_BC = 150;
export const LEAGUE_REQUIRED_BADGES = 8;

export const LEAGUE_SHOP_ITEM_IDS = [
  'ultraball',
  'hyperpotion',
  'maxpotion',
  'fullrestore',
  'fullheal',
  'revive',
  'ether'
] as const satisfies readonly ItemId[];

export const POKEMON_LEAGUE_CHALLENGERS: readonly LeagueChallenger[] = [
  {
    id: 'lorelei',
    name: 'Lorelei',
    title: 'Alto Mando #1',
    specialty: 'Hielo',
    spriteId: 'lorelei-gen3',
    introLine: 'Mis Pokémon de tipo Hielo te congelarán hasta los huesos.',
    winLine: '¡Impresionante! Tu equipo resistió el frío extremo.',
    initialTeam: [
      { speciesId: 'dewgong', level: 54 },
      { speciesId: 'cloyster', level: 53 },
      { speciesId: 'slowbro', level: 54 },
      { speciesId: 'jynx', level: 56 },
      { speciesId: 'lapras', level: 56 }
    ],
    rematchTeam: [
      { speciesId: 'dewgong', level: 76, heldItem: 'leftovers' },
      { speciesId: 'cloyster', level: 76, heldItem: 'focussash' },
      { speciesId: 'slowbro', level: 77, heldItem: 'leftovers' },
      { speciesId: 'jynx', level: 78, heldItem: 'lifeorb' },
      { speciesId: 'vaporeon', level: 78, heldItem: 'sitrusberry' },
      { speciesId: 'lapras', level: 80, heldItem: 'leftovers' }
    ]
  },
  {
    id: 'bruno',
    name: 'Bruno',
    title: 'Alto Mando #2',
    specialty: 'Lucha',
    spriteId: 'bruno-gen3',
    introLine: '¡Con nuestro entrenamiento extremo te aplastaremos sin piedad!',
    winLine: 'Tu fuerza y espíritu superan nuestro entrenamiento.',
    initialTeam: [
      { speciesId: 'onix', level: 53 },
      { speciesId: 'hitmonchan', level: 55 },
      { speciesId: 'hitmonlee', level: 55 },
      { speciesId: 'onix', level: 56 },
      { speciesId: 'machamp', level: 58 }
    ],
    rematchTeam: [
      { speciesId: 'primeape', level: 76, heldItem: 'choiceband' },
      { speciesId: 'hitmonchan', level: 77, heldItem: 'lifeorb' },
      { speciesId: 'hitmonlee', level: 77, heldItem: 'focussash' },
      { speciesId: 'poliwrath', level: 78, heldItem: 'sitrusberry' },
      { speciesId: 'golem', level: 78, heldItem: 'leftovers' },
      { speciesId: 'machamp', level: 81, heldItem: 'choiceband' }
    ]
  },
  {
    id: 'agatha',
    name: 'Agatha',
    title: 'Alto Mando #3',
    specialty: 'Fantasma',
    spriteId: 'agatha-gen3',
    introLine: '¡Veamos de qué estás hecho frente a las sombras de Kanto!',
    winLine: 'Tienes un verdadero don como entrenador.',
    initialTeam: [
      { speciesId: 'gengar', level: 56 },
      { speciesId: 'golbat', level: 56 },
      { speciesId: 'haunter', level: 55 },
      { speciesId: 'arbok', level: 58 },
      { speciesId: 'gengar', level: 60 }
    ],
    rematchTeam: [
      { speciesId: 'arbok', level: 77, heldItem: 'sitrusberry' },
      { speciesId: 'golbat', level: 77, heldItem: 'leftovers' },
      { speciesId: 'weezing', level: 78, heldItem: 'leftovers' },
      { speciesId: 'marowak', level: 79, heldItem: 'thickclub' },
      { speciesId: 'gengar', level: 80, heldItem: 'focussash' },
      { speciesId: 'gengar', level: 82, heldItem: 'lifeorb' }
    ]
  },
  {
    id: 'lance',
    name: 'Lance',
    title: 'Alto Mando #4',
    specialty: 'Dragón',
    spriteId: 'lance-gen3',
    introLine: 'Los dragones son prácticamente invencibles. ¡Preparate!',
    winLine: '¡Extraordinario! Te ganaste el derecho de enfrentar al Campeón.',
    initialTeam: [
      { speciesId: 'gyarados', level: 58 },
      { speciesId: 'dragonair', level: 56 },
      { speciesId: 'dragonair', level: 56 },
      { speciesId: 'aerodactyl', level: 60 },
      { speciesId: 'dragonite', level: 62 }
    ],
    rematchTeam: [
      { speciesId: 'gyarados', level: 78, heldItem: 'sitrusberry' },
      { speciesId: 'charizard', level: 79, heldItem: 'lifeorb' },
      { speciesId: 'dragonair', level: 79, heldItem: 'leftovers' },
      { speciesId: 'aerodactyl', level: 80, heldItem: 'focussash' },
      { speciesId: 'lapras', level: 80, heldItem: 'leftovers' },
      { speciesId: 'dragonite', level: 83, heldItem: 'choiceband' }
    ]
  },
  {
    id: 'champion',
    name: 'Azul',
    title: 'Campeón de Kanto',
    specialty: 'Balanceado',
    spriteId: 'blue-gen3champion',
    introLine: '¡Estaba esperando este momento! ¡Soy el entrenador más fuerte de Kanto!',
    winLine: '¡No puede ser! ¡Sos el nuevo Campeón de la Liga Pokémon!',
    initialTeam: [
      { speciesId: 'pidgeot', level: 61 },
      { speciesId: 'alakazam', level: 59 },
      { speciesId: 'rhydon', level: 61 },
      { speciesId: 'exeggutor', level: 63 },
      { speciesId: 'gyarados', level: 63 },
      { speciesId: 'charizard', level: 65 }
    ],
    rematchTeam: [
      { speciesId: 'pidgeot', level: 80, heldItem: 'lifeorb' },
      { speciesId: 'alakazam', level: 81, heldItem: 'focussash' },
      { speciesId: 'rhydon', level: 81, heldItem: 'leftovers' },
      { speciesId: 'arcanine', level: 82, heldItem: 'sitrusberry' },
      { speciesId: 'exeggutor', level: 82, heldItem: 'leftovers' },
      { speciesId: 'charizard', level: 85, heldItem: 'lifeorb' }
    ]
  }
] as const;

export const LEAGUE_CHALLENGERS_BY_ID: Readonly<Record<LeagueChallengerId, LeagueChallenger>> =
  Object.fromEntries(POKEMON_LEAGUE_CHALLENGERS.map((c) => [c.id, c])) as Record<
    LeagueChallengerId,
    LeagueChallenger
  >;

export function getLeagueChallengerByRoom(roomIndex: number): LeagueChallenger {
  const id = LEAGUE_CHALLENGER_IDS[Math.max(0, Math.min(4, roomIndex))] ?? 'lorelei';
  return LEAGUE_CHALLENGERS_BY_ID[id];
}
