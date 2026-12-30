<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioRouteGateEditor.vue
 *
 * INLINE ROUTE GATE EDITOR FOR CONTINENT STUDIO
 *
 * Allows authoring composable `RouteGateRule` conditions (HMs, min gym badges 1..8,
 * key items, story flags, time-of-day windows, AND/OR mode, custom block message)
 * directly on any `RouteEdge` so changes apply live in Croquis Kanto and persist in map JSON.
 */

import { computed, ref, watch } from 'vue';

import { DAY_PHASES, type DayPhase } from '@/types/system/time';
import type { RegionGateLogicMode, RegionGateScope } from '@/types/world/regionPackage';

import { formatRouteGateConditionLabel } from '../../logic/adventure/routeGateEvaluator.ts';
import {
  CONTINENT_ADVENTURE_HM_IDS,
  type ContinentAdventureHmId
} from '../../types/adventure/continentAdventureTypes.ts';
import {
  ROUTE_GATE_CONDITION_KINDS,
  ROUTE_GATE_DAY_PHASE_LABELS,
  ROUTE_GATE_KEY_ITEM_LIST,
  ROUTE_GATE_STORY_FLAG_LIST,
  type RouteGateCondition,
  type RouteGateConditionKind,
  type RouteGateKeyItemId,
  type RouteGateObstaclePosition,
  type RouteGateRule,
  type RouteGateStoryFlagId
} from '../../types/adventure/routeGateTypes.ts';

const MIN_BADGE_THRESHOLD = 1;
const MAX_BADGE_THRESHOLD = 8;

const CONDITION_KIND_LABELS: Readonly<Record<RouteGateConditionKind, string>> = {
  hm: 'MO / Equipo',
  min_badges: 'Medallas mínimas',
  item: 'Objeto clave',
  story_flag: 'Evento / Flag',
  time_of_day: 'Horario'
};

const props = defineProps<{
  readonly routeId: string;
  readonly routeLabel: string;
  readonly fromNodeLabel: string;
  readonly toNodeLabel: string;
  readonly defaultScope: RegionGateScope;
  readonly gate?: RouteGateRule;
}>();

const emit = defineEmits<(e: 'update', gate: RouteGateRule | undefined) => void>();

const selectedKind = ref<RouteGateConditionKind>('min_badges');
const selectedHm = ref<ContinentAdventureHmId>('Corte');
const selectedBadgeCount = ref<number>(1);
const selectedKeyItem = ref<RouteGateKeyItemId>('pokeflauta');
const selectedStoryFlag = ref<RouteGateStoryFlagId>('snorlax_despierto');
const selectedDayPhase = ref<DayPhase>('night');
const customMessage = ref<string>(props.gate?.blockMessage ?? '');
const obsPosX = ref<string>(
  props.gate?.obstaclePosition ? String(props.gate.obstaclePosition.x) : ''
);
const obsPosY = ref<string>(
  props.gate?.obstaclePosition ? String(props.gate.obstaclePosition.y) : ''
);

watch(
  () => props.gate?.blockMessage,
  (nextMsg) => {
    customMessage.value = nextMsg ?? '';
  }
);

watch(
  () => props.gate?.obstaclePosition,
  (nextPos) => {
    obsPosX.value = nextPos ? String(nextPos.x) : '';
    obsPosY.value = nextPos ? String(nextPos.y) : '';
  },
  { deep: true }
);

const conditions = computed<readonly RouteGateCondition[]>(() => props.gate?.conditions ?? []);
const logicMode = computed<RegionGateLogicMode>(() => props.gate?.mode ?? 'all');
const activeScope = computed<RegionGateScope>(() => props.gate?.scope ?? props.defaultScope);

