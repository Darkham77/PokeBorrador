import type {
  AdventureHmId,
  AdventureNodeId,
  GauntletId,
  KantoKeyItemId,
  KantoQuestId,
  KantoStoryFlagId,
  StaticEncounterId
} from '@/types/world/adventure';

export type KantoQuestTrigger =
  | { readonly kind: 'building'; readonly buildingIdMatchers: readonly string[] }
  | {
      readonly kind: 'gate_obstacle';
      readonly edgeIdMatches: readonly string[];
      readonly allowedNearNodeIds: readonly AdventureNodeId[];
    }
  | { readonly kind: 'gauntlet'; readonly gauntletId: GauntletId }
  | { readonly kind: 'static_encounter'; readonly encounterId: StaticEncounterId }
  | { readonly kind: 'automatic_milestone' };

export interface KantoQuestReward {
  readonly hms?: readonly AdventureHmId[];
  readonly keyItems?: readonly KantoKeyItemId[];
  readonly storyFlags?: readonly KantoStoryFlagId[];
  readonly inventoryItems?: ReadonlyArray<{
    readonly itemId: 'bicycle' | 'fishingrod';
    readonly qty: number;
  }>;
}

export type KantoConsumableDrinkId = 'freshwater' | 'sodapop' | 'lemonade';

export interface KantoQuestDefinition {
  readonly id: KantoQuestId;
  readonly title: string;
  readonly description: string;
  readonly giverNodeId: AdventureNodeId;
  readonly giverLabel: string;
  readonly trigger: KantoQuestTrigger;
  readonly requiredMinBadges?: number;
  readonly requiredMinPokedex?: number;
  readonly requiredHms?: readonly AdventureHmId[];
  readonly requiredKeyItems?: readonly KantoKeyItemId[];
  readonly requiredStoryFlags?: readonly KantoStoryFlagId[];
  /** Key items explicitly consumed ONLY upon completing this quest. */
  readonly consumedKeyItems?: readonly KantoKeyItemId[];
  /** Consumes 1 unit of the first owned drink from the player's inventory. */
  readonly requiredAnyConsumableDrink?: readonly KantoConsumableDrinkId[];
  /** Alternative cash price (e.g., direct Bicycle purchase at Cerulean Bike Shop). */
  readonly alternativePriceMoney?: number;
  readonly reward: KantoQuestReward;
  readonly missingHint: string;
  readonly followUpHint?: string;
}

export const KANTO_BICYCLE_PRICE = 1_000_000;
const ROUTE2_FLASH_MIN_POKEDEX = 10;

