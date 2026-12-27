import { createDomainSet } from '@francogp/auditor/domain';
import { computed, type ComputedRef, type Ref } from 'vue';

import type { RouteSpawnsProps } from '@/composables/modals/useRouteSpawnsCalculation';
import { FISHING_ROD_META } from '@/logic/adventure/fishingRodHelpers';
import { resolveFishingPoolForTier } from '@/logic/encounters/fishingEncounterHelper';
import { safeParse, type EventConfig } from '@/logic/events/eventEngine';
import {
  getSpawnStatus,
  getSharedShinyEventLines,
  getSpawnCommonTooltipLines,
  createPopulatedRouteSpawnItem,
  type RouteSpawnMappedItem
} from '@/logic/utils/routeSpawnHelpers';
import { useEventStore } from '@/stores/events';
import { useGameStore } from '@/stores/game';
import { useUIStore } from '@/stores/ui';
import type { FishingRodTier } from '@/types/world/adventure';

import { sortRouteSpawnItems } from './routeSpawnsCalculationHelper.ts';

const RAINY_WEATHERS = createDomainSet(['rain', 'heavy_rain', 'storm', 'thunderstorm'] as const);

export function useRouteSpawnsFishing(
  props: RouteSpawnsProps,
  selectedTier: Ref<FishingRodTier>
): {
  fishingSpawns: ComputedRef<RouteSpawnMappedItem[]>;
  getFishingSpawnTooltip: (poke: RouteSpawnMappedItem) => { title: string; description: string };
} {
  const gameStore = useGameStore();
  const eventStore = useEventStore();
  const uiStore = useUIStore();

  const fishingSpawns = computed(() => {
    if (!props.map.fishing) return [];

    const tier = selectedTier.value;
    const resolved = resolveFishingPoolForTier(
      props.map,
      tier,
      props.weather,
      (id) => eventStore.getSpeciesBonuses(id)?.rate ?? 1
    );
    if (!resolved) return [];

    const seenPokedex = gameStore.state.seenPokedex || [];
    const caughtPokedex = gameStore.state.pokedex || [];

    return resolved.entries
      .map((entry) => {
        const percentage =
          resolved.totalWeight > 0 ? (entry.weight / resolved.totalWeight) * 100 : 0;
        const basePercentage =
          resolved.totalBaseWeight > 0 ? (entry.baseWeight / resolved.totalBaseWeight) * 100 : 0;
        const diff = percentage - basePercentage;

        const isBuffed = !entry.isVisitor && !entry.isExclusive && entry.weatherMultiplier > 1.0;
        const isDebuffed =
          !entry.isVisitor &&
          !entry.isExclusive &&
          entry.weatherMultiplier < 1.0 &&
          entry.weatherMultiplier > 0;
        const isBlocked = entry.weatherMultiplier === 0;

        const { spawnType: initialSpawnType, statusClass } = getSpawnStatus({
          isVisitor: entry.isVisitor,
          isExclusive: entry.isExclusive,
          isBlocked,
          isInCurrentCycle: true,
          isBuffed,
          isDebuffed
        });
        const spawnType = initialSpawnType === 'Común' ? 'Pesca' : initialSpawnType;

        const speciesBonuses = eventStore.getSpeciesBonuses(entry.id);

        return createPopulatedRouteSpawnItem({
          id: entry.id,
          percentage,
          baseRate: entry.baseWeight,
          basePercentage,
          diff,
          spawnType,
          statusClass,
          multiplier: entry.weatherMultiplier,
          debugPokedexMode: uiStore.debugPokedexMode,
          seenPokedex,
          caughtPokedex,
          speciesBonuses
        });
      })
      .sort(sortRouteSpawnItems);
  });

  function getFishingSpawnTooltip(poke: RouteSpawnMappedItem): {
    title: string;
    description: string;
  } {
    const lines: string[] = [];
    const meta = FISHING_ROD_META[selectedTier.value];
    lines.push(`Probabilidad Base (${meta.label}): ${poke.basePercentage.toFixed(1)}%`);
    lines.push(`• ${meta.bonusSummary}`);

    if (RAINY_WEATHERS.has(props.weather)) {
      lines.push('• Clima (Lluvia): x1.20 a la tasa de pesca general');
    }
    lines.push(...getSpawnCommonTooltipLines(poke, props.weather));
    const eventFishingBonus = eventStore.globalMultipliers?.fishing || 1;
    if (eventFishingBonus !== 1) {
      const activeFishingEvents = eventStore.activeEvents.filter((e) => {
        const cfg = safeParse(e.config) as EventConfig;
        return Boolean(cfg?.fishingMult);
      });
      const eventNames = activeFishingEvents.map((e) => e.name).join(', ');
      lines.push(
        `• Evento Semanal (${eventNames}): x${eventFishingBonus.toFixed(1)} de probabilidad general`
      );
    }

    lines.push(...getSharedShinyEventLines(poke.id, eventStore));

    return {
      title: `DETALLES DE PESCA (${meta.label.toUpperCase()})`,
      description: lines.join('\n')
    };
  }

  return {
    fishingSpawns,
    getFishingSpawnTooltip
  };
}
