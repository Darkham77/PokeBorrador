import { defineStore } from 'pinia';
import { ref } from 'vue';

import { requireMapRouteId } from '@/data/world/map-assets';
import { logger } from '@/logic/utils/logger';
import { getServerInstant } from '@/logic/utils/timeUtils';
import {
  computeDeterministicRoamingBird,
  getCurrentRoamingBirdWindow,
  getRoamingBirdDisplayName,
  getRoamingBirdHint,
  requireRoamingBirdId,
  type GlobalRoamingBirdSpawn
} from '@/logic/war/roamingBirdEngine';
import { useGameStore } from '@/stores/game';
import { useRadioStore } from '@/stores/radio';
import { requireISODateKey } from '@/types/system/game';

interface RawRoamingBirdRow {
  id: string;
  spawn_date: string;
  slot_index: number;
  species_id: string;
  route_id: string;
  starts_at: string;
  ends_at: string;
}

function isRawRoamingBirdRow(raw: unknown): raw is RawRoamingBirdRow {
  if (typeof raw !== 'object' || raw === null) return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.spawn_date === 'string' &&
    typeof r.slot_index === 'number' &&
    typeof r.species_id === 'string' &&
    typeof r.route_id === 'string' &&
    typeof r.starts_at === 'string' &&
    typeof r.ends_at === 'string'
  );
}

export const useRoamingBirdStore = defineStore('roamingBird', () => {
  const activeBird = ref<GlobalRoamingBirdSpawn | null>(null);
  const lastAnnouncedSpawnId = ref<string | null>(null);
  let inFlightPromise: Promise<GlobalRoamingBirdSpawn | null> | null = null;

  async function refreshActiveRoamingBird(announce = true): Promise<GlobalRoamingBirdSpawn | null> {
    if (inFlightPromise) return inFlightPromise;

    inFlightPromise = (async () => {
      const win = getCurrentRoamingBirdWindow(getServerInstant());
      const det = computeDeterministicRoamingBird(win.spawnDate, win.slotIndex);

      try {
        const { data, error } = await useGameStore().db.rpc('get_or_create_active_roaming_bird', {
          p_spawn_id: win.spawnKey,
          p_spawn_date: win.spawnDate,
          p_slot_index: win.slotIndex,
          p_species_id: det.speciesId,
          p_route_id: det.routeId,
          p_starts_at: win.startsAt,
          p_ends_at: win.endsAt
        });

        if (error || !isRawRoamingBirdRow(data)) {
          logger.warn('RoamingBird', 'Failed to fetch active roaming bird', error);
          return activeBird.value;
        }

        const normalized: GlobalRoamingBirdSpawn = {
          id: data.id,
          spawnDate: requireISODateKey(data.spawn_date),
          slotIndex: data.slot_index,
          speciesId: requireRoamingBirdId(data.species_id),
          routeId: requireMapRouteId(data.route_id),
          startsAt: data.starts_at,
          endsAt: data.ends_at
        };

        const changed = activeBird.value?.id !== normalized.id;
        activeBird.value = normalized;

        if (announce && changed && lastAnnouncedSpawnId.value !== normalized.id) {
          lastAnnouncedSpawnId.value = normalized.id;
          useRadioStore().broadcast({
            kind: 'roaming_bird',
            birdName: getRoamingBirdDisplayName(normalized.speciesId),
            hint: getRoamingBirdHint(normalized.routeId)
          });
        }

        return normalized;
      } catch (err) {
        logger.warn('RoamingBird', 'Error refreshing active roaming bird', err);
        return activeBird.value;
      } finally {
        inFlightPromise = null;
      }
    })();

    return inFlightPromise;
  }

  return {
    activeBird,
    refreshActiveRoamingBird
  };
});
