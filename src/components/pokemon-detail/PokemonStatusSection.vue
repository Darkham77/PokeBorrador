<script setup lang="ts">
import { computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import PVTooltip from '@/components/common/PVTooltip.vue';
import { getNatureInfo } from '@/data/battle/natures';
import { MAX_POKEMON_LEVEL } from '@/data/system/constants';
import { MAXIMUM_FRIENDSHIP_VALUE, PERCENT_BASE_MULTIPLIER } from '@/logic/constants/gameplay';
import { getFriendshipTooltipDetails } from '@/logic/pokemon/friendshipLogic';
import { getVigor, getMaxVigor } from '@/logic/pokemon/pokemonUtils';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import type { Pokemon } from '@/types/pokemon/pokemon';

interface Props {
  pokemon: Pokemon;
  context?: string;
}

const props = withDefaults(defineProps<Props>(), {
  context: ''
});

const p = computed(() => props.pokemon);

const friendshipDetails = computed(() => getFriendshipTooltipDetails(p.value));
const friendshipSeal = computed(() => friendshipDetails.value.seal);
const friendshipPct = computed(
  () => (friendshipDetails.value.currentValue / MAXIMUM_FRIENDSHIP_VALUE) * 100
);

const friendshipTooltipDesc = computed(() => {
  const d = friendshipDetails.value;
  const quote = `«${d.evaluatorQuote}»`;
  const evo = `🚀 ${d.evolutionMessage}`;
  const battle = `⚔️ Retribución: ${d.returnPower} BP | Frustración: ${d.frustrationPower} BP`;
  const perks = `⭐ ${d.combatPerksSummary}`;
  return `${quote}\n\n${evo}\n${battle}\n${perks}`;
});

const HP_HIGH_THRESHOLD_PCT = 50;
const HP_MID_THRESHOLD_PCT = 25;

const getHpPct = (cur: number, max: number): number => (cur / max) * 100;
const getHpClass = (pct: number): string => {
  if (pct > HP_HIGH_THRESHOLD_PCT) return 'hp-high';
  if (pct > HP_MID_THRESHOLD_PCT) return 'hp-mid';
  return 'hp-low';
};

const getLevelPct = (level: number): number =>
  Math.min(100, Math.max(0, (level / MAX_POKEMON_LEVEL) * 100));

const expFillWidthPercent = computed(() => {
  const currentPoke = p.value;
  if (!currentPoke) return '0%';
  if (currentPoke.level >= MAX_POKEMON_LEVEL) return '100%';
  const needed = currentPoke.expNeeded || 1;
  const current = currentPoke.exp || 0;
  const pct = Math.min(
    PERCENT_BASE_MULTIPLIER,
    Math.max(0, (current / needed) * PERCENT_BASE_MULTIPLIER)
  );
  return `${pct}%`;
});

const getAbilityDesc = (ability: string): string => {
  if (!ability) return 'Habilidad especial de este Pokémon.';
  const data = pokemonDataProvider.getAbilityData(ability);
  return data ? data.desc : 'Habilidad especial de este Pokémon.';
};

const getAbilityName = (ability: string): string => {
  if (!ability) return '—';
  const data = pokemonDataProvider.getAbilityData(ability);
  return data ? data.name : ability;
};

const natureStyle = computed(() => {
  const info = getNatureInfo(p.value.nature);
  if (!info.up) return { color: '$gray' }; // Neutral gray

  type NatureStatUpKey = 'Ataque' | 'Defensa' | 'At. Esp' | 'Def. Esp' | 'Velocidad';
  const colors: Record<NatureStatUpKey, string> = {
    Ataque: '$red',
    Defensa: '$yellow',
    'At. Esp': 'Rgba(59, 139, 255, 1)',
    'Def. Esp': '$green',
    Velocidad: '$purple'
  };
  return { color: colors[info.up] || '$white' };
});

const abilityStyle = computed(() => ({
  color: '$green' // Special interactive green
}));
</script>

<template>
  <div class="status-container">
    <!-- General Info Grid -->
    <div class="info-grid">
      <PVTooltip
        title="NATURALEZA"
        :description="getNatureInfo(p.nature).desc"
        position="top"
        class="info-card nature-card"
      >
        <span class="label">Naturaleza</span>
        <div class="value-wrap">
          <span class="val interactive-val m-interactive-label" :style="natureStyle">{{
            getNatureInfo(p.nature).name || p.nature || 'Seria'
          }}</span>
        </div>
      </PVTooltip>

      <PVTooltip
        title="HABILIDAD"
        :description="getAbilityDesc(p.ability || '')"
        position="top"
        class="info-card ability-card"
      >
        <span class="label">Habilidad</span>
        <div class="value-wrap">
          <span class="val interactive-val m-interactive-label" :style="abilityStyle">{{
            getAbilityName(p.ability || '')
          }}</span>
        </div>
      </PVTooltip>

      <PVTooltip
        title="VIGOR"
        :description="
          p.obtainedMethod === 'egg'
            ? 'Determina cuántas veces puede reproducirse este Pokémon en la Guardería. Se consume al criar y NO se recupera de forma natural. Las crías nacidas de huevo comienzan con vigor inicial reducido a la mitad por desgaste genético, pero puede aumentarse usando Caramelos de Vigor.'
            : 'Determina cuántas veces puede reproducirse este Pokémon en la Guardería. Se consume al criar y NO se recupera.'
        "
        position="top"
        class="info-card vigor-card"
      >
        <span class="label">Vigor</span>
        <span class="val vigor-val"
          ><PVIcon name="bolt" :size="16" /><span
            >{{ getVigor(p) }}/{{ getMaxVigor(p) }}</span
          ></span
        >
      </PVTooltip>
    </div>

    <!-- Egg Born Badge -->
    <div v-if="p.obtainedMethod === 'egg'" class="egg-born-badge pixelated">
      <PVIcon name="egg" :size="16" /> Nacido de Huevo (Cría)
    </div>

    <!-- HP & EXP -->
    <div class="status-section glass-inset">
      <div class="bar-group">
        <div class="bar-header">
          <span>HP</span>
          <span>{{ p.hp }} / {{ p.maxHp }}</span>
        </div>
        <div class="progress-outer">
          <div
            class="progress-inner"
            :class="getHpClass(getHpPct(p.hp, p.maxHp))"
            :style="{ width: getHpPct(p.hp, p.maxHp) + '%' }"
          />
        </div>
      </div>

      <!-- BARRA DE NIVEL -->
      <PVTooltip
        tag="div"
        class="level-tooltip-block mt-12"
        :title="`NIVEL ${p.level} / ${MAX_POKEMON_LEVEL}`"
        :description="
          p.level >= MAX_POKEMON_LEVEL
            ? 'Este Pokémon ha alcanzado el nivel máximo permitido.'
            : `Nivel actual: ${p.level}. Faltan ${MAX_POKEMON_LEVEL - p.level} niveles para alcanzar el nivel máximo (${MAX_POKEMON_LEVEL}).`
        "
        position="top"
        :touch-instant="true"
      >
        <div class="bar-group level-group">
          <div class="bar-header">
            <span>NIVEL</span>
            <span v-if="p.level >= MAX_POKEMON_LEVEL" class="max-text"
              >Nv. {{ p.level }} / {{ MAX_POKEMON_LEVEL }} (MAX)</span
            >
            <span v-else class="level-text">Nv. {{ p.level }} / {{ MAX_POKEMON_LEVEL }}</span>
          </div>
          <div class="progress-outer level">
            <div class="progress-inner level-fill" :style="{ width: getLevelPct(p.level) + '%' }" />
          </div>
        </div>
      </PVTooltip>

      <!-- BARRA DE EXPERIENCIA -->
      <div class="bar-group mt-12">
        <div class="bar-header">
          <span>EXPERIENCIA</span>
          <span v-if="p.level >= MAX_POKEMON_LEVEL" class="max-text">MAX</span>
          <span v-else class="exp-text">{{ p.exp || 0 }} / {{ p.expNeeded || 0 }}</span>
        </div>
        <div class="progress-outer exp">
          <div class="progress-inner exp-fill" :style="{ width: expFillWidthPercent }" />
        </div>
      </div>

      <!-- AMISTAD / VÍNCULO BAR -->
      <PVTooltip
        tag="div"
        class="friendship-tooltip-block mt-12"
        :title="`${friendshipSeal.iconEmoji} ${friendshipSeal.label} (${friendshipDetails.currentValue}/255)`"
        :description="friendshipTooltipDesc"
        position="top"
        :touch-instant="true"
      >
        <div class="bar-group friendship-group">
          <div class="bar-header">
            <span>AMISTAD ({{ friendshipSeal.label }})</span>
            <span class="friendship-val">
              <span class="emoji">{{ friendshipSeal.iconEmoji }}</span>
              <span>{{ friendshipDetails.currentValue }} / 255</span>
            </span>
          </div>
          <div class="progress-outer friendship">
            <div
              class="progress-inner"
              :class="friendshipSeal.barGradientClass"
              :style="{ width: friendshipPct + '%' }"
            />
          </div>
        </div>
      </PVTooltip>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.glass-inset {
  padding: 0; // Remove padding
  border: none; // Remove frame
  background: none; // Remove frame
  margin-bottom: 0; // Standardized gap handled by parent or previous element
  box-shadow: none; // Remove frame
}

.friendship-tooltip-block,
.level-tooltip-block {
  display: block !important;
  width: 100%;
  cursor: help;
}

.bar-group {
  margin-bottom: 12px;

  &.friendship-group,
  &.level-group {
    margin-bottom: 0;
  }
}

.bar-header {
  @include pixelated;

  display: flex;
  justify-content: space-between;
  align-items: center;
  color: var(--white);
  font-size: var(--font-10);
  opacity: 0.9;
  margin-bottom: 6px;
}

.friendship-val {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
}

.progress-outer {
  height: 16px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-md;
  background: Rgb(0 0 0 / 40%);
  overflow: hidden;
  box-shadow: var(--shadow-inset-sm);
}

.progress-inner {
  @include will-animate(width);

  height: 100%;
  box-shadow: var(--shadow-glow-amber);
}

.hp-high {
  background: Linear-Gradient(90deg, Rgb(16 185 129 / 100%), Rgb(52 211 153 / 100%));
  color: Rgb(16 185 129 / 100%);
}

.hp-mid {
  background: Linear-Gradient(90deg, Rgb(245 158 11 / 100%), Rgb(251 191 36 / 100%));
  color: Rgb(245 158 11 / 100%);
}

.hp-low {
  background: Linear-Gradient(90deg, Rgb(239 68 68 / 100%), Rgb(248 113 113 / 100%));
  color: Rgb(239 68 68 / 100%);
}

.exp-fill {
  @include will-animate(width);

  background: Linear-Gradient(90deg, Rgb(139 92 246 / 100%), Rgb(168 85 247 / 100%));
  color: Rgb(139 92 246 / 100%);
}

.level-fill {
  @include will-animate(width);

  background: Linear-Gradient(90deg, var(--sky-dark), var(--sky), var(--blue-400));
  color: var(--sky);
}

.friendship-distrust {
  background: Linear-Gradient(90deg, var(--slate-600), var(--slate-500));
  color: var(--slate-500);
}

.friendship-sprout {
  background: Linear-Gradient(90deg, var(--emerald), var(--green-light));
  color: var(--emerald);
}

.friendship-comrade {
  background: Linear-Gradient(90deg, var(--blue-500), var(--blue-400));
  color: var(--blue-500);
}

.friendship-radiant {
  background: Linear-Gradient(90deg, var(--purple), var(--purple-light));
  color: var(--purple-400);
}

.friendship-best-friends {
  background: Linear-Gradient(90deg, var(--amber-dark), var(--amber), var(--yellow-light));
  color: var(--amber);
}

.info-grid {
  display: grid;
  gap: $spacing-md;
  grid-template-columns: repeat(3, 1fr);
  margin-bottom: 24px;
}

.info-card {
  display: flex !important; // Override PVTooltip inline-flex
  flex-direction: column;
  justify-content: center;
  align-items: center;
  min-height: 70px; // Ensure consistent height
  padding: 16px 8px; // Slightly less horizontal padding to allow more space
  border: 1px solid Rgb(255 255 255 / 8%);
  border-radius: $radius-2xl;
  background: Rgb(255 255 255 / 3%);
  text-align: center;
  cursor: help;

  &:hover {
    background: Rgb(255 255 255 / 5%);
    transform: Translatey(-2px);
  }
}

.info-card .label {
  @include pixelated;
  @include pixelated;

  display: block;
  color: var(--gray);
  font-size: var(--font-8); // Slightly smaller to prevent overlap
  opacity: 0.8;
  text-transform: uppercase;
  margin-bottom: 8px; // Good separation
}

.info-card .val {
  @include pixelated;
  @include pixelated;

  display: block;
  color: var(--white);
  font-size: var(--font-10); // Standardized size for all values

  &.interactive-val {
    display: inline-block; // To keep the dotted border tight
  }
}

.value-wrap {
  display: flex;
  justify-content: center;
  width: 100%;
}

.info-card .val.vigor-val,
.vigor-val {
  display: inline-flex !important;
  justify-content: center !important;
  align-items: center !important;
  gap: $spacing-xs;
  color: var(--yellow) !important;
  text-shadow: 0 0 10px Rgb(255 214 10 / 30%) !important;
}

.egg-born-badge {
  @include pixelated;

  display: flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-sm-alt;
  width: fit-content;
  margin: 0 auto 16px;
  padding: 4px 10px;
  border: 1px solid Rgb(16 185 129 / 30%);
  border-radius: $radius-md;
  background: Rgb(16 185 129 / 12%);
  color: var(--emerald-400);
  font-size: var(--font-10);
  font-weight: bold;
  text-shadow: 0 0 5px Rgb(52 211 153 / 30%);
  box-shadow: var(--shadow-glow-emerald);
}

.mt-12 {
  margin-top: 12px;
}

.max-text {
  color: var(--yellow);
  font-size: var(--font-8);
}

.level-text {
  color: var(--sky);
  font-size: var(--font-8);
}

.exp-text {
  color: var(--purple-light);
  font-size: var(--font-8);
}

@media (width <= 480px) {
  .glass-inset {
    margin-bottom: 24px;
  }
  .bar-header {
    font-size: var(--font-8);
    margin-bottom: 8px;
  }
  .progress-outer {
    height: 10px;
  }

  .info-grid {
    gap: $spacing-sm;
  }
  .info-card {
    padding: 12px 8px;
  }
  .info-card .label {
    font-size: var(--font-8);
    margin-bottom: 8px;
  }
  .info-card .val {
    font-size: var(--font-10);
  }
}
</style>
