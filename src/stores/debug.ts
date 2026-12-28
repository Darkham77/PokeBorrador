import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';

import { testResetShowdownWorker } from '@/logic/battle/showdownWorkerClient';
import {
  DEBUG_TRAINER_CHANCE_PERCENT,
  DEBUG_GUARDIAN_CHANCE_PERCENT
} from '@/logic/constants/encounters.ts';
import { supabase } from '@/logic/db/supabase';
import { pokemonDebugService } from '@/logic/debug/pokemonDebugService';
import { logger } from '@/logic/utils/logger';
import type { DebugTool } from '@/types/system/debug.ts';

import { useAuthStore } from './auth.ts';
import { useBattleStore } from './battle/battle.ts';
import { registerBattleTools } from './debug/sections/battleTools.ts';
import { registerItemTools } from './debug/sections/itemTools.ts';
import { registerMapTools } from './debug/sections/mapTools.ts';
import { registerPokeTools } from './debug/sections/pokeTools.ts';
// Section Registrations
import { registerStatsTools } from './debug/sections/statsTools.ts';
import { registerSystemTools } from './debug/sections/systemTools.ts';
import { registerTimeTools } from './debug/sections/timeTools.ts';
import { useGameStore } from './game.ts';
import { useMapStore } from './map.ts';

