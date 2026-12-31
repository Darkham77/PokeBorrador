import type { GymId } from '@/data/world/gyms';
import type {
  AdventureHmId,
  AdventureNodeId,
  GauntletId,
  KantoKeyItemId,
  KantoQuestId,
  KantoStoryFlagId,
  QuestCategoryId,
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
    readonly itemId: 'bicycle';
    readonly qty: number;
  }>;
}

export type KantoConsumableDrinkId = 'freshwater' | 'sodapop' | 'lemonade';

export interface KantoQuestDefinition {
  readonly id: KantoQuestId;
  readonly category: QuestCategoryId;
  readonly title: string;
  readonly description: string;
  readonly giverNodeId: AdventureNodeId;
  readonly giverLabel: string;
  readonly trigger: KantoQuestTrigger;
  /** Controls HUD guidance ordering & side-quest visibility ONLY; never blocks completion. */
  readonly prerequisites?: readonly KantoQuestId[];
  readonly requiredMinBadges?: number;
  readonly requiredMinPokedex?: number;
  readonly requiredDefeatedGym?: GymId;
  readonly requiredChampionTitle?: boolean;
  readonly requiredHms?: readonly AdventureHmId[];
  readonly requiredKeyItems?: readonly KantoKeyItemId[];
  readonly requiredStoryFlags?: readonly KantoStoryFlagId[];
  /** Key items explicitly consumed ONLY upon completing this quest. */
  readonly consumedKeyItems?: readonly KantoKeyItemId[];
  /** Consumes 1 unit of the first owned drink from the player's inventory. */
  readonly requiredAnyConsumableDrink?: readonly KantoConsumableDrinkId[];
  /** Alternative cash price (e.g., direct Bicycle purchase at Cerulean Bike Shop). */
  readonly alternativePriceMoney?: number;
  /** Exact world building ID to anchor the map exclamation beacon (`!`). */
  readonly mapBuildingId?: string;
  /** Set `false` for silent/background auto-rewards that shouldn't spawn a separate map pin. */
  readonly showMapBeacon?: boolean;
  /** Suppresses the map beacon and side list once any listed quest is completed. */
  readonly hideBeaconWhenCompleted?: readonly KantoQuestId[];
  /** Reachable Croquis node candidates for routing toward locked obstacles or special docks. */
  readonly travelApproachNodeIds?: readonly string[];
  readonly reward: KantoQuestReward;
  readonly missingHint: string;
  readonly followUpHint?: string;
}

export const KANTO_BICYCLE_PRICE = 1_000_000;
const ROUTE2_FLASH_MIN_POKEDEX = 10;

