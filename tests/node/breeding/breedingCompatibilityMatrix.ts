/**
 * tests/node/breeding/breedingCompatibilityMatrix.ts
 *
 * Declarative 42-case breeding compatibility matrix covering all 15 egg groups,
 * M×F & F×M slot orientations, single-gender & genderless + Ditto pairs,
 * Gen 2 enabled babies vs Gen 4 disabled babies, and canonical incompatibilities.
 */

import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import type { PokemonGender } from '@/types/pokemon/pokemon';

export interface CrossCase {
  readonly label: string;
  readonly spA: PokemonSpeciesId;
  readonly genA: PokemonGender;
  readonly spB: PokemonSpeciesId;
  readonly genB: PokemonGender;
  readonly expectedLevel: number;
  readonly expectedEgg?: PokemonSpeciesId;
  readonly expectedMother?: PokemonSpeciesId;
}

export const COMPATIBILITY_MATRIX: readonly CrossCase[] = [
  {
    label: 'monster same-species M×F (bulbasaur)',
    spA: 'bulbasaur',
    genA: 'm',
    spB: 'bulbasaur',
    genB: 'f',
    expectedLevel: 3,
    expectedEgg: 'bulbasaur',
    expectedMother: 'bulbasaur'
  },
  {
    label: 'monster cross-species F×M (venusaur F × charizard M)',
    spA: 'venusaur',
    genA: 'f',
    spB: 'charizard',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'bulbasaur',
    expectedMother: 'venusaur'
  },
  {
    label: 'monster cross-species M×F (bulbasaur M × blastoise F)',
    spA: 'bulbasaur',
    genA: 'm',
    spB: 'blastoise',
    genB: 'f',
    expectedLevel: 2,
    expectedEgg: 'squirtle',
    expectedMother: 'blastoise'
  },
  {
    label: 'water1 cross-species F×M (lapras F × dragonite M)',
    spA: 'lapras',
    genA: 'f',
    spB: 'dragonite',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'lapras',
    expectedMother: 'lapras'
  },
  {
    label: 'water1 cross-species M×F (poliwag M × seadra F)',
    spA: 'poliwag',
    genA: 'm',
    spB: 'seadra',
    genB: 'f',
    expectedLevel: 2,
    expectedEgg: 'horsea',
    expectedMother: 'seadra'
  },
  {
    label: 'water2 cross-species F×M (gyarados F × seaking M)',
    spA: 'gyarados',
    genA: 'f',
    spB: 'seaking',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'magikarp',
    expectedMother: 'gyarados'
  },
  {
    label: 'water3 cross-species M×F (krabby M × cloyster F)',
    spA: 'krabby',
    genA: 'm',
    spB: 'cloyster',
    genB: 'f',
    expectedLevel: 2,
    expectedEgg: 'shellder',
    expectedMother: 'cloyster'
  },
  {
    label: 'bug cross-species F×M (scyther F × pinsir M)',
    spA: 'scyther',
    genA: 'f',
    spB: 'pinsir',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'scyther',
    expectedMother: 'scyther'
  },
  {
    label: 'bug same-species M×F (butterfree)',
    spA: 'butterfree',
    genA: 'm',
    spB: 'butterfree',
    genB: 'f',
    expectedLevel: 3,
    expectedEgg: 'caterpie',
    expectedMother: 'butterfree'
  },
  {
    label: 'flying cross-species F×M (pidgeot F × dodrio M)',
    spA: 'pidgeot',
    genA: 'f',
    spB: 'dodrio',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'pidgey',
    expectedMother: 'pidgeot'
  },
  {
    label: 'ground cross-species M×F (arcanine M × vaporeon F)',
    spA: 'arcanine',
    genA: 'm',
    spB: 'vaporeon',
    genB: 'f',
    expectedLevel: 2,
    expectedEgg: 'eevee',
    expectedMother: 'vaporeon'
  },
  {
    label: 'ground cross-species F×M (ninetales F × jolteon M)',
    spA: 'ninetales',
    genA: 'f',
    spB: 'jolteon',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'vulpix',
    expectedMother: 'ninetales'
  },
  {
    label: 'fairy baby resolution F×M (raichu F × clefable M -> pichu)',
    spA: 'raichu',
    genA: 'f',
    spB: 'clefable',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'pichu',
    expectedMother: 'raichu'
  },
  {
    label: 'fairy baby resolution M×F (pikachu M × clefable F -> cleffa)',
    spA: 'pikachu',
    genA: 'm',
    spB: 'clefable',
    genB: 'f',
    expectedLevel: 2,
    expectedEgg: 'cleffa',
    expectedMother: 'clefable'
  },
  {
    label: 'fairy baby resolution F×M (wigglytuff F × pikachu M -> igglybuff)',
    spA: 'wigglytuff',
    genA: 'f',
    spB: 'pikachu',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'igglybuff',
    expectedMother: 'wigglytuff'
  },
  {
    label: 'plant cross-species M×F (exeggutor M × vileplume F)',
    spA: 'exeggutor',
    genA: 'm',
    spB: 'vileplume',
    genB: 'f',
    expectedLevel: 2,
    expectedEgg: 'oddish',
    expectedMother: 'vileplume'
  },
  {
    label: 'humanshape baby resolution F×M (electabuzz F × alakazam M -> elekid)',
    spA: 'electabuzz',
    genA: 'f',
    spB: 'alakazam',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'elekid',
    expectedMother: 'electabuzz'
  },
  {
    label: 'humanshape baby resolution M×F (machamp M × magmar F -> magby)',
    spA: 'machamp',
    genA: 'm',
    spB: 'magmar',
    genB: 'f',
    expectedLevel: 2,
    expectedEgg: 'magby',
    expectedMother: 'magmar'
  },
  {
    label: 'humanshape female-only baby (jynx F × hypno M -> smoochum)',
    spA: 'jynx',
    genA: 'f',
    spB: 'hypno',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'smoochum',
    expectedMother: 'jynx'
  },
  {
    label: 'humanshape male-only + Ditto (hitmonlee M × ditto -> tyrogue)',
    spA: 'hitmonlee',
    genA: 'm',
    spB: 'ditto',
    genB: null,
    expectedLevel: 2,
    expectedEgg: 'tyrogue',
    expectedMother: 'hitmonlee'
  },
  {
    label: 'humanshape Ditto in slot A + hitmonchan M -> tyrogue',
    spA: 'ditto',
    genA: null,
    spB: 'hitmonchan',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'tyrogue',
    expectedMother: 'hitmonchan'
  },
  {
    label: 'mineral cross-species F×M (golem F × onix M)',
    spA: 'golem',
    genA: 'f',
    spB: 'onix',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'geodude',
    expectedMother: 'golem'
  },
  {
    label: 'indeterminate cross-species M×F (muk M × gengar F)',
    spA: 'muk',
    genA: 'm',
    spB: 'gengar',
    genB: 'f',
    expectedLevel: 2,
    expectedEgg: 'gastly',
    expectedMother: 'gengar'
  },
  {
    label: 'dragon cross-species F×M (dragonite F × arbok M)',
    spA: 'dragonite',
    genA: 'f',
    spB: 'arbok',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'dratini',
    expectedMother: 'dragonite'
  },
  {
    label: 'Gen 4 baby disabled: chansey F × clefairy M -> chansey',
    spA: 'chansey',
    genA: 'f',
    spB: 'clefairy',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'chansey',
    expectedMother: 'chansey'
  },
  {
    label: 'Gen 4 baby disabled: snorlax F × cubone M -> snorlax',
    spA: 'snorlax',
    genA: 'f',
    spB: 'cubone',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'snorlax',
    expectedMother: 'snorlax'
  },
  {
    label: 'Gen 4 baby disabled: mrmime F × machop M -> mrmime',
    spA: 'mrmime',
    genA: 'f',
    spB: 'machop',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'mrmime',
    expectedMother: 'mrmime'
  },
  {
    label: 'female-only kangaskhan F × marowak M',
    spA: 'kangaskhan',
    genA: 'f',
    spB: 'marowak',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'kangaskhan',
    expectedMother: 'kangaskhan'
  },
  {
    label: 'male-only tauros M × ditto',
    spA: 'tauros',
    genA: 'm',
    spB: 'ditto',
    genB: null,
    expectedLevel: 2,
    expectedEgg: 'tauros',
    expectedMother: 'tauros'
  },
  {
    label: 'nidoranf F × nidoranm M -> nidoranf',
    spA: 'nidoranf',
    genA: 'f',
    spB: 'nidoranm',
    genB: 'm',
    expectedLevel: 2,
    expectedEgg: 'nidoranf',
    expectedMother: 'nidoranf'
  },
  {
    label: 'genderless magnemite + ditto (slot A)',
    spA: 'magnemite',
    genA: null,
    spB: 'ditto',
    genB: null,
    expectedLevel: 2,
    expectedEgg: 'magnemite',
    expectedMother: 'magnemite'
  },
  {
    label: 'genderless ditto (slot A) + starmie',
    spA: 'ditto',
    genA: null,
    spB: 'starmie',
    genB: null,
    expectedLevel: 2,
    expectedEgg: 'staryu',
    expectedMother: 'starmie'
  },
  {
    label: 'genderless electrode + ditto',
    spA: 'electrode',
    genA: null,
    spB: 'ditto',
    genB: null,
    expectedLevel: 2,
    expectedEgg: 'voltorb',
    expectedMother: 'electrode'
  },
  {
    label: 'genderless porygon + ditto',
    spA: 'porygon',
    genA: null,
    spB: 'ditto',
    genB: null,
    expectedLevel: 2,
    expectedEgg: 'porygon',
    expectedMother: 'porygon'
  },
  {
    label: 'incompatible: ditto × ditto',
    spA: 'ditto',
    genA: null,
    spB: 'ditto',
    genB: null,
    expectedLevel: 0
  },
  {
    label: 'incompatible: mewtwo × ditto (no-eggs)',
    spA: 'mewtwo',
    genA: null,
    spB: 'ditto',
    genB: null,
    expectedLevel: 0
  },
  {
    label: 'incompatible: pichu × ditto (baby no-eggs)',
    spA: 'pichu',
    genA: 'f',
    spB: 'ditto',
    genB: null,
    expectedLevel: 0
  },
  {
    label: 'incompatible: nidoqueen × nidoranm (sterile no-eggs)',
    spA: 'nidoqueen',
    genA: 'f',
    spB: 'nidoranm',
    genB: 'm',
    expectedLevel: 0
  },
  {
    label: 'incompatible: nidorina × ditto (sterile no-eggs)',
    spA: 'nidorina',
    genA: 'f',
    spB: 'ditto',
    genB: null,
    expectedLevel: 0
  },
  {
    label: 'incompatible: same gender male × male (pikachu)',
    spA: 'pikachu',
    genA: 'm',
    spB: 'pikachu',
    genB: 'm',
    expectedLevel: 0
  },
  {
    label: 'incompatible: genderless without ditto (magnemite × staryu)',
    spA: 'magnemite',
    genA: null,
    spB: 'staryu',
    genB: null,
    expectedLevel: 0
  },
  {
    label: 'incompatible: disjoint egg groups (pidgey F × geodude M)',
    spA: 'pidgey',
    genA: 'f',
    spB: 'geodude',
    genB: 'm',
    expectedLevel: 0
  }
];
