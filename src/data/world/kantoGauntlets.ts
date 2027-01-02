import type { ItemId } from '@/data/inventory/items';
import type { NpcSpriteId } from '@/data/pokemon/npcSpriteCatalog';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import type { MapRouteId } from '@/data/world/map-assets';
import {
  GAUNTLET_IDS,
  type AdventureHmId,
  type AdventureNodeId,
  type GauntletId,
  type KantoKeyItemId,
  type KantoStoryFlagId
} from '@/types/world/adventure';

export { GAUNTLET_IDS, type GauntletId };

const GAUNTLET_FLOOR_KINDS = ['trainer', 'wild_boss'] as const;
export type GauntletFloorKind = (typeof GAUNTLET_FLOOR_KINDS)[number];

export interface GauntletPokemonSpec {
  readonly speciesId: PokemonSpeciesId;
  readonly level: number;
}

export interface GauntletFloorDefinition {
  readonly floorNumber: number;
  readonly kind: GauntletFloorKind;
  readonly title: string;
  readonly trainerName: string;
  readonly spriteId?: NpcSpriteId;
  readonly quote: string;
  readonly uncatchable?: boolean;
  readonly team: readonly GauntletPokemonSpec[];
}

export interface GauntletRewardItem {
  readonly itemId: ItemId;
  readonly quantity: number;
}

export interface GauntletRewardDefinition {
  readonly money: number;
  readonly items: readonly GauntletRewardItem[];
  readonly hms?: readonly AdventureHmId[];
  readonly keyItems?: readonly KantoKeyItemId[];
  readonly storyFlags?: readonly KantoStoryFlagId[];
}

export interface GauntletRequirements {
  readonly hms?: readonly AdventureHmId[];
  readonly keyItems?: readonly KantoKeyItemId[];
  readonly storyFlags?: readonly KantoStoryFlagId[];
  readonly requiredChampionTitle?: boolean;
}

const GAUNTLET_BACKDROP_KEYS = [
  'gauntlets/ss_anne.jpg',
  'gauntlets/celadon_game_corner.jpg',
  'maps_battle/torrepokemon.webp',
  'gauntlets/silph_co.jpg',
  'maps_battle/mansionpokemon_noche.webp',
  'maps_battle/cuevaceleste.webp'
] as const;
export type GauntletBackdropKey = (typeof GAUNTLET_BACKDROP_KEYS)[number];

export interface GauntletDefinition {
  readonly id: GauntletId;
  readonly name: string;
  readonly icon: string;
  readonly backdropKey: GauntletBackdropKey;
  readonly battleLocationId: MapRouteId;
  readonly entryNodeId?: AdventureNodeId | 'vermilion_port';
  readonly fallbackSafeNodeId?: AdventureNodeId;
  readonly buildingIdMatchers?: readonly string[];
  readonly buildingLabelMatchers?: readonly string[];
  readonly requirements: GauntletRequirements;
  readonly floors: readonly GauntletFloorDefinition[];
  readonly reward: GauntletRewardDefinition;
}