export const KANTO_QUESTS: Readonly<Record<KantoQuestId, KantoQuestDefinition>> = {
  vermilion_old_rod: {
    id: 'vermilion_old_rod',
    title: 'La Caña del Pescador',
    description: 'Habla con el Pescador en Ciudad Carmín para recibir tu primera Caña de Pescar.',
    giverNodeId: 'vermilion',
    giverLabel: 'Pescador de Ciudad Carmín',
    trigger: { kind: 'building', buildingIdMatchers: ['vermilion_fan_club'] },
    reward: {
      keyItems: ['fishing_rod'],
      inventoryItems: [{ itemId: 'fishingrod', qty: 1 }]
    },
    missingHint: 'Visitá al Pescador en Ciudad Carmín para conseguir la Caña Vieja.'
  },
  vermilion_bike_voucher: {
    id: 'vermilion_bike_voucher',
    title: 'Fan de los Pokémon',
    description:
      'Escuchá la historia del Presidente del Club de Fans en Ciudad Carmín y recibí un Vale por una Bici.',
    giverNodeId: 'vermilion',
    giverLabel: 'Presidente del Club de Fans',
    trigger: { kind: 'building', buildingIdMatchers: ['vermilion_fan_club'] },
    reward: {
      keyItems: ['bike_voucher']
    },
    missingHint: 'Hablá con el Presidente del Club de Fans en Ciudad Carmín.'
  },
  cerulean_bicycle: {
    id: 'cerulean_bicycle',
    title: 'La Bicicleta de Ciudad Celeste',
    description:
      'Canjeá tu Vale por una Bici en la Tienda de Bicis de Ciudad Celeste (se consume el vale) o comprala por ₽1.000.000.',
    giverNodeId: 'cerulean',
    giverLabel: 'Tienda de Bicis',
    trigger: { kind: 'building', buildingIdMatchers: ['cerulean_bike_shop'] },
    requiredKeyItems: ['bike_voucher'],
    consumedKeyItems: ['bike_voucher'],
    alternativePriceMoney: KANTO_BICYCLE_PRICE,
    reward: {
      hms: ['bicycle'],
      inventoryItems: [{ itemId: 'bicycle', qty: 1 }]
    },
    missingHint:
      'Necesitás el Vale por una Bici (Club de Fans de Ciudad Carmín) o ₽1.000.000.'
  },
  cape_ss_anne_ticket: {
    id: 'cape_ss_anne_ticket',
    title: 'Ayudando a Bill',
    description: 'Visitá a Bill en Cabo Celeste (Ruta 25) para recibir el Ticket del S.S. Anne.',
    giverNodeId: 'bills_house',
    giverLabel: 'Bill (Cabo Celeste)',
    trigger: { kind: 'building', buildingIdMatchers: ['bills_cottage'] },
    reward: {
      keyItems: ['ss_anne_ticket']
    },
    missingHint: 'Visitá a Bill en Cabo Celeste (Ruta 25) para conseguir el Ticket S.S. Anne.'
  },
  vermilion_hm_cut: {
    id: 'vermilion_hm_cut',
    title: 'A bordo del S.S. Anne',
    description: 'Presentá el Ticket S.S. Anne en Puerto Carmín para ayudar al Capitán y obtener MO Corte.',
    giverNodeId: 'vermilion',
    giverLabel: 'Capitán del S.S. Anne',
    trigger: { kind: 'gauntlet', gauntletId: 'ss_anne' },
    requiredKeyItems: ['ss_anne_ticket'],
    reward: {
      hms: ['cut']
    },
    missingHint:
      'Necesitás el Ticket S.S. Anne (Bill en Cabo Celeste) para obtener MO Corte.'
  },
  route2_hm_flash: {
    id: 'route2_hm_flash',
    title: 'Investigación de Oak',
    description: `Registrá al menos ${ROUTE2_FLASH_MIN_POKEDEX} especies en la Pokédex para desbloquear MO Destello.`,
    giverNodeId: 'route2',
    giverLabel: 'Ayudante de Oak (Ruta 2)',
    trigger: { kind: 'automatic_milestone' },
    requiredMinPokedex: ROUTE2_FLASH_MIN_POKEDEX,
    reward: {
      hms: ['flash']
    },
    missingHint: `Registrá ${ROUTE2_FLASH_MIN_POKEDEX} especies en la Pokédex para recibir MO Destello.`
  },
  saffron_guard_drink: {
    id: 'saffron_guard_drink',
    title: 'El guardia sediento',
    description:
      'Entregá 1 Agua Fresca, Refresco o Limonada al guardia de cualquiera de los 4 accesos a Ciudad Azafrán.',
    giverNodeId: 'saffron',
    giverLabel: 'Guardia de Ciudad Azafrán',
    trigger: {
      kind: 'gate_obstacle',
      edgeIdMatches: [
        'kanto_r5_gate_link',
        'kanto_r6_gate_link',
        'kanto_r7_gate_link',
        'kanto_r8_gate_link'
      ],
      allowedNearNodeIds: ['route5', 'route6', 'route7', 'route8', 'saffron']
    },
    requiredAnyConsumableDrink: ['freshwater', 'sodapop', 'lemonade'],
    reward: {
      storyFlags: ['saffron_guard_drink']
    },
    missingHint:
      'Necesitás 1 Agua Fresca, Refresco o Limonada (disponibles en Tienda Pokémon).'
  },
  celadon_silph_scope: {
    id: 'celadon_silph_scope',
    title: 'Guarida Rocket de Azulona',
    description: 'Recuperá el Scope Silph en el escondite del Team Rocket en Ciudad Azulona.',
    giverNodeId: 'celadon',
    giverLabel: 'Escondite Rocket',
    trigger: { kind: 'gauntlet', gauntletId: 'celadon_game_corner' },
    reward: {
      keyItems: ['silph_scope']
    },
    missingHint: 'Completá la Guarida Rocket en Ciudad Azulona para obtener el Scope Silph.'
  },
  lavender_pokemon_tower: {
    id: 'lavender_pokemon_tower',
    title: 'La Torre Pokémon',
    description:
      'Usá el Scope Silph en la Torre Pokémon de Pueblo Lavanda para rescatar al Sr. Fuji y recibir la PokéFlauta.',
    giverNodeId: 'lavender',
    giverLabel: 'Sr. Fuji (Torre Pokémon)',
    trigger: { kind: 'gauntlet', gauntletId: 'pokemon_tower' },
    requiredKeyItems: ['silph_scope'],
    reward: {
      storyFlags: ['pokemon_tower_cleared'],
      keyItems: ['pokeflute']
    },
    missingHint:
      'Necesitás el Scope Silph (Guarida Rocket de Ciudad Azulona) para despejar la Torre Pokémon.'
  },
  route12_snorlax: {
    id: 'route12_snorlax',
    title: 'Snorlax en Ruta 12',
    description: 'Tocá la PokéFlauta para despertar al Snorlax que bloquea la Ruta 12.',
    giverNodeId: 'route12',
    giverLabel: 'Snorlax (Ruta 12)',
    trigger: { kind: 'static_encounter', encounterId: 'snorlax_r12' },
    requiredKeyItems: ['pokeflute'],
    reward: {
      storyFlags: ['snorlax_awake']
    },
    missingHint: 'Necesitás la PokéFlauta (Sr. Fuji en Pueblo Lavanda) para despertar a Snorlax.'
  },
  route16_snorlax: {
    id: 'route16_snorlax',
    title: 'Snorlax en Ruta 16',
    description: 'Tocá la PokéFlauta para despertar al Snorlax que bloquea la Ruta 16.',
    giverNodeId: 'route16',
    giverLabel: 'Snorlax (Ruta 16)',
    trigger: { kind: 'static_encounter', encounterId: 'snorlax_r16' },
    requiredKeyItems: ['pokeflute'],
    reward: {
      storyFlags: ['snorlax_awake']
    },
    missingHint: 'Necesitás la PokéFlauta (Sr. Fuji en Pueblo Lavanda) para despertar a Snorlax.'
  },
  route16_hm_fly: {
    id: 'route16_hm_fly',
    title: 'La Casa Secreta de Vuelo',
    description:
      'Usá MO Corte en la Ruta 16 para llegar a la casa escondida y recibir la MO Vuelo.',
    giverNodeId: 'route16',
    giverLabel: 'Casa de Vuelo (Ruta 16)',
    trigger: { kind: 'building', buildingIdMatchers: ['r16_fly_house'] },
    requiredHms: ['cut'],
    reward: {
      hms: ['fly']
    },
    missingHint: 'Necesitás MO Corte para entrar a la Casa de Vuelo en la Ruta 16.'
  },
  fuchsia_safari_pass: {
    id: 'fuchsia_safari_pass',
    title: 'Entrada a la Zona Safari',
    description: 'Obtené el Pase Safari en Ciudad Fucsia para ingresar a la reserva.',
    giverNodeId: 'fuchsia',
    giverLabel: 'Recepción Zona Safari',
    trigger: { kind: 'building', buildingIdMatchers: ['fuchsia_safari_gate'] },
    reward: {
      keyItems: ['safari_pass']
    },
    missingHint: 'Visitá la recepción de la Zona Safari en Ciudad Fucsia.',
    followUpHint: ' Volvé a interactuar con la Zona Safari para obtener MO03 Surf.'
  },
  fuchsia_hm_surf: {
    id: 'fuchsia_hm_surf',
    title: 'La Casa Secreta del Safari',
    description: 'Volvé a interactuar con la Zona Safari de Ciudad Fucsia para conseguir la MO Surf.',
    giverNodeId: 'fuchsia',
    giverLabel: 'Casa Secreta (Zona Safari)',
    trigger: { kind: 'building', buildingIdMatchers: ['fuchsia_safari_gate'] },
    requiredKeyItems: ['safari_pass'],
    reward: {
      hms: ['surf']
    },
    missingHint: 'Necesitás el Pase Safari para obtener la MO Surf en Ciudad Fucsia.',
    followUpHint: ' Volvé a interactuar con la Zona Safari para obtener MO04 Fuerza.'
  },
  fuchsia_hm_strength: {
    id: 'fuchsia_hm_strength',
    title: 'Los Dientes de Oro',
    description: 'Volvé a interactuar con la Zona Safari en Ciudad Fucsia para obtener la MO Fuerza.',
    giverNodeId: 'fuchsia',
    giverLabel: 'Guardián del Safari',
    trigger: { kind: 'building', buildingIdMatchers: ['fuchsia_safari_gate'] },
    requiredKeyItems: ['safari_pass'],
    reward: {
      hms: ['strength']
    },
    missingHint: 'Necesitás el Pase Safari para obtener la MO Fuerza en Ciudad Fucsia.'
  },
  cinnabar_secret_key: {
    id: 'cinnabar_secret_key',
    title: 'La Mansión Pokémon',
    description: 'Explorá la Mansión Pokémon en Isla Canela para recuperar la Llave Secreta.',
    giverNodeId: 'cinnabar',
    giverLabel: 'Mansión Pokémon',
    trigger: { kind: 'gauntlet', gauntletId: 'cinnabar_mansion' },
    reward: {
      keyItems: ['secret_key']
    },
    missingHint: 'Visitá la Mansión Pokémon en Isla Canela para conseguir la Llave Secreta.'
  },
  saffron_silph_card_key: {
    id: 'saffron_silph_card_key',
    title: 'Llave Magnética de Silph',
    description: 'Completá la torre Silph S.A. en Ciudad Azafrán para obtener la Llave Magnética.',
    giverNodeId: 'saffron',
    giverLabel: 'Torre Silph S.A.',
    trigger: { kind: 'gauntlet', gauntletId: 'silph_co' },
    reward: {
      keyItems: ['card_key']
    },
    missingHint: 'Superá el desafío de Silph S.A. (Ciudad Azafrán) para obtener la Llave Magnética.'
  },
  saffron_silph_co_cleared: {
    id: 'saffron_silph_co_cleared',
    title: 'Liberar Silph S.A.',
    description: 'Derrotá al Team Rocket en Silph S.A. para liberar Ciudad Azafrán.',
    giverNodeId: 'saffron',
    giverLabel: 'Presidente de Silph S.A.',
    trigger: { kind: 'gauntlet', gauntletId: 'silph_co' },
    requiredStoryFlags: ['saffron_guard_drink', 'pokemon_tower_cleared'],
    reward: {
      storyFlags: ['silph_co_cleared']
    },
    missingHint: 'Liberá primero la Torre Pokémon y entregá la bebida al guardia de Azafrán.'
  },
  indigo_league_unlocked: {
    id: 'indigo_league_unlocked',
    title: 'Rumbo a la Liga Pokémon',
    description: 'Reuní las 8 medallas de Kanto para abrir el acceso a la Meseta Añil.',
    giverNodeId: 'route23',
    giverLabel: 'Control de Medallas (Ruta 23)',
    trigger: { kind: 'automatic_milestone' },
    requiredMinBadges: 8,
    reward: {
      storyFlags: ['league_unlocked']
    },
    missingHint: 'Necesitás las 8 medallas de gimnasio de Kanto para ingresar a la Liga.'
  }
};