export const KANTO_QUESTS: Readonly<Record<KantoQuestId, KantoQuestDefinition>> = {
  // === MAIN STORY CAMPAIGN (GYM & STORY ORDER) ===
  kanto_gym_pewter: {
    id: 'kanto_gym_pewter',
    category: 'main_story',
    title: 'Tu Primera Medalla: Brock',
    description:
      'Entrená a tu equipo en la Ruta 1 y el Bosque Verde, y luego desafiá a Brock en el Gimnasio de Ciudad Plateada para ganar la Medalla Roca.',
    giverNodeId: 'pewter',
    giverLabel: 'Gimnasio de Ciudad Plateada',
    trigger: { kind: 'automatic_milestone' },
    requiredDefeatedGym: 'pewter',
    mapBuildingId: 'pewter_gym',
    reward: {},
    missingHint: 'Derrotá a Brock en el Gimnasio de Ciudad Plateada para ganar la Medalla Roca.'
  },
  kanto_gym_cerulean: {
    id: 'kanto_gym_cerulean',
    category: 'main_story',
    title: 'Medalla Cascada: Misty',
    description:
      'Cruzá la Ruta 3 y el Monte Moon hacia Ciudad Celeste y vencé a Misty en su gimnasio de tipo Agua.',
    giverNodeId: 'cerulean',
    giverLabel: 'Gimnasio de Ciudad Celeste',
    trigger: { kind: 'automatic_milestone' },
    prerequisites: ['kanto_gym_pewter'],
    requiredDefeatedGym: 'cerulean',
    mapBuildingId: 'cerulean_gym',
    reward: {},
    missingHint: 'Derrotá a Misty en el Gimnasio de Ciudad Celeste para ganar la Medalla Cascada.'
  },
  cape_ss_anne_ticket: {
    id: 'cape_ss_anne_ticket',
    category: 'main_story',
    title: 'Ayudando a Bill',
    description:
      'Subí por las Rutas 24 y 25 hasta Cabo Celeste y visitá a Bill para recibir el Ticket del S.S. Anne.',
    giverNodeId: 'bills_house',
    giverLabel: 'Bill (Cabo Celeste)',
    trigger: { kind: 'building', buildingIdMatchers: ['bills_cottage'] },
    prerequisites: ['kanto_gym_cerulean'],
    mapBuildingId: 'bills_cottage',
    reward: {
      keyItems: ['ss_anne_ticket']
    },
    missingHint: 'Visitá a Bill en Cabo Celeste (Ruta 25) para conseguir el Ticket S.S. Anne.'
  },
  vermilion_hm_cut: {
    id: 'vermilion_hm_cut',
    category: 'main_story',
    title: 'A bordo del S.S. Anne',
    description:
      'Presentá el Ticket S.S. Anne en Puerto Carmín para ayudar al Capitán y obtener MO Corte.',
    giverNodeId: 'vermilion',
    giverLabel: 'Capitán del S.S. Anne',
    trigger: { kind: 'gauntlet', gauntletId: 'ss_anne' },
    prerequisites: ['cape_ss_anne_ticket'],
    requiredKeyItems: ['ss_anne_ticket'],
    travelApproachNodeIds: ['vermilion'],
    reward: {
      hms: ['cut']
    },
    missingHint: 'Necesitás el Ticket S.S. Anne (Bill en Cabo Celeste) para obtener MO Corte.'
  },
  kanto_gym_vermilion: {
    id: 'kanto_gym_vermilion',
    category: 'main_story',
    title: 'Medalla Trueno: Lt. Surge',
    description:
      'Usá MO Corte para entrar al Gimnasio de Ciudad Carmín y derrotá a Lt. Surge para conseguir la Medalla Trueno.',
    giverNodeId: 'vermilion',
    giverLabel: 'Gimnasio de Ciudad Carmín',
    trigger: { kind: 'automatic_milestone' },
    prerequisites: ['vermilion_hm_cut'],
    requiredDefeatedGym: 'vermilion',
    mapBuildingId: 'vermilion_gym',
    reward: {},
    missingHint: 'Derrotá a Lt. Surge en el Gimnasio de Ciudad Carmín (requiere MO Corte).'
  },
  kanto_gym_celadon: {
    id: 'kanto_gym_celadon',
    category: 'main_story',
    title: 'Medalla Arcoíris: Erika',
    description:
      'Viajá por el Túnel Roca hacia Ciudad Azulona, despejá el acceso con MO Corte y vencé a Erika en su gimnasio.',
    giverNodeId: 'celadon',
    giverLabel: 'Gimnasio de Ciudad Azulona',
    trigger: { kind: 'automatic_milestone' },
    prerequisites: ['kanto_gym_vermilion'],
    requiredDefeatedGym: 'celadon',
    mapBuildingId: 'celadon_gym',
    reward: {},
    missingHint: 'Derrotá a Erika en el Gimnasio de Ciudad Azulona para ganar la Medalla Arcoíris.'
  },
  celadon_silph_scope: {
    id: 'celadon_silph_scope',
    category: 'main_story',
    title: 'Guarida Rocket de Azulona',
    description:
      'Entrá al Casino de Ciudad Azulona y recuperá el Scope Silph en el escondite del Team Rocket.',
    giverNodeId: 'celadon',
    giverLabel: 'Escondite Rocket',
    trigger: { kind: 'gauntlet', gauntletId: 'celadon_game_corner' },
    prerequisites: ['kanto_gym_celadon'],
    mapBuildingId: 'celadon_game_corner',
    reward: {
      keyItems: ['silph_scope']
    },
    missingHint: 'Completá la Guarida Rocket en Ciudad Azulona para obtener el Scope Silph.'
  },
  lavender_pokemon_tower: {
    id: 'lavender_pokemon_tower',
    category: 'main_story',
    title: 'La Torre Pokémon',
    description:
      'Usá el Scope Silph en la Torre Pokémon de Pueblo Lavanda para rescatar al Sr. Fuji y recibir la PokéFlauta.',
    giverNodeId: 'lavender',
    giverLabel: 'Sr. Fuji (Torre Pokémon)',
    trigger: { kind: 'gauntlet', gauntletId: 'pokemon_tower' },
    prerequisites: ['celadon_silph_scope'],
    requiredKeyItems: ['silph_scope'],
    mapBuildingId: 'lavender_pokemon_tower',
    reward: {
      storyFlags: ['pokemon_tower_cleared'],
      keyItems: ['pokeflute']
    },
    missingHint:
      'Necesitás el Scope Silph (Guarida Rocket de Ciudad Azulona) para despejar la Torre Pokémon.'
  },
  route12_snorlax: {
    id: 'route12_snorlax',
    category: 'main_story',
    title: 'Snorlax en Ruta 12',
    description:
      'Tocá la PokéFlauta para despertar y vencer al Snorlax que bloquea el puente de la Ruta 12 rumbo a Fucsia.',
    giverNodeId: 'route12',
    giverLabel: 'Snorlax (Ruta 12)',
    trigger: { kind: 'static_encounter', encounterId: 'snorlax_r12' },
    prerequisites: ['lavender_pokemon_tower'],
    requiredKeyItems: ['pokeflute'],
    travelApproachNodeIds: ['route_kanto_r12_north', 'route_kanto_r11'],
    reward: {
      storyFlags: ['snorlax_awake']
    },
    missingHint: 'Necesitás la PokéFlauta (Sr. Fuji en Pueblo Lavanda) para despertar a Snorlax.'
  },
  kanto_gym_fuchsia: {
    id: 'kanto_gym_fuchsia',
    category: 'main_story',
    title: 'Medalla Alma: Koga',
    description:
      'Llegá a Ciudad Fucsia y derrotá al maestro ninja Koga para ganar la Medalla Alma.',
    giverNodeId: 'fuchsia',
    giverLabel: 'Gimnasio de Ciudad Fucsia',
    trigger: { kind: 'automatic_milestone' },
    prerequisites: ['route12_snorlax'],
    requiredDefeatedGym: 'fuchsia',
    mapBuildingId: 'fuchsia_gym',
    reward: {},
    missingHint: 'Derrotá a Koga en el Gimnasio de Ciudad Fucsia para ganar la Medalla Alma.'
  },
  fuchsia_safari_pass: {
    id: 'fuchsia_safari_pass',
    category: 'main_story',
    title: 'Entrada a la Zona Safari',
    description: 'Obtené el Pase Safari en la recepción de la Zona Safari de Ciudad Fucsia.',
    giverNodeId: 'fuchsia',
    giverLabel: 'Recepción Zona Safari',
    trigger: { kind: 'building', buildingIdMatchers: ['fuchsia_safari_gate'] },
    prerequisites: ['kanto_gym_fuchsia'],
    mapBuildingId: 'fuchsia_safari_gate',
    reward: {
      keyItems: ['safari_pass']
    },
    missingHint: 'Visitá la recepción de la Zona Safari en Ciudad Fucsia.',
    followUpHint: ' Volvé a interactuar con la Zona Safari para obtener MO03 Surf.'
  },
  fuchsia_hm_surf: {
    id: 'fuchsia_hm_surf',
    category: 'main_story',
    title: 'La Casa Secreta del Safari',
    description:
      'Volvé a interactuar con la Zona Safari de Ciudad Fucsia para conseguir la MO Surf.',
    giverNodeId: 'fuchsia',
    giverLabel: 'Casa Secreta (Zona Safari)',
    trigger: { kind: 'building', buildingIdMatchers: ['fuchsia_safari_gate'] },
    prerequisites: ['fuchsia_safari_pass'],
    requiredKeyItems: ['safari_pass'],
    mapBuildingId: 'fuchsia_safari_gate',
    reward: {
      hms: ['surf']
    },
    missingHint: 'Necesitás el Pase Safari para obtener la MO Surf en Ciudad Fucsia.',
    followUpHint: ' Volvé a interactuar con la Zona Safari para obtener MO04 Fuerza.'
  },
  fuchsia_hm_strength: {
    id: 'fuchsia_hm_strength',
    category: 'main_story',
    title: 'Los Dientes de Oro',
    description:
      'Volvé a interactuar con la Zona Safari en Ciudad Fucsia para obtener la MO Fuerza.',
    giverNodeId: 'fuchsia',
    giverLabel: 'Guardián del Safari',
    trigger: { kind: 'building', buildingIdMatchers: ['fuchsia_safari_gate'] },
    prerequisites: ['fuchsia_hm_surf'],
    requiredKeyItems: ['safari_pass'],
    mapBuildingId: 'fuchsia_safari_gate',
    reward: {
      hms: ['strength']
    },
    missingHint: 'Necesitás el Pase Safari para obtener la MO Fuerza en Ciudad Fucsia.'
  },
  saffron_guard_drink: {
    id: 'saffron_guard_drink',
    category: 'main_story',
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
        'kanto_r8_gate_link',
        'kanto_r5_gate_approach',
        'kanto_r6_gate_approach',
        'kanto_r7_gate_approach',
        'kanto_r8_gate_approach',
        'stitched_junction_r5',
        'stitched_junction_r6',
        'stitched_junction_r7',
        'stitched_junction_r8'
      ],
      allowedNearNodeIds: ['route5', 'route6', 'route7', 'route8', 'saffron']
    },
    prerequisites: ['fuchsia_hm_strength'],
    requiredAnyConsumableDrink: ['freshwater', 'sodapop', 'lemonade'],
    travelApproachNodeIds: ['route_kanto_r7', 'route_kanto_r5', 'route_kanto_r6', 'route_kanto_r8'],
    reward: {
      storyFlags: ['saffron_guard_drink']
    },
    missingHint:
      'Necesitás 1 Agua Fresca, Refresco o Limonada (disponibles en Tienda Pokémon).'
  },
  saffron_silph_co_cleared: {
    id: 'saffron_silph_co_cleared',
    category: 'main_story',
    title: 'Liberar Silph S.A.',
    description: 'Derrotá al Team Rocket en la torre Silph S.A. para liberar Ciudad Azafrán.',
    giverNodeId: 'saffron',
    giverLabel: 'Presidente de Silph S.A.',
    trigger: { kind: 'gauntlet', gauntletId: 'silph_co' },
    prerequisites: ['saffron_guard_drink'],
    requiredStoryFlags: ['saffron_guard_drink', 'pokemon_tower_cleared'],
    mapBuildingId: 'saffron_silph_co',
    reward: {
      storyFlags: ['silph_co_cleared']
    },
    missingHint: 'Liberá primero la Torre Pokémon y entregá la bebida al guardia de Azafrán.'
  },
  kanto_gym_saffron: {
    id: 'kanto_gym_saffron',
    category: 'main_story',
    title: 'Medalla Pantano: Sabrina',
    description:
      'Una vez liberada Silph S.A., desafiá a Sabrina en el Gimnasio de Ciudad Azafrán.',
    giverNodeId: 'saffron',
    giverLabel: 'Gimnasio de Ciudad Azafrán',
    trigger: { kind: 'automatic_milestone' },
    prerequisites: ['saffron_silph_co_cleared'],
    requiredDefeatedGym: 'saffron',
    mapBuildingId: 'saffron_gym',
    reward: {},
    missingHint: 'Derrotá a Sabrina en el Gimnasio de Ciudad Azafrán (tras liberar Silph S.A.).'
  },
  cinnabar_secret_key: {
    id: 'cinnabar_secret_key',
    category: 'main_story',
    title: 'La Mansión Pokémon',
    description:
      'Usá Surf para llegar a Isla Canela y explorá la Mansión Pokémon para recuperar la Llave Secreta.',
    giverNodeId: 'cinnabar',
    giverLabel: 'Mansión Pokémon',
    trigger: { kind: 'gauntlet', gauntletId: 'cinnabar_mansion' },
    prerequisites: ['kanto_gym_saffron'],
    mapBuildingId: 'cinnabar_mansion',
    reward: {
      keyItems: ['secret_key']
    },
    missingHint: 'Visitá la Mansión Pokémon en Isla Canela para conseguir la Llave Secreta.'
  },
  kanto_gym_cinnabar: {
    id: 'kanto_gym_cinnabar',
    category: 'main_story',
    title: 'Medalla Volcán: Blaine',
    description:
      'Abrí el Gimnasio de Isla Canela con la Llave Secreta y vencé a Blaine para ganar la Medalla Volcán.',
    giverNodeId: 'cinnabar',
    giverLabel: 'Gimnasio de Isla Canela',
    trigger: { kind: 'automatic_milestone' },
    prerequisites: ['cinnabar_secret_key'],
    requiredDefeatedGym: 'cinnabar',
    mapBuildingId: 'cinnabar_gym',
    reward: {},
    missingHint: 'Derrotá a Blaine en el Gimnasio de Isla Canela (requiere Llave Secreta).'
  },
  kanto_gym_viridian: {
    id: 'kanto_gym_viridian',
    category: 'main_story',
    title: 'Medalla Tierra: Giovanni',
    description:
      'Volvé al Gimnasio de Ciudad Verde para enfrentar al último Líder de Kanto y conseguir tu octava medalla.',
    giverNodeId: 'viridian',
    giverLabel: 'Gimnasio de Ciudad Verde',
    trigger: { kind: 'automatic_milestone' },
    prerequisites: ['kanto_gym_cinnabar'],
    requiredDefeatedGym: 'viridian',
    mapBuildingId: 'viridian_gym',
    reward: {},
    missingHint:
      'Derrotá a Giovanni en el Gimnasio de Ciudad Verde para conseguir la Medalla Tierra.'
  },
  indigo_league_unlocked: {
    id: 'indigo_league_unlocked',
    category: 'main_story',
    title: 'Rumbo a la Liga Pokémon',
    description: 'Reuní las 8 medallas de Kanto para abrir el acceso a la Meseta Añil.',
    giverNodeId: 'route23',
    giverLabel: 'Control de Medallas (Ruta 23)',
    trigger: { kind: 'automatic_milestone' },
    prerequisites: ['kanto_gym_viridian'],
    requiredMinBadges: 8,
    showMapBeacon: false,
    reward: {
      storyFlags: ['league_unlocked']
    },
    missingHint: 'Necesitás las 8 medallas de gimnasio de Kanto para ingresar a la Liga.'
  },
  kanto_pokemon_league_champion: {
    id: 'kanto_pokemon_league_champion',
    category: 'main_story',
    title: 'Campeón de la Liga Pokémon',
    description:
      'Superá la Calle Victoria usando Surf y Fuerza, y derrotá al Alto Mando y al Campeón en la Meseta Añil.',
    giverNodeId: 'indigo_plateau',
    giverLabel: 'Liga Pokémon (Meseta Añil)',
    trigger: { kind: 'automatic_milestone' },
    prerequisites: ['indigo_league_unlocked'],
    requiredChampionTitle: true,
    mapBuildingId: 'indigo_pokemon_league',
    reward: {},
    missingHint: 'Derrotá al Alto Mando y al Campeón en la Meseta Añil.'
  },

  // === SIDE QUESTS (BLUE `!`) ===
  vermilion_old_rod: {
    id: 'vermilion_old_rod',
    category: 'side',
    title: 'La Caña Vieja del Pescador',
    description:
      'Hablá con el Pescador en la casita al oeste del Centro Pokémon de Ciudad Carmín para recibir la Caña Vieja.',
    giverNodeId: 'vermilion',
    giverLabel: 'Pescador de Ciudad Carmín',
    trigger: { kind: 'building', buildingIdMatchers: ['vermilion_fishing_house'] },
    prerequisites: ['kanto_gym_cerulean'],
    mapBuildingId: 'vermilion_fishing_house',
    reward: {
      keyItems: ['fishing_rod']
    },
    missingHint: 'Visitá al Pescador junto al Centro Pokémon de Ciudad Carmín.'
  },
  fuchsia_good_rod: {
    id: 'fuchsia_good_rod',
    category: 'side',
    title: 'La Caña Buena de Fucsia',
    description:
      'Visitá al hermano del Pescador en la casa derecha al sur del estanque de Ciudad Fucsia para recibir la Caña Buena.',
    giverNodeId: 'fuchsia',
    giverLabel: 'Hermano del Pescador',
    trigger: { kind: 'building', buildingIdMatchers: ['fuchsia_good_rod_house'] },
    prerequisites: ['route12_snorlax'],
    mapBuildingId: 'fuchsia_good_rod_house',
    reward: {
      keyItems: ['good_rod']
    },
    missingHint: 'Visitá la casa del Pescador al este del Centro Pokémon de Ciudad Fucsia.'
  },
  route12_super_rod: {
    id: 'route12_super_rod',
    category: 'side',
    title: 'La Supercaña de Ruta 12',
    description:
      'Despertá al Snorlax de Ruta 12 y visitá la casita de la isla sobre el agua para recibir la Supercaña.',
    giverNodeId: 'route12',
    giverLabel: 'Gurú de la Pesca (Ruta 12)',
    trigger: { kind: 'building', buildingIdMatchers: ['route12_fishing_house'] },
    prerequisites: ['route12_snorlax'],
    mapBuildingId: 'route12_fishing_house',
    travelApproachNodeIds: ['kanto_r12_fishing_house'],
    reward: {
      keyItems: ['super_rod']
    },
    missingHint: 'Llegá a la casita del Pescador en la Ruta 12 (al sur del Snorlax).'
  },
  vermilion_bike_voucher: {
    id: 'vermilion_bike_voucher',
    category: 'side',
    title: 'Fan de los Pokémon',
    description:
      'Escuchá la historia del Presidente del Club de Fans en Ciudad Carmín y recibí un Vale por una Bici.',
    giverNodeId: 'vermilion',
    giverLabel: 'Presidente del Club de Fans',
    trigger: { kind: 'building', buildingIdMatchers: ['vermilion_fan_club'] },
    prerequisites: ['kanto_gym_cerulean'],
    mapBuildingId: 'vermilion_fan_club',
    hideBeaconWhenCompleted: ['cerulean_bicycle'],
    reward: {
      keyItems: ['bike_voucher']
    },
    missingHint: 'Hablá con el Presidente del Club de Fans en Ciudad Carmín.'
  },
  cerulean_bicycle: {
    id: 'cerulean_bicycle',
    category: 'side',
    title: 'La Bicicleta de Ciudad Celeste',
    description:
      'Canjeá tu Vale por una Bici en la Tienda de Bicis de Ciudad Celeste (se consume el vale) o comprala por ₽1.000.000.',
    giverNodeId: 'cerulean',
    giverLabel: 'Tienda de Bicis',
    trigger: { kind: 'building', buildingIdMatchers: ['cerulean_bike_shop'] },
    prerequisites: ['vermilion_bike_voucher'],
    requiredKeyItems: ['bike_voucher'],
    consumedKeyItems: ['bike_voucher'],
    alternativePriceMoney: KANTO_BICYCLE_PRICE,
    mapBuildingId: 'cerulean_bike_shop',
    reward: {
      hms: ['bicycle'],
      inventoryItems: [{ itemId: 'bicycle', qty: 1 }]
    },
    missingHint: 'Necesitás el Vale por una Bici (Club de Fans de Ciudad Carmín) o ₽1.000.000.'
  },
  route2_hm_flash: {
    id: 'route2_hm_flash',
    category: 'side',
    title: 'Investigación de Oak',
    description: `Registrá al menos ${ROUTE2_FLASH_MIN_POKEDEX} especies en la Pokédex para desbloquear MO Destello.`,
    giverNodeId: 'route2',
    giverLabel: 'Ayudante de Oak (Ruta 2)',
    trigger: { kind: 'automatic_milestone' },
    prerequisites: ['vermilion_hm_cut'],
    requiredMinPokedex: ROUTE2_FLASH_MIN_POKEDEX,
    travelApproachNodeIds: ['route_kanto_r2_east', 'route_kanto_r2_south'],
    reward: {
      hms: ['flash']
    },
    missingHint: `Registrá ${ROUTE2_FLASH_MIN_POKEDEX} especies en la Pokédex para recibir MO Destello.`
  },
  route16_snorlax: {
    id: 'route16_snorlax',
    category: 'side',
    title: 'Snorlax en Ruta 16',
    description: 'Tocá la PokéFlauta para despertar al Snorlax que bloquea la Ruta 16.',
    giverNodeId: 'route16',
    giverLabel: 'Snorlax (Ruta 16)',
    trigger: { kind: 'static_encounter', encounterId: 'snorlax_r16' },
    prerequisites: ['lavender_pokemon_tower'],
    requiredKeyItems: ['pokeflute'],
    travelApproachNodeIds: ['route_kanto_r16'],
    reward: {
      storyFlags: ['snorlax_awake']
    },
    missingHint: 'Necesitás la PokéFlauta (Sr. Fuji en Pueblo Lavanda) para despertar a Snorlax.'
  },
  route16_hm_fly: {
    id: 'route16_hm_fly',
    category: 'side',
    title: 'La Casa Secreta de Vuelo',
    description:
      'Usá MO Corte en la Ruta 16 para llegar a la casa escondida y recibir la MO Vuelo.',
    giverNodeId: 'route16',
    giverLabel: 'Casa de Vuelo (Ruta 16)',
    trigger: { kind: 'building', buildingIdMatchers: ['r16_fly_house'] },
    prerequisites: ['vermilion_hm_cut', 'kanto_gym_celadon'],
    requiredHms: ['cut'],
    mapBuildingId: 'r16_fly_house',
    travelApproachNodeIds: ['kanto_r16_fly_house'],
    reward: {
      hms: ['fly']
    },
    missingHint: 'Necesitás MO Corte para entrar a la Casa de Vuelo en la Ruta 16.'
  },
  saffron_silph_card_key: {
    id: 'saffron_silph_card_key',
    category: 'side',
    title: 'Llave Magnética de Silph',
    description: 'Completá la torre Silph S.A. en Ciudad Azafrán para obtener la Llave Magnética.',
    giverNodeId: 'saffron',
    giverLabel: 'Torre Silph S.A.',
    trigger: { kind: 'gauntlet', gauntletId: 'silph_co' },
    prerequisites: ['saffron_guard_drink', 'lavender_pokemon_tower'],
    mapBuildingId: 'saffron_silph_co',
    showMapBeacon: false,
    reward: {
      keyItems: ['card_key']
    },
    missingHint: 'Superá el desafío de Silph S.A. (Ciudad Azafrán) para obtener la Llave Magnética.'
  },
  postgame_cerulean_anomaly: {
    id: 'postgame_cerulean_anomaly',
    category: 'postgame',
    title: 'Anomalía en Cueva Celeste',
    description:
      'La radio reporta interferencias psíquicas en Ciudad Celeste. Superá el desafío de Cueva Celeste para abrir su acceso.',
    giverNodeId: 'cerulean',
    giverLabel: 'Cueva Celeste (Ciudad Celeste)',
    trigger: { kind: 'gauntlet', gauntletId: 'cerulean_cave_boss' },
    prerequisites: ['kanto_pokemon_league_champion'],
    requiredChampionTitle: true,
    reward: {
      storyFlags: ['cerulean_cave_unlocked']
    },
    missingHint: 'Coronate Campeón de Kanto y entrá a la Cueva Celeste.'
  },
  postgame_johto_horizons: {
    id: 'postgame_johto_horizons',
    category: 'postgame',
    title: 'Horizontes de Johto',
    description:
      'Visitá el Laboratorio de Oak en Pueblo Paleta para recibir el Ticket S.S. Aqua y presentarlo en el muelle de Ciudad Carmín.',
    giverNodeId: 'pallet',
    giverLabel: 'Laboratorio de Oak (Pueblo Paleta)',
    trigger: { kind: 'building', buildingIdMatchers: ['oaks_lab'] },
    prerequisites: ['postgame_cerulean_anomaly'],
    requiredChampionTitle: true,
    reward: {
      keyItems: ['ss_aqua_ticket']
    },
    missingHint: 'Desbloqueá Cueva Celeste y visitá el Laboratorio de Oak.'
  }
};