function emitRule(
  nextConditions: readonly RouteGateCondition[],
  nextMode: RegionGateLogicMode = logicMode.value,
  nextMessage: string = customMessage.value,
  nextScope: RegionGateScope = activeScope.value,
  nextObstaclePos: RouteGateObstaclePosition | null | undefined = props.gate?.obstaclePosition
): void {
  if (nextConditions.length === 0) {
    emit('update', undefined);
    return;
  }
  const trimmedMsg = nextMessage.trim();
  const resolvedPos = nextObstaclePos ?? undefined;
  emit('update', {
    mode: nextMode,
    scope: nextScope,
    conditions: nextConditions,
    ...(trimmedMsg ? { blockMessage: trimmedMsg } : {}),
    ...(resolvedPos
      ? { obstaclePosition: { x: Math.round(resolvedPos.x), y: Math.round(resolvedPos.y) } }
      : {}),
    ...(props.gate?.extraObstaclePositions?.length
      ? { extraObstaclePositions: [...props.gate.extraObstaclePositions] }
      : {})
  });
}

function applyObstaclePosition(): void {
  if (conditions.value.length === 0) return;
  const x = Number.parseInt(obsPosX.value, 10);
  const y = Number.parseInt(obsPosY.value, 10);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  emitRule(conditions.value, logicMode.value, customMessage.value, activeScope.value, { x, y });
}

function resetObstaclePosition(): void {
  obsPosX.value = '';
  obsPosY.value = '';
  if (conditions.value.length === 0) return;
  emitRule(conditions.value, logicMode.value, customMessage.value, activeScope.value, null);
}

function setScope(scope: RegionGateScope): void {
  if (conditions.value.length === 0) return;
  emitRule(conditions.value, logicMode.value, customMessage.value, scope);
}

function buildPendingCondition(): RouteGateCondition {
  switch (selectedKind.value) {
    case 'hm':
      return { kind: 'hm', hmId: selectedHm.value };
    case 'min_badges': {
      const clamped = Math.max(
        MIN_BADGE_THRESHOLD,
        Math.min(MAX_BADGE_THRESHOLD, Math.round(selectedBadgeCount.value))
      );
      return { kind: 'min_badges', count: clamped };
    }
    case 'item':
      return { kind: 'item', itemId: selectedKeyItem.value };
    case 'story_flag':
      return { kind: 'story_flag', flagId: selectedStoryFlag.value };
    case 'time_of_day':
      return { kind: 'time_of_day', allowed: [selectedDayPhase.value] };
  }
}

function addCondition(): void {
  const nextCond = buildPendingCondition();
  emitRule([...conditions.value, nextCond]);
}

function removeCondition(index: number): void {
  const next = conditions.value.filter((_, idx) => idx !== index);
  emitRule(next);
}

function setMode(mode: RegionGateLogicMode): void {
  emitRule(conditions.value, mode);
}

function applyCustomMessage(): void {
  if (conditions.value.length === 0) return;
  emitRule(conditions.value, logicMode.value, customMessage.value);
}

function clearAllConditions(): void {
  customMessage.value = '';
  emit('update', undefined);
}
</script>

