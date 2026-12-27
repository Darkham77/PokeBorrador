/**
 * src/logic/auth/saveSanitizer.ts
 *
 * Validation, sanitization, and data integrity checks for SaveData payloads.
 * Protects trust boundaries against corrupted fields and UID duplicates.
 */

import { normalizeRuntimePokemonGender } from '@/logic/auth/savePokemonSerializer.ts';
import { validatePokemon } from '@/logic/pokemon/pokemonFactory';
import { checkPokemonLegality } from '@/logic/pokemon/pokemonLegality';
import { logger } from '@/logic/utils/logger';
import { validateSaveData, type SaveDataDto } from '@/logic/validation/schemas';
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { GameState } from '@/types/system/game';

interface ValidationCache {
  lastBoxHash: string;
  lastValidatedBox: Pokemon[];
}

const boxValidationCache: ValidationCache = {
  lastBoxHash: '',
  lastValidatedBox: []
};

export interface ValidateAndSanitizeResult {
  valid: boolean;
  data?: SaveDataDto;
  hadDuplicates?: boolean;
  issues: string[]; // domain-ok: Open dynamic text or non-domain string payload
  error?: string; // domain-ok: Open dynamic text or non-domain string payload
}

import {
  sanitizeNumericFields,
  sanitizeInventoryQuantities,
  filterDuplicateUids,
  sanitizeMarketSoldIds
} from './saveSanitizerHelpers.ts';

function validateCachedSaveData(
  data: GameState | SaveDataDto | Record<string, unknown>
): ReturnType<typeof validateSaveData> {
  const rawData =
    typeof data === 'object' && data !== null ? (data as { box?: (Pokemon | null)[] }) : {};
  const rawBox = Array.isArray(rawData.box) ? rawData.box : [];
  const currentBoxHash = rawBox
    .map((p) =>
      p
        ? [
            p.uid,
            p.level,
            p.exp,
            p.hp,
            p.vigor ?? '',
            p.maxVigor ?? '',
            p.heldItem ?? '',
            p.nature ?? '',
            p.ability ?? '',
            p.friendship ?? '',
            p.isShiny ? 1 : 0,
            p.status ?? '',
            p.isIllegal ? 1 : 0,
            p.onDefense ? 1 : 0,
            p.onMission ? 1 : 0,
            p.onEvent ? 1 : 0,
            p.inDaycare ? 1 : 0,
            JSON.stringify(p.ivs ?? {}),
            JSON.stringify(p.hyperTrainedIvs ?? {}),
            JSON.stringify(p.evs ?? {}),
            (p.moves ?? []).map((m) => (m ? `${m.id}:${m.pp}` : '')).join('|')
          ].join('_')
        : ''
    )
    .join(',');
  const isBoxDirty =
    !boxValidationCache.lastBoxHash ||
    currentBoxHash !== boxValidationCache.lastBoxHash ||
    boxValidationCache.lastValidatedBox.length !== rawBox.length;

  if (!isBoxDirty && boxValidationCache.lastValidatedBox.length > 0) {
    const testData = { ...data, box: [] };
    const parsedResult = validateSaveData(testData);
    if (parsedResult.success) {
      parsedResult.output.box = rawBox as typeof parsedResult.output.box;
    }
    return parsedResult;
  }

  const parsedResult = validateSaveData(data);
  if (parsedResult.success) {
    boxValidationCache.lastBoxHash = currentBoxHash;
    boxValidationCache.lastValidatedBox = parsedResult.output.box as Pokemon[];
  }
  return parsedResult;
}

function validatePokemonEntry(
  p: SaveDataDto['team'][number] | null,
  listName: string,
  uids: Set<string>,
  duplicateUids: Set<string>,
  issues: string[],
  isDebugMode: boolean
): void {
  if (!p) return;
  if (p.uid) {
    if (uids.has(p.uid)) {
      duplicateUids.add(p.uid);
      issues.push(`Duplicado de UID detectado: ${p.uid} (${p.name}) en ${listName}`);
    }
    uids.add(p.uid);
  }

  const legality = checkPokemonLegality(p as Pokemon, { allowUnreleased: isDebugMode });
  if (!legality.isLegal) {
    (p as Pokemon).isIllegal = true;
    (p as Pokemon).illegalReasons = legality.issues;
    issues.push(
      `[SAVE] Pokémon ilegal en ${listName}: ${p.name} (UID: ${p.uid}) - ${legality.issues.join('; ')}`
    );
    return;
  }

  (p as Pokemon).isIllegal = false;
  (p as Pokemon).illegalReasons = [];
  validatePokemon(p as Pokemon, isDebugMode);
}

export function validateAndSanitize(
  data: GameState | SaveDataDto | Record<string, unknown>
): ValidateAndSanitizeResult {
  if (!data) {
    return { valid: false, issues: [], error: 'No data' };
  }

  const issues: string[] = []; // no-domain: Non-domain utility collection or data structure
  const parsedResult = validateCachedSaveData(data);

  if (!parsedResult.success) {
    const errorMsg = parsedResult.issues
      .map((i) => {
        const rawKey = i.path?.[0]?.key;
        const key =
          typeof rawKey === 'string' || typeof rawKey === 'number' ? String(rawKey) : 'campo';
        return `${key}: ${i.message}`;
      })
      .join(', ');
    logger.error('SAVE', 'Error de validación estructural crítico:', parsedResult.issues);
    return {
      valid: false,
      issues: parsedResult.issues.map((i) => i.message),
      error: 'Error de validación: ' + errorMsg
    };
  }

  const sanitizedData = parsedResult.output;
  sanitizedData.team?.forEach(normalizeRuntimePokemonGender);
  sanitizedData.box?.forEach((p) => {
    if (p) normalizeRuntimePokemonGender(p);
  });

  sanitizeMarketSoldIds(sanitizedData);
  sanitizeNumericFields(sanitizedData, issues);
  sanitizeInventoryQuantities(sanitizedData.inventory, issues);

  const uids = new Set<string>();
  const duplicateUids = new Set<string>();
  const isDebugMode =
    (typeof globalThis.window !== 'undefined' &&
      Boolean(globalThis.__VITE_DEBUG__ || globalThis.location?.search?.includes('debug'))) ||
    (typeof import.meta !== 'undefined' && Boolean(import.meta.env?.DEV));

  try {
    sanitizedData.team?.forEach((p) =>
      validatePokemonEntry(p, 'equipo', uids, duplicateUids, issues, isDebugMode)
    );
    sanitizedData.box?.forEach((p) =>
      validatePokemonEntry(p, 'caja', uids, duplicateUids, issues, isDebugMode)
    );
  } catch (err) {
    logger.error('SAVE', 'Error crítico en estructura de Pokémon al sanitizar/validar:', err);
    return {
      valid: false,
      issues,
      error: `Error de estructura de Pokémon: ${(err as Error).message}`
    };
  }

  if (duplicateUids.size > 0) {
    filterDuplicateUids(sanitizedData);
  }

  return {
    valid: true,
    data: sanitizedData,
    hadDuplicates: duplicateUids.size > 0,
    issues
  };
}
