// scripts/e2e/fuzzer/runners/run_breeding_fuzzer.ts
import fs from 'node:fs/promises';
import path from 'node:path';

import { isMainModule } from '@francogp/auditor';
import { Dex, type GenderName } from '@pkmn/sim';
import { defineCommand, runMain } from 'citty';

import {
  requirePokemonSpeciesId,
  isPokemonSpeciesId,
  type PokemonSpeciesId
} from '../../../../src/data/pokemon/pokedex.ts';
import { isEnabledPokemonId } from '../../../../src/data/system/constants.ts';
import { checkCompatibility } from '../../../../src/logic/breeding/breedingEngine.ts';
import {
  calculateInheritance,
  inheritAbilitySlot,
  inheritNature,
  inheritMoves
} from '../../../../src/logic/breeding/breedingInheritance.ts';
import {
  MAX_LEARNED_MOVES_SLOTS,
  MAX_SINGLE_STAT_IV
} from '../../../../src/logic/constants/gameplay.ts';
import { makePokemon } from '../../../../src/logic/pokemon/pokemonFactory.ts';
import { pokemonDataProvider } from '../../../../src/logic/providers/pokemonDataProvider.ts';
import type {
  BreedingCompatibility,
  Pokemon,
  PokemonGender,
  PokemonIVs
} from '../../../../src/types/pokemon/pokemon.ts';
import { POKEMON_STAT_KEYS } from '../../../../src/types/pokemon/pokemon.ts';

const REPORT_FILE = path.resolve(
  process.cwd(),
  'scripts/e2e/results/fuzzer_breeding_coverage_report.json'
);

function fixedGenderOrUndefined(dexGender: GenderName): PokemonGender | undefined {
  if (dexGender === 'N') return null;
  if (dexGender === 'M') return 'm';
  if (dexGender === 'F') return 'f';
  return undefined;
}

function resolvePairGenders(
  dexGenderA: GenderName,
  dexGenderB: GenderName,
  pairParity: number
): [PokemonGender, PokemonGender] {
  const fixedA = fixedGenderOrUndefined(dexGenderA);
  const fixedB = fixedGenderOrUndefined(dexGenderB);

  if (fixedA !== undefined && fixedB !== undefined) {
    return [fixedA, fixedB];
  }
  if (fixedA !== undefined && fixedB === undefined) {
    if (fixedA === 'm') return ['m', 'f'];
    if (fixedA === 'f') return ['f', 'm'];
    return [null, pairParity === 0 ? 'm' : 'f'];
  }
  if (fixedA === undefined && fixedB !== undefined) {
    if (fixedB === 'm') return ['f', 'm'];
    if (fixedB === 'f') return ['m', 'f'];
    return [pairParity === 0 ? 'f' : 'm', null];
  }
  return pairParity === 0 ? ['m', 'f'] : ['f', 'm'];
}

function createMockPoke(speciesName: string, gender: PokemonGender, customId: number): Pokemon {
  const speciesId = requirePokemonSpeciesId(Dex.toID(speciesName));
  const speciesAbilities = pokemonDataProvider.getSpeciesAbilities(speciesId);
  const chosenAbility =
    customId === 2 && speciesAbilities.length > 1
      ? speciesAbilities[speciesAbilities.length - 1]!
      : (speciesAbilities[0] ?? 'overgrow');
  const ivs: PokemonIVs =
    customId === 1
      ? { hp: 31, atk: 30, def: 29, spa: 28, spd: 27, spe: 26 }
      : { hp: 5, atk: 6, def: 7, spa: 8, spd: 9, spe: 10 };
  return {
    uid: `mock-${speciesName}-${customId}`,
    id: speciesId,
    name: speciesName,
    level: 50,
    gender,
    ability: chosenAbility,
    nature: customId === 1 ? 'adamant' : 'modest',
    ivs,
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    moves: [{ id: 'pound', name: 'Destructor', pp: 35, maxPP: 35 }],
    hp: 100,
    maxHp: 100,
    atk: 50,
    def: 50,
    spa: 50,
    spd: 50,
    spe: 50,
    status: '',
    exp: 0,
    expNeeded: 100,
    isShiny: false,
    type: 'normal'
  };
}

