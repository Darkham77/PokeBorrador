/**
 * breedingData.ts
 * Stores egg groups, compatibility, and mappings.
 */
import type { ItemId } from '@/data/inventory/items';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { MILLISECONDS_PER_HOUR } from '@/logic/constants/gameplay';
import type { PokemonIVs } from '@/types/pokemon/pokemon';

const EGG_GROUP_IDS = [
  'monster',
  'water1',
  'water2',
  'water3',
  'bug',
  'flying',
  'ground',
  'fairy',
  'plant',
  'humanshape',
  'mineral',
  'indeterminate',
  'dragon',
  'ditto',
  'no-eggs'
] as const;

export type EggGroupId = (typeof EGG_GROUP_IDS)[number];

export const EGG_GROUPS: Partial<Record<PokemonSpeciesId, readonly EggGroupId[]>> = {
  abra: ['humanshape'],
  aerodactyl: ['flying'],
  alakazam: ['humanshape'],
  arbok: ['dragon', 'ground'],
  arcanine: ['ground'],
  articuno: ['no-eggs'],
  beedrill: ['bug'],
  bellsprout: ['plant'],
  blastoise: ['monster', 'water1'],
  bulbasaur: ['monster', 'plant'],
  butterfree: ['bug'],
  caterpie: ['bug'],
  chansey: ['fairy'],
  charizard: ['dragon', 'monster'],
  charmander: ['dragon', 'monster'],
  charmeleon: ['dragon', 'monster'],
  clefable: ['fairy'],
  clefairy: ['fairy'],
  cleffa: ['no-eggs'],
  cloyster: ['water3'],
  cubone: ['monster'],
  dewgong: ['ground', 'water1'],
  diglett: ['ground'],
  ditto: ['ditto'],
  dodrio: ['flying'],
  doduo: ['flying'],
  dragonair: ['dragon', 'water1'],
  dragonite: ['dragon', 'water1'],
  dratini: ['dragon', 'water1'],
  drowzee: ['humanshape'],
  dugtrio: ['ground'],
  eevee: ['ground'],
  ekans: ['dragon', 'ground'],
  electabuzz: ['humanshape'],
  electrode: ['mineral'],
  elekid: ['no-eggs'],
  exeggcute: ['plant'],
  exeggutor: ['plant'],
  farfetchd: ['flying', 'ground'],
  fearow: ['flying'],
  flareon: ['ground'],
  gastly: ['indeterminate'],
  gengar: ['indeterminate'],
  geodude: ['mineral'],
  gloom: ['plant'],
  golbat: ['flying'],
  goldeen: ['water2'],
  golduck: ['ground', 'water1'],
  golem: ['mineral'],
  graveler: ['mineral'],
  grimer: ['indeterminate'],
  growlithe: ['ground'],
  gyarados: ['dragon', 'water2'],
  haunter: ['indeterminate'],
  hitmonchan: ['humanshape'],
  hitmonlee: ['humanshape'],
  horsea: ['dragon', 'water1'],
  hypno: ['humanshape'],
  igglybuff: ['no-eggs'],
  ivysaur: ['monster', 'plant'],
  jigglypuff: ['fairy'],
  jolteon: ['ground'],
  jynx: ['humanshape'],
  kabuto: ['water1', 'water3'],
  kabutops: ['water1', 'water3'],
  kadabra: ['humanshape'],
  kakuna: ['bug'],
  kangaskhan: ['monster'],
  kingler: ['water3'],
  koffing: ['indeterminate'],
  krabby: ['water3'],
  lapras: ['monster', 'water1'],
  lickitung: ['monster'],
  machamp: ['humanshape'],
  machoke: ['humanshape'],
  machop: ['humanshape'],
  magby: ['no-eggs'],
  magikarp: ['dragon', 'water2'],
  magmar: ['humanshape'],
  magnemite: ['mineral'],
  magneton: ['mineral'],
  mankey: ['ground'],
  marowak: ['monster'],
  meowth: ['ground'],
  metapod: ['bug'],
  mew: ['no-eggs'],
  mewtwo: ['no-eggs'],
  moltres: ['no-eggs'],
  mrmime: ['humanshape'],
  muk: ['indeterminate'],
  nidoking: ['ground', 'monster'],
  nidoqueen: ['no-eggs'],
  nidoranf: ['ground', 'monster'],
  nidoranm: ['ground', 'monster'],
  nidorina: ['no-eggs'],
  nidorino: ['ground', 'monster'],
  ninetales: ['ground'],
  oddish: ['plant'],
  omanyte: ['water1', 'water3'],
  omastar: ['water1', 'water3'],
  onix: ['mineral'],
  paras: ['bug', 'plant'],
  parasect: ['bug', 'plant'],
  persian: ['ground'],
  pichu: ['no-eggs'],
  pidgeot: ['flying'],
  pidgeotto: ['flying'],
  pidgey: ['flying'],
  pikachu: ['fairy', 'ground'],
  pinsir: ['bug'],
  poliwag: ['water1'],
  poliwhirl: ['water1'],
  poliwrath: ['water1'],
  ponyta: ['ground'],
  porygon: ['mineral'],
  primeape: ['ground'],
  psyduck: ['ground', 'water1'],
  raichu: ['fairy', 'ground'],
  rapidash: ['ground'],
  raticate: ['ground'],
  rattata: ['ground'],
  rhydon: ['ground', 'monster'],
  rhyhorn: ['ground', 'monster'],
  sandshrew: ['ground'],
  sandslash: ['ground'],
  scyther: ['bug'],
  seadra: ['dragon', 'water1'],
  seaking: ['water2'],
  seel: ['ground', 'water1'],
  shellder: ['water3'],
  slowbro: ['monster', 'water1'],
  slowpoke: ['monster', 'water1'],
  smoochum: ['no-eggs'],
  snorlax: ['monster'],
  spearow: ['flying'],
  squirtle: ['monster', 'water1'],
  starmie: ['water3'],
  staryu: ['water3'],
  tangela: ['plant'],
  tauros: ['ground'],
  tentacool: ['water3'],
  tentacruel: ['water3'],
  togepi: ['no-eggs'],
  tyrogue: ['no-eggs'],
  vaporeon: ['ground'],
  venomoth: ['bug'],
  venonat: ['bug'],
  venusaur: ['monster', 'plant'],
  victreebel: ['plant'],
  vileplume: ['plant'],
  voltorb: ['mineral'],
  vulpix: ['ground'],
  wartortle: ['monster', 'water1'],
  weedle: ['bug'],
  weepinbell: ['plant'],
  weezing: ['indeterminate'],
  wigglytuff: ['fairy'],
  zapdos: ['no-eggs'],
  zubat: ['flying']
};