<template>
  <div :id="`studio-route-gate-editor-${routeId}`" class="gate-editor">
    <div class="gate-editor-head">
      <span class="gate-editor-title">🔒 Bloqueo: {{ routeLabel }}</span>
      <button
        v-if="conditions.length > 0"
        :id="`btn-gate-clear-${routeId}`"
        type="button"
        class="gate-clear-btn"
        @click="clearAllConditions"
      >
        Quitar todo
      </button>
    </div>

    <div v-if="conditions.length > 0" class="gate-scope-block">
      <span class="gate-mini-label">Tramo bloqueado:</span>
      <div class="gate-scope-grid">
        <button
          :id="`btn-gate-scope-from-${routeId}`"
          type="button"
          class="gate-mode-btn"
          :class="{ 'is-active': activeScope === 'from_to_route' }"
          @click="setScope('from_to_route')"
        >
          {{ fromNodeLabel }} ↔ Ruta
        </button>
        <button
          :id="`btn-gate-scope-to-${routeId}`"
          type="button"
          class="gate-mode-btn"
          :class="{ 'is-active': activeScope === 'route_to_to' }"
          @click="setScope('route_to_to')"
        >
          Ruta ↔ {{ toNodeLabel }}
        </button>
        <button
          :id="`btn-gate-scope-both-${routeId}`"
          type="button"
          class="gate-mode-btn"
          :class="{ 'is-active': activeScope === 'both' }"
          @click="setScope('both')"
        >
          Toda la ruta
        </button>
      </div>
    </div>

    <div v-if="conditions.length > 1" class="gate-mode-row">
      <span class="gate-mini-label">Regla:</span>
      <button
        :id="`btn-gate-mode-all-${routeId}`"
        type="button"
        class="gate-mode-btn"
        :class="{ 'is-active': logicMode === 'all' }"
        @click="setMode('all')"
      >
        Todas (Y)
      </button>
      <button
        :id="`btn-gate-mode-any-${routeId}`"
        type="button"
        class="gate-mode-btn"
        :class="{ 'is-active': logicMode === 'any' }"
        @click="setMode('any')"
      >
        Cualquiera (O)
      </button>
    </div>

    <ul v-if="conditions.length > 0" class="gate-cond-list">
      <li v-for="(cond, idx) in conditions" :key="idx" class="gate-cond-chip">
        <span class="gate-cond-text">{{ formatRouteGateConditionLabel(cond) }}</span>
        <button
          :id="`btn-gate-rm-${routeId}-${idx}`"
          type="button"
          class="gate-chip-del"
          title="Eliminar condición"
          @click="removeCondition(idx)"
        >
          ✕
        </button>
      </li>
    </ul>

    <div class="gate-add-row">
      <select
        :id="`select-gate-kind-${routeId}`"
        v-model="selectedKind"
        class="gate-select"
        aria-label="Tipo de bloqueo"
      >
        <option v-for="kind in ROUTE_GATE_CONDITION_KINDS" :key="kind" :value="kind">
          {{ CONDITION_KIND_LABELS[kind] }}
        </option>
      </select>

      <select
        v-if="selectedKind === 'hm'"
        :id="`select-gate-hm-${routeId}`"
        v-model="selectedHm"
        class="gate-select"
        aria-label="MO requerida"
      >
        <option v-for="hm in CONTINENT_ADVENTURE_HM_IDS" :key="hm" :value="hm">{{ hm }}</option>
      </select>

      <input
        v-else-if="selectedKind === 'min_badges'"
        :id="`input-gate-badges-${routeId}`"
        v-model.number="selectedBadgeCount"
        type="number"
        :min="MIN_BADGE_THRESHOLD"
        :max="MAX_BADGE_THRESHOLD"
        class="gate-num-input"
        aria-label="Medallas mínimas"
      />

      <select
        v-else-if="selectedKind === 'item'"
        :id="`select-gate-item-${routeId}`"
        v-model="selectedKeyItem"
        class="gate-select"
        aria-label="Objeto clave requerido"
      >
        <option v-for="item in ROUTE_GATE_KEY_ITEM_LIST" :key="item.id" :value="item.id">
          {{ item.emoji }} {{ item.label }}
        </option>
      </select>

      <select
        v-else-if="selectedKind === 'story_flag'"
        :id="`select-gate-flag-${routeId}`"
        v-model="selectedStoryFlag"
        class="gate-select"
        aria-label="Evento requerido"
      >
        <option v-for="flag in ROUTE_GATE_STORY_FLAG_LIST" :key="flag.id" :value="flag.id">
          {{ flag.emoji }} {{ flag.label }}
        </option>
      </select>

      <select
        v-else
        :id="`select-gate-time-${routeId}`"
        v-model="selectedDayPhase"
        class="gate-select"
        aria-label="Horario permitido"
      >
        <option v-for="phase in DAY_PHASES" :key="phase" :value="phase">
          {{ ROUTE_GATE_DAY_PHASE_LABELS[phase] }}
        </option>
      </select>

      <button
        :id="`btn-gate-add-${routeId}`"
        type="button"
        class="gate-add-btn"
        @click="addCondition"
      >
        + Agregar
      </button>
    </div>

    <div v-if="conditions.length > 0" class="gate-msg-row">
      <input
        :id="`input-gate-msg-${routeId}`"
        v-model="customMessage"
        type="text"
        class="gate-msg-input"
        placeholder="Mensaje personalizado (opcional)..."
        aria-label="Mensaje de bloqueo"
        @blur="applyCustomMessage"
        @keydown.enter="applyCustomMessage"
      />
    </div>

    <div v-if="conditions.length > 0" class="gate-pos-row">
      <span class="gate-mini-label">
        📍 Obstáculo:
        {{
          props.gate?.obstaclePosition
            ? `(${props.gate.obstaclePosition.x}, ${props.gate.obstaclePosition.y})`
            : 'Automática'
        }}
      </span>
      <div class="gate-pos-inputs">
        <input
          :id="`input-gate-pos-x-${routeId}`"
          v-model="obsPosX"
          type="number"
          class="gate-num-input"
          placeholder="X"
          aria-label="Coordenada X del obstáculo"
          @change="applyObstaclePosition"
        />
        <input
          :id="`input-gate-pos-y-${routeId}`"
          v-model="obsPosY"
          type="number"
          class="gate-num-input"
          placeholder="Y"
          aria-label="Coordenada Y del obstáculo"
          @change="applyObstaclePosition"
        />
        <button
          v-if="props.gate?.obstaclePosition"
          :id="`btn-gate-pos-reset-${routeId}`"
          type="button"
          class="gate-mode-btn"
          title="Volver a posición automática"
          @click="resetObstaclePosition"
        >
          Reset
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.gate-editor {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  padding: $spacing-xs;
  border: 1px solid var(--slate-600);
  border-radius: $radius-md;
  background: var(--slate-900);
}