function verifyCompatibleCross(
  pA: Pokemon,
  pB: Pokemon,
  comp: BreedingCompatibility,
  seenEnabledEggSpecies: Set<PokemonSpeciesId>
): string | null {
  if (pA.gender === pB.gender && pA.id !== 'ditto' && pB.id !== 'ditto') {
    return `[Error] Cruce compatible con mismo género sin Ditto: ${pA.name} x ${pB.name}`;
  }

  const eggSpecies = comp.eggSpecies;
  if (!eggSpecies || !comp.motherId) {
    return `[Error] eggSpecies o motherId indefinido para cruce compatible: ${pA.name} x ${pB.name}`;
  }

  if (!Dex.species.get(eggSpecies).exists) {
    return `[Error] Especie de huevo resultante '${eggSpecies}' no existe en el Dex de Showdown: ${pA.name} x ${pB.name}`;
  }

  if (isEnabledPokemonId(eggSpecies)) {
    seenEnabledEggSpecies.add(eggSpecies);
  }

  const nat = inheritNature(pA, pB, 'everstone', null);
  if (nat !== pA.nature) {
    return `[Error] Everstone falló: esperado '${pA.nature}', obtenido '${nat}' en cruce ${pA.name} x ${pB.name}`;
  }

  const ivs = calculateInheritance(pA, pB, 'powerweight', 'destinyknot');
  if (ivs.hp !== pA.ivs.hp) {
    return `[Error] Power Weight falló en cruce ${pA.name} x ${pB.name}`;
  }

  for (const s of POKEMON_STAT_KEYS) {
    const val = ivs[s];
    const minParent = Math.min(pA.ivs[s], pB.ivs[s]);
    if (val < 0 || val > MAX_SINGLE_STAT_IV) {
      return `[Error] IV fuera de rango [0-${MAX_SINGLE_STAT_IV}] en stat '${s}': valor ${val} en cruce ${pA.name} x ${pB.name}`;
    }
    if (s !== 'hp' && val < minParent) {
      return `[Error] Destiny Knot violó invariante sin deriva negativa en '${s}': ${val} < min(${pA.ivs[s]}, ${pB.ivs[s]}) en ${pA.name} x ${pB.name}`;
    }
  }

  const babyAbilities = pokemonDataProvider.getSpeciesAbilities(eggSpecies);
  const inheritedSlot = inheritAbilitySlot(pA, pB, eggSpecies, () => 0.1);
  const randomSlot = inheritAbilitySlot(pA, pB, eggSpecies, () => 0.9);
  if (
    babyAbilities.length > 0 &&
    (inheritedSlot < 0 ||
      inheritedSlot >= babyAbilities.length ||
      randomSlot < 0 ||
      randomSlot >= babyAbilities.length)
  ) {
    return `[Error] Slot de habilidad fuera de rango (${inheritedSlot}/${randomSlot}) para ${eggSpecies}`;
  }

  const inheritedMoves = inheritMoves(pA, pB, eggSpecies);
  if (inheritedMoves.length > MAX_LEARNED_MOVES_SLOTS) {
    return `[Error] Demasiados movimientos heredados (${inheritedMoves.length}) en cruce ${pA.name} x ${pB.name}`;
  }
  for (const mId of inheritedMoves) {
    if (!Dex.moves.get(mId).exists) {
      return `[Error] Movimiento heredado '${mId}' no existe en el Dex de Showdown en cruce ${pA.name} x ${pB.name}`;
    }
  }

  return null;
}

function verifyEnabledEggSpeciesHatch(
  seenEnabledEggSpecies: Set<PokemonSpeciesId>,
  errors: string[]
): { verifiedCount: number; failedCount: number } {
  let verifiedCount = 0;
  let failedCount = 0;

  for (const eggSpecies of seenEnabledEggSpecies) {
    const babyAbilities = pokemonDataProvider.getSpeciesAbilities(eggSpecies);
    for (let slot = 0; slot < babyAbilities.length; slot++) {
      const ivs: PokemonIVs = {
        hp: MAX_SINGLE_STAT_IV,
        atk: 28,
        def: 24,
        spa: 20,
        spd: 16,
        spe: MAX_SINGLE_STAT_IV
      };
      const hatched = makePokemon(eggSpecies, 1, {
        abilitySlot: slot,
        ivs,
        nature: 'adamant',
        obtainedMethod: 'egg'
      });
      if (!hatched) {
        errors.push(`[Error] makePokemon devolvió null para eggSpecies '${eggSpecies}'`);
        failedCount++;
        continue;
      }
      if (hatched.ability !== babyAbilities[slot]) {
        errors.push(
          `[Error] makePokemon ignoró abilitySlot=${slot} en '${eggSpecies}': esperado '${babyAbilities[slot]}', obtenido '${hatched.ability}'`
        );
        failedCount++;
        continue;
      }
      if (hatched.heldItem !== null) {
        errors.push(
          `[Error] Huevo de '${eggSpecies}' nació con objeto salvaje '${hatched.heldItem}'`
        );
        failedCount++;
        continue;
      }
      if (hatched.ivs.hp !== MAX_SINGLE_STAT_IV || hatched.ivs.spe !== MAX_SINGLE_STAT_IV) {
        errors.push(`[Error] makePokemon no respetó options.ivs en '${eggSpecies}'`);
        failedCount++;
        continue;
      }
    }
    verifiedCount++;
  }

  return { verifiedCount, failedCount };
}

