import type { ItemId } from '@/data/inventory/items';
import {
  LEAGUE_CHALLENGER_IDS,
  TITLE_DEFENSE_CHALLENGER_IDS,
  type LeagueChallenger,
  type LeagueChallengerId,
  type LeagueMutatorId,
  type TitleDefenseChallengerId
} from '@/types/league/league';
import type { WeatherId } from '@/logic/weather/weatherRegistry';

export const LEAGUE_FIRST_CLEAR_MONEY = 25_000 as const;
export const LEAGUE_FIRST_CLEAR_BC = 300 as const;
export const LEAGUE_REMATCH_MONEY = 35_000 as const;
export const LEAGUE_REMATCH_BC = 500 as const;
export const LEAGUE_FREE_MODE_BC = 40 as const;
export const LEAGUE_DRAFT_ENTRY_FEE = 5_000 as const;
export const LEAGUE_TRAINER_WEEKLY_REP_BONUS = 15 as const;
export const LEAGUE_WEEKLY_TICKET_DROP_CHANCE = 0.04 as const;
export const LEAGUE_MUTATOR_MAX_BONUS = 0.5 as const;
export const LEAGUE_REQUIRED_BADGES = 8 as const;
export const LEAGUE_GHOST_CHALLENGER_CHANCE = 0.35 as const;
export const LEAGUE_DRAFT_LEVEL = 75 as const;

export const LEAGUE_RARE_TICKET_IDS = [
  'ticketshiny',
  'ticketmewtwo',
  'ticketarticuno'
] as const satisfies readonly ItemId[];

export const LEAGUE_MUTATOR_CONFIGS: Readonly<
  Record<
    LeagueMutatorId,
    {
      readonly id: LeagueMutatorId;
      readonly label: string;
      readonly description: string;
      readonly bcBonusRatio: number;
    }
  >
> = Object.freeze({
  no_items: {
    id: 'no_items',
    label: 'Sin Mochila',
    description: 'Bloquea el uso de objetos de mochila durante el combate.',
    bcBonusRatio: 0.15
  },
  monotype: {
    id: 'monotype',
    label: 'Monotype',
    description: 'Todos los Pokémon de tu equipo deben compartir al menos 1 tipo.',
    bcBonusRatio: 0.15
  },
  permadeath_run: {
    id: 'permadeath_run',
    label: 'Muerte Súbita',
    description: 'Los Pokémon debilitados quedan bloqueados hasta terminar la corrida.',
    bcBonusRatio: 0.15
  },
  room_weather: {
    id: 'room_weather',
    label: 'Clima de Sala',
    description: 'Cada sala impone su clima elemental permanente.',
    bcBonusRatio: 0.1
  }
});

export const LEAGUE_ROOM_WEATHERS: readonly WeatherId[] = [
  'hail',
  'sandstorm',
  'fog',
  'rain',
  'sun'
] as const;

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