.gate-editor-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
}

.gate-editor-title {
  color: var(--amber-300);
  font-size: var(--font-11);
  font-weight: $font-weight-bold;
}

.gate-clear-btn {
  padding: $spacing-2xs $spacing-xs;
  border: 1px solid var(--red-500, #ef4444);
  border-radius: $radius-sm;
  background: transparent;
  color: var(--red-400, #f87171);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  cursor: pointer;
}

.gate-mode-row {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
}

.gate-scope-block {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
}

.gate-scope-grid {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-2xs;
}

.gate-mini-label {
  color: var(--slate-400);
  font-size: var(--font-10);
}

.gate-mode-btn {
  padding: $spacing-2xs $spacing-xs;
  border: 1px solid var(--slate-600);
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--slate-300);
  font-size: var(--font-10);
  cursor: pointer;

  &.is-active {
    background: color-mix(in sRGB, var(--sky) 22%, var(--slate-800));
    color: var(--white);
    font-weight: $font-weight-bold;
    border-color: var(--sky);
  }
}

.gate-cond-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  margin: 0;
  padding: 0;
  list-style: none;
}

.gate-cond-chip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-2xs $spacing-xs;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--slate-100);
  font-size: var(--font-11);
}

.gate-cond-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gate-chip-del {
  padding: 0 $spacing-2xs;
  border: none;
  background: transparent;
  color: var(--slate-400);
  font-size: var(--font-11);
  cursor: pointer;

  &:hover {
    color: var(--red-400, #f87171);
  }
}

.gate-add-row {
  display: flex;
  align-items: center;
  gap: $spacing-2xs;
}

.gate-select {
  padding: $spacing-2xs $spacing-xs;
  border: 1px solid var(--slate-600);
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--slate-100);
  font-size: var(--font-11);
  flex: 1;
  min-inline-size: 0;
}

.gate-num-input {
  padding: $spacing-2xs $spacing-xs;
  border: 1px solid var(--slate-600);
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--slate-100);
  font-size: var(--font-11);
  text-align: center;
  min-inline-size: 0;
  inline-size: 56px;
}

.gate-msg-row {
  display: flex;
}

.gate-pos-row {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
}

.gate-pos-inputs {
  display: flex;
  align-items: center;
  gap: $spacing-2xs;
}

.gate-msg-input {
  padding: $spacing-2xs $spacing-xs;
  border: 1px solid var(--slate-600);
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--slate-100);
  font-size: var(--font-11);
  min-inline-size: 0;
  inline-size: 100%;
}

.gate-add-btn {
  padding: 0 $spacing-xs;
  border: 1px solid var(--sky);
  border-radius: $radius-sm;
  background: color-mix(in sRGB, var(--sky) 20%, var(--slate-800));
  color: var(--white);
  font-size: var(--font-11);
  font-weight: $font-weight-bold;
  flex-shrink: 0;
  block-size: 28px;
  cursor: pointer;
}
</style>