import { COMPAT_TEXT } from '@/data/breeding/breedingConstants';
export { COMPAT_TEXT };

export const EGG_GROUP_TRANSLATIONS: Record<EggGroupId, string> = {
  monster: 'Monstruo',
  water1: 'Agua 1',
  water2: 'Agua 2',
  water3: 'Agua 3',
  bug: 'Bicho',
  flying: 'Volador',
  ground: 'Campo',
  fairy: 'Hada',
  plant: 'Planta',
  humanshape: 'Humanoide',
  mineral: 'Mineral',
  indeterminate: 'Amorfo',
  dragon: 'Dragón',
  ditto: 'Ditto',
  'no-eggs': 'Desconocido'
};

export const BABY_MAP: Partial<Record<PokemonSpeciesId, PokemonSpeciesId>> = {
  // Baby mappings from any stage in line to baby form
  pikachu: 'pichu',
  raichu: 'pichu',
  raichualola: 'pichu',
  clefairy: 'cleffa',
  clefable: 'cleffa',
  jigglypuff: 'igglybuff',
  wigglytuff: 'igglybuff',
  electabuzz: 'elekid',
  electivire: 'elekid',
  magmar: 'magby',
  magmortar: 'magby',
  jynx: 'smoochum',
  hitmonlee: 'tyrogue',
  hitmonchan: 'tyrogue',
  hitmontop: 'tyrogue',
  chansey: 'happiny',
  blissey: 'happiny',
  mrmime: 'mimejr',
  mrmimegalar: 'mimejr',
  mrrime: 'mimejr',
  snorlax: 'munchlax',
  marill: 'azurill',
  azumarill: 'azurill',
  wobbuffet: 'wynaut',
  sudowoodo: 'bonsly',
  roselia: 'budew',
  roserade: 'budew',
  chimecho: 'chingling',
  mantine: 'mantyke',
  lucario: 'riolu',
  togetic: 'togepi',
  togekiss: 'togepi',
  toxtricity: 'toxel',
  toxtricitylowkey: 'toxel'
};