export const useDebugStore = defineStore('debug', () => {
  const auth = useAuthStore();
  const game = useGameStore();

  const tools = ref<DebugTool[]>([]);

  const isE2E =
    (typeof globalThis.window !== 'undefined' &&
      Boolean((globalThis as { __E2E__?: boolean }).__E2E__)) ||
    (typeof process !== 'undefined' && process.env.VITE_E2E === 'true');

  // Triple-locked local debug access: impossible in production builds, cloud servers, or non-admin accounts.
  const canAccess = computed(() => {
    // Touch reactive auth fields so computed re-evaluates after server selection or login
    const currentRole = auth.user?.role;
    const hasReactiveAuthContext = Boolean(auth.user?.id) || auth.sessionMode === 'offline';
    const serverUrl = supabase.config?.url;
    let isLocalHostServer = false;
    if (serverUrl) {
      try {
        const { hostname } = new URL(serverUrl);
        isLocalHostServer = hostname === 'localhost' || hostname === '127.0.0.1';
      } catch {
        isLocalHostServer = false;
      }
    }
    const isDevLocalAdmin =
      import.meta.env.DEV && hasReactiveAuthContext && isLocalHostServer && currentRole === 'admin';
    return isE2E || auth.sessionMode === 'offline' || isDevLocalAdmin;
  });

  // True for offline mode OR online admins — used to show advanced info (tooltips, spawn details)
  // without requiring the full debug panel (which needs __VITE_DEBUG__ active)
  const isAdminOrOffline = computed(() => {
    return isE2E || auth.sessionMode === 'offline' || auth.user?.role === 'admin';
  });

  function securityCheck(): boolean {
    if (isE2E) return true;
    if (auth.sessionMode === 'online' && auth.user?.role !== 'admin') {
      logger.error(
        'SECURITY',
        'Unauthorized debug access detected. Banning user and force logout.'
      );
      const userId = auth.user?.id;
      if (userId) {
        const db = game.db;
        if (db) {
          db.from('profiles')
            .update({
              is_banned: true,
              ban_reason: 'Intento de uso indebido de herramientas de debug'
            })
            .eq('id', userId)
            .then(() => {
              logger.success('SECURITY', 'DB Ban applied.');
            })
            .catch((err: unknown) => {
              logger.error('SECURITY', 'Failed to apply DB ban', err);
            });
        }
      }
      auth.logout().catch((err: unknown) => {
        logger.error('AUTH', 'Failed to logout on security violation', err);
      });
      return false;
    }
    return true;
  }

  const trainerChance50 = ref(false);
  const forceRival = ref(false);
  const forceGuardian80 = ref(false);
  const forceShiny100 = ref(false);
  const fastRankedDelay = ref(false);

  // Configurable Spawn & Minigames Rates (null = default game calculation)
  const forceEncounterType = ref<'none' | 'wild' | 'trainer' | 'rival' | 'fishing' | 'archaeology'>(
    'none'
  );
  const shinyRateOverride = ref<number | null>(null);
  const trainerChancePct = ref<number | null>(null);
  const rivalChancePct = ref<number | null>(null);
  const guardianChancePct = ref<number | null>(null);
  const defenderChancePct = ref<number | null>(null);
  const fishingChancePct = ref<number | null>(null);
  const archaeologyChancePct = ref<number | null>(null);
  const huntGrassChancePct = ref<number | null>(null);
  const huntSurfChancePct = ref<number | null>(null);

  const debugMultipliers = ref({
    shiny: 1,
    trainer: 1,
    fishing: 1,
    rival: 1
  });

  function resetSpawnDefaults(): void {
    forceEncounterType.value = 'none';
    shinyRateOverride.value = null;
    trainerChancePct.value = null;
    rivalChancePct.value = null;
    guardianChancePct.value = null;
    defenderChancePct.value = null;
    fishingChancePct.value = null;
    archaeologyChancePct.value = null;
    huntGrassChancePct.value = null;
    huntSurfChancePct.value = null;
    trainerChance50.value = false;
    forceRival.value = false;
    forceGuardian80.value = false;
    forceShiny100.value = false;
    updateGlobalProxy();
  }

  function register(config: DebugTool): void {
    if (tools.value.some((t) => t.id === config.id)) return;
    tools.value.push(config);
    updateGlobalProxy();
  }

  function updateGlobalProxy(): void {
    const globalTarget =
      typeof globalThis.window !== 'undefined'
        ? globalThis
        : typeof globalThis !== 'undefined'
          ? globalThis
          : undefined;
    if (!globalTarget) return;
    if (!canAccess.value) {
      delete globalTarget.__VITE_DEBUG__;
      return;
    }
    // Preserve existing sub-objects (e.g. .battle from setupBattleDebug).
    // Only add/update the flat tool commands without wiping the whole object.
    if (!globalTarget.__VITE_DEBUG__) globalTarget.__VITE_DEBUG__ = {};

    // Bind reactive state directly to the window object so static logic can access them
    if (globalTarget.__VITE_DEBUG__) {
      Reflect.set(
        globalTarget.__VITE_DEBUG__,
        'trainerChance50',
        trainerChance50.value || trainerChancePct.value === DEBUG_TRAINER_CHANCE_PERCENT
      );
      Reflect.set(
        globalTarget.__VITE_DEBUG__,
        'forceRival',
        forceRival.value || rivalChancePct.value === 100
      );
      Reflect.set(
        globalTarget.__VITE_DEBUG__,
        'forceGuardian80',
        forceGuardian80.value || guardianChancePct.value === DEBUG_GUARDIAN_CHANCE_PERCENT
      );
      Reflect.set(
        globalTarget.__VITE_DEBUG__,
        'forceShiny100',
        forceShiny100.value || shinyRateOverride.value === 1
      );
      Reflect.set(globalTarget.__VITE_DEBUG__, 'shinyRateOverride', shinyRateOverride.value);
      Reflect.set(globalTarget.__VITE_DEBUG__, 'trainerChancePct', trainerChancePct.value);
      Reflect.set(globalTarget.__VITE_DEBUG__, 'rivalChancePct', rivalChancePct.value);
      Reflect.set(globalTarget.__VITE_DEBUG__, 'guardianChancePct', guardianChancePct.value);
      Reflect.set(globalTarget.__VITE_DEBUG__, 'defenderChancePct', defenderChancePct.value);
      Reflect.set(globalTarget.__VITE_DEBUG__, 'fishingChancePct', fishingChancePct.value);
      Reflect.set(globalTarget.__VITE_DEBUG__, 'archaeologyChancePct', archaeologyChancePct.value);
      Reflect.set(globalTarget.__VITE_DEBUG__, 'huntGrassChancePct', huntGrassChancePct.value);
      Reflect.set(globalTarget.__VITE_DEBUG__, 'huntSurfChancePct', huntSurfChancePct.value);
      Reflect.set(
        globalTarget.__VITE_DEBUG__,
        'forceEncounterType',
        forceEncounterType.value === 'none' ? undefined : forceEncounterType.value
      );
      Reflect.set(globalTarget.__VITE_DEBUG__, 'fastRankedDelay', fastRankedDelay.value);
      Reflect.set(globalTarget.__VITE_DEBUG__, 'multipliers', debugMultipliers.value);
    }

    // Expose stores and debug utilities required by E2E simulations
    Reflect.set(globalTarget.__VITE_DEBUG__, 'useBattleStore', useBattleStore);
    Reflect.set(globalTarget.__VITE_DEBUG__, 'useGameStore', useGameStore);
    Reflect.set(globalTarget.__VITE_DEBUG__, 'useMapStore', useMapStore);
    Reflect.set(globalTarget.__VITE_DEBUG__, 'testResetShowdownWorker', testResetShowdownWorker);
    Reflect.set(globalTarget.__VITE_DEBUG__, 'pokemonDebugService', pokemonDebugService);

    tools.value.forEach((tool) => {
      Reflect.set(globalTarget.__VITE_DEBUG__!, tool.command, (...args: unknown[]) => {
        if (securityCheck()) {
          const fn = tool.action as (...a: unknown[]) => unknown;
          return fn(...args);
        }
        return undefined;
      });
    });
  }

  function init(): void {
    logger.debug('DEBUG', 'Initializing debug tools (Modular)...');

    // Synchronous registrations (fastest availability)
    registerStatsTools({ register });
    registerMapTools({ register });
    registerPokeTools({ register });
    registerTimeTools({ register });
    registerItemTools({ register });
    registerBattleTools({ register });
    registerSystemTools({ register });

    updateGlobalProxy();
  }

  watch(
    [
      trainerChance50,
      debugMultipliers,
      forceRival,
      forceGuardian80,
      forceShiny100,
      fastRankedDelay,
      forceEncounterType,
      shinyRateOverride,
      trainerChancePct,
      rivalChancePct,
      guardianChancePct,
      defenderChancePct,
      fishingChancePct,
      archaeologyChancePct
    ],
    () => {
      updateGlobalProxy();
    },
    { deep: true, flush: 'sync' }
  );

  watch(canAccess, () => updateGlobalProxy());

  init();

  return {
    tools,
    canAccess,
    isAdminOrOffline,
    securityCheck,
    register,
    updateGlobalProxy,
    trainerChance50,
    forceRival,
    forceGuardian80,
    forceShiny100,
    fastRankedDelay,
    shinyRateOverride,
    trainerChancePct,
    rivalChancePct,
    guardianChancePct,
    defenderChancePct,
    fishingChancePct,
    archaeologyChancePct,
    huntGrassChancePct,
    huntSurfChancePct,
    resetSpawnDefaults
  };
});