export const KANTO_GAUNTLETS: Readonly<Record<GauntletId, GauntletDefinition>> = Object.freeze({
  ss_anne: {
    id: 'ss_anne',
    name: 'S.S. Anne',
    icon: '🚢',
    backdropKey: 'gauntlets/ss_anne.jpg',
    battleLocationId: 'route6',
    entryNodeId: 'vermilion_port',
    fallbackSafeNodeId: 'vermilion',
    buildingIdMatchers: ['vermilion_port'],
    buildingLabelMatchers: ['s.s. anne'],
    requirements: { keyItems: ['ss_anne_ticket'] },
    floors: [
      {
        floorNumber: 1,
        kind: 'trainer',
        title: 'Marinero del Puente',
        trainerName: 'Marinero Bruno',
        spriteId: 'sailor-gen3',
        quote: '¡Nadie sube a cubierta sin demostrar de qué está hecho!',
        team: [
          { speciesId: 'machop', level: 17 },
          { speciesId: 'tentacool', level: 17 },
          { speciesId: 'shellder', level: 18 }
        ]
      },
      {
        floorNumber: 2,
        kind: 'trainer',
        title: 'Pescador del Muelle',
        trainerName: 'Pescador Tomás',
        spriteId: 'fisherman-gen3',
        quote: '¡Mis capturas de altamar no le temen a nadie!',
        team: [
          { speciesId: 'goldeen', level: 17 },
          { speciesId: 'staryu', level: 18 },
          { speciesId: 'gyarados', level: 19 }
        ]
      },
      {
        floorNumber: 3,
        kind: 'trainer',
        title: 'Caballero de Cubierta',
        trainerName: 'Caballero Arturo',
        spriteId: 'gentleman-gen3',
        quote: 'Un duelo elegante antes de visitar al Capitán, ¿verdad?',
        team: [
          { speciesId: 'growlithe', level: 18 },
          { speciesId: 'ponyta', level: 19 },
          { speciesId: 'pikachu', level: 19 }
        ]
      },
      {
        floorNumber: 4,
        kind: 'trainer',
        title: 'Marinero de Bodega',
        trainerName: 'Marinero León',
        spriteId: 'sailor-gen3',
        quote: '¡Si querés ver al Capitán, primero pasá por mi equipo!',
        team: [
          { speciesId: 'machop', level: 19 },
          { speciesId: 'horsea', level: 19 },
          { speciesId: 'machoke', level: 21 }
        ]
      },
      {
        floorNumber: 5,
        kind: 'trainer',
        title: 'Rival en el Camarote',
        trainerName: 'Azul',
        spriteId: 'blue-gen3',
        quote: '¡Llegaste tarde! Ya estoy un paso adelante de vos.',
        team: [
          { speciesId: 'pidgeotto', level: 20 },
          { speciesId: 'raticate', level: 18 },
          { speciesId: 'kadabra', level: 20 },
          { speciesId: 'charmeleon', level: 22 }
        ]
      }
    ],
    reward: {
      money: 3500,
      items: [{ itemId: 'superpotion', quantity: 2 }],
      hms: ['cut']
    }
  },
  celadon_game_corner: {
    id: 'celadon_game_corner',
    name: 'Escondite Rocket',
    icon: '🎰',
    backdropKey: 'gauntlets/celadon_game_corner.jpg',
    battleLocationId: 'route7',
    buildingIdMatchers: ['game_corner'],
    buildingLabelMatchers: ['escondite rocket', 'casino'],
    requirements: {},
    floors: [
      {
        floorNumber: 1,
        kind: 'trainer',
        title: 'Recluta Rocket (S1)',
        trainerName: 'Recluta Rocket',
        spriteId: 'teamrocketgruntm-gen3',
        quote: '¡Este sótano está prohibido para curiosos!',
        team: [
          { speciesId: 'raticate', level: 22 },
          { speciesId: 'zubat', level: 22 },
          { speciesId: 'koffing', level: 23 }
        ]
      },
      {
        floorNumber: 2,
        kind: 'trainer',
        title: 'Recluta Rocket (S2)',
        trainerName: 'Recluta Rocket',
        spriteId: 'teamrocketgruntf-gen3',
        quote: '¡Te perdiste en los pisos giratorios, mocoso!',
        team: [
          { speciesId: 'ekans', level: 23 },
          { speciesId: 'arbok', level: 24 },
          { speciesId: 'sandslash', level: 24 }
        ]
      },
      {
        floorNumber: 3,
        kind: 'trainer',
        title: 'Científico Rocket (S3)',
        trainerName: 'Científico',
        spriteId: 'scientist-gen3',
        quote: '¡Nuestras máquinas de fichas financian al Team Rocket!',
        team: [
          { speciesId: 'voltorb', level: 24 },
          { speciesId: 'magnemite', level: 24 },
          { speciesId: 'electrode', level: 25 }
        ]
      },
      {
        floorNumber: 4,
        kind: 'trainer',
        title: 'Recluta Élite (S4)',
        trainerName: 'Recluta Rocket',
        spriteId: 'teamrocketgruntf-gen3',
        quote: '¡El jefe Giovanni jamás permitirá que avances más!',
        team: [
          { speciesId: 'drowzee', level: 24 },
          { speciesId: 'grimer', level: 25 },
          { speciesId: 'golbat', level: 26 },
          { speciesId: 'hypno', level: 26 }
        ]
      },
      {
        floorNumber: 5,
        kind: 'trainer',
        title: 'Jefe Rocket',
        trainerName: 'Giovanni',
        spriteId: 'giovanni-gen3',
        quote: 'Así que otro niño viene a interferir con el Team Rocket...',
        team: [
          { speciesId: 'onix', level: 26 },
          { speciesId: 'rhyhorn', level: 26 },
          { speciesId: 'nidoking', level: 28 },
          { speciesId: 'kangaskhan', level: 30 }
        ]
      }
    ],
    reward: {
      money: 5500,
      items: [{ itemId: 'hyperpotion', quantity: 2 }],
      keyItems: ['silph_scope']
    }
  },
  pokemon_tower: {
    id: 'pokemon_tower',
    name: 'Torre Pokémon',
    icon: '👻',
    backdropKey: 'maps_battle/torrepokemon.webp',
    battleLocationId: 'pokemon_tower',
    entryNodeId: 'pokemon_tower',
    fallbackSafeNodeId: 'lavender',
    buildingIdMatchers: ['pokemon_tower'],
    buildingLabelMatchers: ['torre pok'],
    requirements: { keyItems: ['silph_scope'] },
    floors: [
      {
        floorNumber: 1,
        kind: 'trainer',
        title: 'Exorcista Poseída',
        trainerName: 'Exorcista',
        spriteId: 'agatha-gen3',
        quote: '¡Vete... vete de esta torre sagrada...!',
        team: [
          { speciesId: 'gastly', level: 23 },
          { speciesId: 'gastly', level: 24 },
          { speciesId: 'haunter', level: 25 }
        ]
      },
      {
        floorNumber: 2,
        kind: 'trainer',
        title: 'Médium del Piso 4',
        trainerName: 'Exorcista',
        spriteId: 'agatha-gen3',
        quote: 'Las almas inquietas no descansan esta noche...',
        team: [
          { speciesId: 'gastly', level: 25 },
          { speciesId: 'haunter', level: 26 },
          { speciesId: 'haunter', level: 27 }
        ]
      },
      {
        floorNumber: 3,
        kind: 'wild_boss',
        title: 'Espíritu Guardián',
        trainerName: 'Marowak',
        quote: 'Un espíritu furioso bloquea la escalera hacia la cima.',
        uncatchable: true,
        team: [{ speciesId: 'marowak', level: 30 }]
      },
      {
        floorNumber: 4,
        kind: 'trainer',
        title: 'Escuadrón Rocket (P6)',
        trainerName: 'Recluta Rocket',
        spriteId: 'teamrocketgruntm-gen3',
        quote: '¡El Sr. Fuji no va a irse a ningún lado sin pelear!',
        team: [
          { speciesId: 'zubat', level: 26 },
          { speciesId: 'koffing', level: 26 },
          { speciesId: 'golbat', level: 28 },
          { speciesId: 'hypno', level: 28 }
        ]
      },
      {
        floorNumber: 5,
        kind: 'trainer',
        title: 'Comandante Rocket (P7)',
        trainerName: 'Recluta Rocket',
        spriteId: 'teamrocketgruntf-gen3',
        quote: '¡Si rescatás al viejo Fuji te las verás conmigo!',
        team: [
          { speciesId: 'arbok', level: 28 },
          { speciesId: 'weezing', level: 29 },
          { speciesId: 'golbat', level: 29 },
          { speciesId: 'gengar', level: 31 }
        ]
      }
    ],
    reward: {
      money: 6000,
      items: [{ itemId: 'revive', quantity: 1 }],
      keyItems: ['pokeflute'],
      storyFlags: ['pokemon_tower_cleared']
    }
  },
  silph_co: {
    id: 'silph_co',
    name: 'Silph S.A.',
    icon: '🏢',
    backdropKey: 'gauntlets/silph_co.jpg',
    battleLocationId: 'route7',
    buildingIdMatchers: ['silph_co'],
    buildingLabelMatchers: ['silph'],
    requirements: { storyFlags: ['saffron_guard_drink', 'pokemon_tower_cleared'] },
    floors: [
      {
        floorNumber: 1,
        kind: 'trainer',
        title: 'Recluta Rocket (P2)',
        trainerName: 'Recluta Rocket',
        spriteId: 'teamrocketgruntm-gen3',
        quote: '¡Todos los pisos de Silph S.A. están tomados!',
        team: [
          { speciesId: 'raticate', level: 31 },
          { speciesId: 'golbat', level: 32 },
          { speciesId: 'muk', level: 32 }
        ]
      },
      {
        floorNumber: 2,
        kind: 'trainer',
        title: 'Recluta Rocket (P3)',
        trainerName: 'Recluta Rocket',
        spriteId: 'teamrocketgruntf-gen3',
        quote: '¡Todo este edificio ahora pertenece al Team Rocket!',
        team: [
          { speciesId: 'golbat', level: 32 },
          { speciesId: 'arbok', level: 33 },
          { speciesId: 'weezing', level: 33 }
        ]
      },
      {
        floorNumber: 3,
        kind: 'trainer',
        title: 'Científico Rocket (P5)',
        trainerName: 'Científico',
        spriteId: 'scientist-gen3',
        quote: '¡Nuestros prototipos eléctricos te van a freír!',
        team: [
          { speciesId: 'raichu', level: 33 },
          { speciesId: 'magneton', level: 34 },
          { speciesId: 'electrode', level: 34 }
        ]
      },
      {
        floorNumber: 4,
        kind: 'trainer',
        title: 'Científico Rocket (P7)',
        trainerName: 'Científico',
        spriteId: 'scientist-gen3',
        quote: '¡Con la Master Ball nadie podrá detener nuestros experimentos!',
        team: [
          { speciesId: 'magneton', level: 34 },
          { speciesId: 'electrode', level: 34 },
          { speciesId: 'porygon', level: 35 },
          { speciesId: 'kadabra', level: 35 }
        ]
      },
      {
        floorNumber: 5,
        kind: 'trainer',
        title: 'Rival (P7)',
        trainerName: 'Azul',
        spriteId: 'blue-gen3two',
        quote: '¡Qué sorpresa verte acá! Veamos si podés seguirme el ritmo.',
        team: [
          { speciesId: 'pidgeot', level: 37 },
          { speciesId: 'gyarados', level: 35 },
          { speciesId: 'growlithe', level: 35 },
          { speciesId: 'alakazam', level: 35 },
          { speciesId: 'charizard', level: 40 }
        ]
      },
      {
        floorNumber: 6,
        kind: 'trainer',
        title: 'Presidencia — Giovanni',
        trainerName: 'Giovanni',
        spriteId: 'giovanni-gen3',
        quote: '¡Demostrame de qué sos capaz antes de reclamar Silph S.A.!',
        team: [
          { speciesId: 'nidorino', level: 37 },
          { speciesId: 'kangaskhan', level: 36 },
          { speciesId: 'rhyhorn', level: 38 },
          { speciesId: 'nidoqueen', level: 41 },
          { speciesId: 'nidoking', level: 42 }
        ]
      }
    ],
    reward: {
      money: 12000,
      items: [{ itemId: 'masterball', quantity: 1 }],
      keyItems: ['card_key'],
      storyFlags: ['silph_co_cleared']
    }
  },
  cinnabar_mansion: {
    id: 'cinnabar_mansion',
    name: 'Mansión Pokémon',
    icon: '🔥',
    backdropKey: 'maps_battle/mansionpokemon_noche.webp',
    battleLocationId: 'mansion',
    entryNodeId: 'cinnabar_mansion',
    fallbackSafeNodeId: 'cinnabar',
    buildingIdMatchers: ['cinnabar_mansion'],
    buildingLabelMatchers: ['mansi'],
    requirements: { hms: ['surf'] },
    floors: [
      {
        floorNumber: 1,
        kind: 'trainer',
        title: 'Ladrón del Vestíbulo',
        trainerName: 'Ladrón',
        spriteId: 'teamrocketgruntm-gen3',
        quote: '¡La Llave Secreta está escondida acá abajo y es mía!',
        team: [
          { speciesId: 'ninetales', level: 36 },
          { speciesId: 'muk', level: 37 },
          { speciesId: 'raticate', level: 37 }
        ]
      },
      {
        floorNumber: 2,
        kind: 'trainer',
        title: 'Científico Renegado',
        trainerName: 'Científico',
        spriteId: 'scientist-gen3',
        quote: '¡Las ruinas todavía guardan energía peligrosa!',
        team: [
          { speciesId: 'weezing', level: 38 },
          { speciesId: 'electrode', level: 38 },
          { speciesId: 'magmar', level: 40 }
        ]
      },
      {
        floorNumber: 3,
        kind: 'trainer',
        title: 'Ladrón de los Laboratorios',
        trainerName: 'Ladrón',
        spriteId: 'teamrocketgruntf-gen3',
        quote: '¡Nadie baja al sótano sin pagar el precio!',
        team: [
          { speciesId: 'arcanine', level: 39 },
          { speciesId: 'muk', level: 39 },
          { speciesId: 'rapidash', level: 40 }
        ]
      },
      {
        floorNumber: 4,
        kind: 'trainer',
        title: 'Investigador de Campo',
        trainerName: 'Científico',
        spriteId: 'scientist-gen3',
        quote: '¡Los registros de este lugar no deben salir a la luz!',
        team: [
          { speciesId: 'magneton', level: 40 },
          { speciesId: 'weezing', level: 41 },
          { speciesId: 'charmeleon', level: 41 },
          { speciesId: 'magmar', level: 42 }
        ]
      },
      {
        floorNumber: 5,
        kind: 'trainer',
        title: 'Guardián de la Cámara',
        trainerName: 'Guardián Ígneo',
        spriteId: 'scientist-gen3',
        quote: '¡Solo quien soporte este calor podrá llevarse la llave!',
        team: [
          { speciesId: 'muk', level: 41 },
          { speciesId: 'weezing', level: 42 },
          { speciesId: 'arcanine', level: 42 },
          { speciesId: 'magmar', level: 44 }
        ]
      }
    ],
    reward: {
      money: 9500,
      items: [{ itemId: 'fullrestore', quantity: 2 }],
      keyItems: ['secret_key']
    }
  },
  cerulean_cave_boss: {
    id: 'cerulean_cave_boss',
    name: 'Cueva Celeste — Anomalía Psíquica',
    icon: '🧬',
    backdropKey: 'maps_battle/cuevaceleste.webp',
    battleLocationId: 'cerulean_cave',
    entryNodeId: 'cerulean_cave',
    fallbackSafeNodeId: 'cerulean',
    buildingIdMatchers: ['cerulean_cave'],
    requirements: { requiredChampionTitle: true },
    floors: [
      {
        floorNumber: 1,
        kind: 'wild_boss',
        title: 'Umbral Distorsionado',
        trainerName: 'Proyección Psíquica I',
        quote: 'Una distorsión psíquica bloquea el umbral de la cueva.',
        uncatchable: true,
        team: [
          { speciesId: 'kadabra', level: 62 },
          { speciesId: 'hypno', level: 62 }
        ]
      },
      {
        floorNumber: 2,
        kind: 'wild_boss',
        title: 'Galería Mental',
        trainerName: 'Proyección Psíquica II',
        quote: 'La presión mental se intensifica en las profundidades.',
        uncatchable: true,
        team: [
          { speciesId: 'alakazam', level: 66 },
          { speciesId: 'slowbro', level: 66 }
        ]
      },
      {
        floorNumber: 3,
        kind: 'wild_boss',
        title: 'Cámara Interior',
        trainerName: 'Guardián del Abismo',
        quote: 'Solo los dignos resisten el eco de la cámara interior.',
        uncatchable: true,
        team: [
          { speciesId: 'golduck', level: 70 },
          { speciesId: 'rhydon', level: 70 }
        ]
      },
      {
        floorNumber: 4,
        kind: 'wild_boss',
        title: 'Santuario de Mewtwo',
        trainerName: 'Jefe Mewtwo',
        quote: 'Una presencia abrumadora protege el santuario... ¡no puede ser capturado aquí!',
        uncatchable: true,
        team: [{ speciesId: 'mewtwo', level: 75 }]
      }
    ],
    reward: {
      money: 15000,
      items: [],
      storyFlags: ['cerulean_cave_unlocked']
    }
  }
});
