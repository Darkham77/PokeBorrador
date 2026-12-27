import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { SPECIES_GENDERS } from '@/data/pokemon/speciesGenders.ts';
import type { PokemonGender, Pokemon } from '@/types/pokemon/pokemon';

/**
 * Canonical gender normalizer accepting typed runtime/Dex values or raw persisted strings.
 */
export function normalizePokemonGender(gender: string | null | undefined): PokemonGender {
  if (gender === 'm' || gender === 'M') return 'm';
  if (gender === 'f' || gender === 'F') return 'f';
  return null;
}

export function isGenderlessSpeciesId(id: PokemonSpeciesId): boolean {
  return SPECIES_GENDERS[id] === 'N';
}

export function isSingleGenderSpeciesId(id: PokemonSpeciesId): boolean {
  const rule = SPECIES_GENDERS[id];
  return rule === 'N' || rule === 'M' || rule === 'F';
}

export function assignGender(id: PokemonSpeciesId): PokemonGender {
  const rule = SPECIES_GENDERS[id];
  if (rule === 'N') return null;
  if (rule === 'M') return 'm';
  if (rule === 'F') return 'f';
  if (typeof rule === 'number') {
    return Math.random() < rule ? 'm' : 'f';
  }
  return Math.random() < 0.5 ? 'm' : 'f';
}

export function ensurePokemonGender(p: Pokemon): boolean {
  if (!p) return false;
  if (isGenderlessSpeciesId(p.id)) {
    if (p.gender !== null) {
      p.gender = null;
      return true;
    }
    return false;
  }

  const normalized = normalizePokemonGender(p.gender);
  if (normalized !== null) {
    if (p.gender !== normalized) {
      p.gender = normalized;
      return true;
    }
    return false;
  }

  p.gender = assignGender(p.id);
  return true;
}