async function runBreedingFuzzer(): Promise<void> {
  const errors: string[] = []; // no-domain: Non-domain utility collection or data structure
  const warnings: string[] = []; // no-domain: Non-domain utility collection or data structure

  const speciesList = Array.from(Dex.species.all()).filter(
    (s) => s.exists && s.eggGroups && isPokemonSpeciesId(Dex.toID(s.name))
  );

  let totalSimulations = 0;
  let compatibleCount = 0;
  let incompatibleCount = 0;
  let passed = 0;
  let failed = 0;
  const seenEnabledEggSpecies = new Set<PokemonSpeciesId>(); // runtime-set: Fast O(1) membership lookup set

  console.log(
    `🧬 Iniciando Fuzzer Matricial Completo: Cruzando todas las ${speciesList.length} especies entre sí (${speciesList.length * speciesList.length} combinaciones)...`
  );

  for (let i = 0; i < speciesList.length; i++) {
    const sA = speciesList[i]!;

    for (let j = 0; j < speciesList.length; j++) {
      const sB = speciesList[j]!;
      totalSimulations++;

      const [genderA, genderB] = resolvePairGenders(sA.gender, sB.gender, (i + j) % 2);
      const pA = createMockPoke(sA.name, genderA, 1);
      const pB = createMockPoke(sB.name, genderB, 2);

      try {
        const comp = checkCompatibility(pA, pB);
        if (comp.level > 0) {
          compatibleCount++;
          const crossErr = verifyCompatibleCross(pA, pB, comp, seenEnabledEggSpecies);
          if (crossErr) {
            errors.push(crossErr);
            failed++;
          } else {
            passed++;
          }
        } else {
          incompatibleCount++;
          passed++;
        }
      } catch (err: unknown) {
        errors.push(`[Excepción] Falló cruce ${pA.name} x ${pB.name}: ${(err as Error).message}`);
        failed++;
      }
    }
  }

  const hatchAudit = verifyEnabledEggSpeciesHatch(seenEnabledEggSpecies, errors);
  failed += hatchAudit.failedCount;

  const report = {
    generatedAt: Temporal.Now.zonedDateTimeISO().toString(),
    summary: {
      total: totalSimulations,
      passed,
      failed,
      compatibleCount,
      incompatibleCount,
      hatchedSpeciesVerified: hatchAudit.verifiedCount
    },
    errors: errors.slice(0, 100),
    warnings
  };

  await fs.mkdir(path.dirname(REPORT_FILE), { recursive: true });
  await fs.writeFile(REPORT_FILE, JSON.stringify(report, null, 2), 'utf8');

  console.log(`💾 Reporte matricial guardado en: ${REPORT_FILE}`);
  console.log(`  Crianza Matricial Completa :  ${passed} PASS / ${failed} FAIL / 0 UNTESTED`);
  console.log(
    `  └─ Total cruces analizados: ${totalSimulations} | Especies eclosionadas verificadas: ${hatchAudit.verifiedCount}`
  );
  console.log(`  └─ Compatibles: ${compatibleCount} | Incompatibles: ${incompatibleCount}`);

  if (failed > 0 || errors.length > 0) {
    throw new Error(`Fuzzer Matricial de Breeding falló con ${failed} errores.`);
  }
}

export const command = defineCommand({
  meta: {
    name: 'run-breeding-fuzzer',
    description: 'Fuzzer matricial de compatibilidad de crianza Pokémon'
  },
  async run() {
    await runBreedingFuzzer();
  }
});
if (isMainModule(import.meta.url)) {
  runMain(command);
}
export { runBreedingFuzzer };