/**
 * Probability and Inheritance Constants
 */
export const BREEDING_CONSTANTS = {
  MASUDA_MULTIPLIER: 1.5, // Multiplies shiny rate x1.5 if parents have different origins
  HIDDEN_ABILITY_CHANCE: 0.6, // 60% chance to inherit ability from current slot (mother/ditto)
  NATURE_INHERIT_CHANCE: 1.0 // 100% with Everstone (migrated from Gen 4+ for QoL)
} as const;

export type BreedingConstantKey = keyof typeof BREEDING_CONSTANTS;

export const POWER_ITEM_STAT_MAP: Readonly<Partial<Record<ItemId, keyof PokemonIVs>>> =
  Object.freeze({
    powerweight: 'hp',
    powerbracer: 'atk',
    powerbelt: 'def',
    powerlens: 'spa',
    powerband: 'spd',
    poweranklet: 'spe'
  });

export const POWER_ITEM_BY_STAT: Readonly<Record<keyof PokemonIVs, ItemId>> = Object.freeze({
  hp: 'powerweight',
  atk: 'powerbracer',
  def: 'powerbelt',
  spa: 'powerlens',
  spd: 'powerband',
  spe: 'poweranklet'
});

export const POWER_ITEM_IDS = [
  'powerweight',
  'powerbracer',
  'powerbelt',
  'powerlens',
  'powerband',
  'poweranklet'
] as const satisfies readonly ItemId[];

export const DAYCARE_BERRY_IDS = [
  'berrybronze',
  'berrysilver',
  'berrygold'
] as const satisfies readonly ItemId[];

export type DaycareBerryId = (typeof DAYCARE_BERRY_IDS)[number];

export const DAYCARE_BERRY_POOLS_BY_TIER: Readonly<{
  novice: readonly DaycareBerryId[];
  apprentice: readonly DaycareBerryId[];
  veteran: readonly DaycareBerryId[];
}> = Object.freeze({
  novice: ['berrybronze'],
  apprentice: ['berrybronze', 'berrysilver'],
  veteran: ['berrysilver', 'berrygold']
});

const DAYCARE_BERRY_ID_SET: ReadonlySet<string> = new Set(DAYCARE_BERRY_IDS); // runtime-set: Fast O(1) membership lookup set

export function isDaycareBerryId(id: string): id is DaycareBerryId {
  return DAYCARE_BERRY_ID_SET.has(id);
}

export const DAYCARE_BERRY_REDUCTION_RATIO: Readonly<Record<DaycareBerryId, number>> =
  Object.freeze({
    berrybronze: 0.1,
    berrysilver: 0.3,
    berrygold: 0.5
  });

export const MAX_DAYCARE_BERRY_REDUCTION_RATIO = 0.5 as const;

const EGG_SPAWN_LOW_COMPAT_HOURS = 8 as const;
const EGG_SPAWN_MID_COMPAT_HOURS = 4 as const;
const EGG_SPAWN_HIGH_COMPAT_HOURS = 2 as const;

export const EGG_SPAWN_INTERVAL_MS: Record<number, number> = {
  1: MILLISECONDS_PER_HOUR * EGG_SPAWN_LOW_COMPAT_HOURS, // Low interest: 8h
  2: MILLISECONDS_PER_HOUR * EGG_SPAWN_MID_COMPAT_HOURS, // Compatible: 4h
  3: MILLISECONDS_PER_HOUR * EGG_SPAWN_HIGH_COMPAT_HOURS // Very compatible: 2h
};

export const MAX_DAYCARE_BERRY_REDUCTION_MS = Math.round(
  MILLISECONDS_PER_HOUR * EGG_SPAWN_LOW_COMPAT_HOURS * MAX_DAYCARE_BERRY_REDUCTION_RATIO
);