const TITLE_DEFENSE_CHALLENGERS: readonly LeagueChallenger[] = [
  {
    id: 'blue_rematch',
    name: 'Azul',
    title: 'Retador al Trono',
    specialty: 'Balanceado',
    spriteId: 'blue-gen3champion',
    introLine: '¡Volví para reclamar mi título en la Meseta Añil!',
    winLine: 'Todavía seguís un paso adelante. ¡Gran defensa!',
    initialTeam: POKEMON_LEAGUE_CHALLENGERS[4]!.rematchTeam,
    rematchTeam: POKEMON_LEAGUE_CHALLENGERS[4]!.rematchTeam
  },
  {
    id: 'oak',
    name: 'Prof. Oak',
    title: 'Leyenda de Kanto',
    specialty: 'Maestro Veterano',
    spriteId: 'oak',
    introLine: '¡Veamos cuánto crecieron tus Pokémon desde aquel día en Pueblo Paleta!',
    winLine: '¡Magnífico! Mi nieto tenía razón al respetarte tanto.',
    initialTeam: [
      { speciesId: 'tauros', level: 80, heldItem: 'choiceband' },
      { speciesId: 'exeggutor', level: 80, heldItem: 'leftovers' },
      { speciesId: 'arcanine', level: 81, heldItem: 'lifeorb' },
      { speciesId: 'gyarados', level: 82, heldItem: 'sitrusberry' },
      { speciesId: 'alakazam', level: 83, heldItem: 'focussash' },
      { speciesId: 'dragonite', level: 85, heldItem: 'leftovers' }
    ],
    rematchTeam: [
      { speciesId: 'tauros', level: 80, heldItem: 'choiceband' },
      { speciesId: 'exeggutor', level: 80, heldItem: 'leftovers' },
      { speciesId: 'arcanine', level: 81, heldItem: 'lifeorb' },
      { speciesId: 'gyarados', level: 82, heldItem: 'sitrusberry' },
      { speciesId: 'alakazam', level: 83, heldItem: 'focussash' },
      { speciesId: 'dragonite', level: 85, heldItem: 'leftovers' }
    ]
  },
  {
    id: 'giovanni',
    name: 'Giovanni',
    title: 'Ex-Líder de Ciudad Verde',
    specialty: 'Tierra',
    spriteId: 'giovanni-gen3',
    introLine: 'El poder absoluto no entiende de títulos. ¡Defendé tu trono!',
    winLine: 'Acepto la derrota. Tu disciplina supera cualquier ambición.',
    initialTeam: [
      { speciesId: 'dugtrio', level: 79, heldItem: 'focussash' },
      { speciesId: 'nidoqueen', level: 80, heldItem: 'leftovers' },
      { speciesId: 'nidoking', level: 81, heldItem: 'lifeorb' },
      { speciesId: 'kangaskhan', level: 82, heldItem: 'sitrusberry' },
      { speciesId: 'rhydon', level: 83, heldItem: 'leftovers' },
      { speciesId: 'machamp', level: 85, heldItem: 'choiceband' }
    ],
    rematchTeam: [
      { speciesId: 'dugtrio', level: 79, heldItem: 'focussash' },
      { speciesId: 'nidoqueen', level: 80, heldItem: 'leftovers' },
      { speciesId: 'nidoking', level: 81, heldItem: 'lifeorb' },
      { speciesId: 'kangaskhan', level: 82, heldItem: 'sitrusberry' },
      { speciesId: 'rhydon', level: 83, heldItem: 'leftovers' },
      { speciesId: 'machamp', level: 85, heldItem: 'choiceband' }
    ]
  },
  {
    id: 'sabrina_ascended',
    name: 'Sabrina',
    title: 'Aspirante Psíquica',
    specialty: 'Psíquico',
    spriteId: 'sabrina-gen3',
    introLine: 'Vi en mis visiones que hoy defenderías la corona. ¿Podrás cambiar el futuro?',
    winLine: 'Tus vínculos rompieron todas mis predicciones.',
    initialTeam: [
      { speciesId: 'mrmime', level: 78, heldItem: 'lightclay' },
      { speciesId: 'hypno', level: 79, heldItem: 'leftovers' },
      { speciesId: 'jynx', level: 80, heldItem: 'focussash' },
      { speciesId: 'slowbro', level: 81, heldItem: 'leftovers' },
      { speciesId: 'starmie', level: 82, heldItem: 'lifeorb' },
      { speciesId: 'alakazam', level: 84, heldItem: 'focussash' }
    ],
    rematchTeam: [
      { speciesId: 'mrmime', level: 78, heldItem: 'lightclay' },
      { speciesId: 'hypno', level: 79, heldItem: 'leftovers' },
      { speciesId: 'jynx', level: 80, heldItem: 'focussash' },
      { speciesId: 'slowbro', level: 81, heldItem: 'leftovers' },
      { speciesId: 'starmie', level: 82, heldItem: 'lifeorb' },
      { speciesId: 'alakazam', level: 84, heldItem: 'focussash' }
    ]
  },
  {
    id: 'blaine_ascended',
    name: 'Blaine',
    title: 'Aspirante Ígneo',
    specialty: 'Fuego',
    spriteId: 'blaine-gen3',
    introLine: '¡Ja! ¡Traje la temperatura de Isla Canela hasta la Meseta Añil!',
    winLine: '¡Qué combate ardiente! Sos un digno Campeón.',
    initialTeam: [
      { speciesId: 'ninetales', level: 79, heldItem: 'leftovers' },
      { speciesId: 'rapidash', level: 79, heldItem: 'lifeorb' },
      { speciesId: 'flareon', level: 80, heldItem: 'sitrusberry' },
      { speciesId: 'magmar', level: 81, heldItem: 'focussash' },
      { speciesId: 'charizard', level: 83, heldItem: 'lifeorb' },
      { speciesId: 'arcanine', level: 84, heldItem: 'choiceband' }
    ],
    rematchTeam: [
      { speciesId: 'ninetales', level: 79, heldItem: 'leftovers' },
      { speciesId: 'rapidash', level: 79, heldItem: 'lifeorb' },
      { speciesId: 'flareon', level: 80, heldItem: 'sitrusberry' },
      { speciesId: 'magmar', level: 81, heldItem: 'focussash' },
      { speciesId: 'charizard', level: 83, heldItem: 'lifeorb' },
      { speciesId: 'arcanine', level: 84, heldItem: 'choiceband' }
    ]
  }
] as const;

const LEAGUE_CHALLENGERS_BY_ID: Readonly<Record<LeagueChallengerId, LeagueChallenger>> =
  Object.fromEntries(POKEMON_LEAGUE_CHALLENGERS.map((c) => [c.id, c])) as Record<
    LeagueChallengerId,
    LeagueChallenger
  >;

const TITLE_DEFENSE_BY_ID: Readonly<Record<TitleDefenseChallengerId, LeagueChallenger>> =
  Object.fromEntries(TITLE_DEFENSE_CHALLENGERS.map((c) => [c.id, c])) as Record<
    TitleDefenseChallengerId,
    LeagueChallenger
  >;

export function getLeagueChallengerByRoom(roomIndex: number): LeagueChallenger {
  const id = LEAGUE_CHALLENGER_IDS[Math.max(0, Math.min(4, roomIndex))] ?? 'lorelei';
  return LEAGUE_CHALLENGERS_BY_ID[id];
}

export function getTitleDefenseChallengerById(id: TitleDefenseChallengerId): LeagueChallenger {
  return TITLE_DEFENSE_BY_ID[id];
}

export function pickRandomTitleDefenseId(roll = Math.random()): TitleDefenseChallengerId {
  const safeRoll = Math.min(0.9999999, Math.max(0, roll));
  const idx = Math.floor(safeRoll * TITLE_DEFENSE_CHALLENGER_IDS.length);
  return TITLE_DEFENSE_CHALLENGER_IDS[idx] ?? 'blue_rematch';
}
