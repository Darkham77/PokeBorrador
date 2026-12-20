<script setup lang="ts">
import type { DisplayText } from '@francogp/auditor';

import BaseModal from '@/components/common/BaseModal.vue';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';

import { PLAYER_SKIN_LIST, type PlayerSkinId } from '../../data/adventure/playerSkins.ts';
import {
  buildSpritesheetImgStyle,
  resolvePlayerSkinPreviewFrame
} from '../../logic/adventure/playerSpriteAnimator.ts';
import {
  ROUTE_GATE_KEY_ITEM_LIST,
  ROUTE_GATE_STORY_FLAG_LIST,
  type RouteGateKeyItemId,
  type RouteGateStoryFlagId
} from '../../types/adventure/routeGateTypes.ts';

const MAX_BADGES = 8;

const props = defineProps<{
  show: boolean;
  activeSkin: PlayerSkinId;
  activeCompanion: string;
  playerInventory: Record<DisplayText, boolean>; // open-record: Adventure inventory items and HMs state
  badgeCount: number;
  keyItems: ReadonlySet<RouteGateKeyItemId>;
  storyFlags: ReadonlySet<RouteGateStoryFlagId>;
}>();

const emit = defineEmits<{
  (e: 'updateSkin', skin: PlayerSkinId): void;
  (e: 'updateCompanion', comp: string): void;
  (e: 'updateInventory', item: string, value: boolean): void;
  (e: 'updateBadgeCount', count: number): void;
  (e: 'toggleKeyItem', itemId: RouteGateKeyItemId): void;
  (e: 'toggleStoryFlag', flagId: RouteGateStoryFlagId): void;
  (e: 'close'): void;
}>();

const SKIN_PREVIEW_ITEMS = PLAYER_SKIN_LIST.map((skin) => {
  const frame = resolvePlayerSkinPreviewFrame(skin.id);
  return {
    ...skin,
    sheetUrl: frame.sheetUrl,
    imgStyle: buildSpritesheetImgStyle(frame)
  };
});

const NON_ROD_KEY_ITEMS = ROUTE_GATE_KEY_ITEM_LIST.filter((item) => item.id !== 'cana_pescar');

const isSkinActive = (skinId: PlayerSkinId): boolean => props.activeSkin === skinId;

const COMPANION_SPRITES = {
  pikachu: getAssetUrl(ASSET_TYPES.POKEMON, 'pikachu'),
  meowth: getAssetUrl(ASSET_TYPES.POKEMON, 'meowth'),
  squirtle: getAssetUrl(ASSET_TYPES.POKEMON, 'squirtle')
} as const;

const _HM_OPTIONS = [
  { id: 'vuelo', label: 'Vuelo', emoji: '🦅', tone: 'is-sky' },
  { id: 'corte', label: 'Corte', emoji: '✂️', tone: 'is-green' },
  { id: 'surf', label: 'Surf', emoji: '🌊', tone: 'is-blue' },
  { id: 'fuerza', label: 'Fuerza', emoji: '🪨', tone: 'is-amber' },
  { id: 'torbellino', label: 'Torbellino', emoji: '🌀', tone: 'is-blue' },
  { id: 'cascada', label: 'Cascada', emoji: '💧', tone: 'is-sky' },
  { id: 'flauta', label: 'Flauta', emoji: '🎵', tone: 'is-purple' }
] as const;

const isCompanionActive = (comp: string): boolean => props.activeCompanion === comp;
</script>

<template>
  <BaseModal
    id="adv-inventory-modal"
    :show="props.show"
    emoji="🎒"
    title="EQUIPO Y OBJETOS"
    max-width="400px"
    padding="raw"
    header-background="linear-gradient(180deg, var(--blue-500), var(--blue-700, #1d4ed8))"
    title-color="var(--white)"
    accent-color="var(--blue-500)"
    @close="emit('close')"
  >
    <div class="inv-body">
      <p class="inv-section-label">Apariencia</p>
      <div class="skin-grid">
        <button
          v-for="skin in SKIN_PREVIEW_ITEMS"
          :id="`adventure-skin-btn-${skin.id}`"
          :key="skin.id"
          v-gsap-hover="'button'"
          type="button"
          class="skin-btn"
          :class="{ 'is-selected': isSkinActive(skin.id) }"
          :title="skin.label"
          :aria-label="`Skin ${skin.label}`"
          :aria-pressed="isSkinActive(skin.id)"
          @click="emit('updateSkin', skin.id)"
        >
          <span class="skin-preview-box">
            <img
              :src="skin.sheetUrl"
              :style="skin.imgStyle"
              class="skin-preview-sheet"
              width="144"
              height="192"
              decoding="async"
              draggable="false"
              :alt="skin.label"
            />
          </span>
          <span class="skin-label">{{ skin.label }}</span>
        </button>
      </div>

      <p class="inv-section-label">Acompañante Activo</p>
      <div class="companion-row">
        <button
          id="adventure-inventory-modal-btn-emit"
          v-gsap-hover="'button'"
          type="button"
          class="companion-btn is-none"
          :class="{ 'is-selected': isCompanionActive('none') }"
          title="Sin acompañante"
          @click="emit('updateCompanion', 'none')"
        >
          <span class="emoji">❌</span>
        </button>
        <button
          id="adventure-inventory-modal-btn-emit-2"
          v-gsap-hover="'button'"
          type="button"
          class="companion-btn is-pikachu"
          :class="{ 'is-selected': isCompanionActive('pikachu') }"
          title="+50% Combates"
          @click="emit('updateCompanion', 'pikachu')"
        >
          <img
            :src="COMPANION_SPRITES.pikachu"
            class="adventure-companion-sprite"
            width="32"
            height="32"
            decoding="async"
            draggable="false"
            alt="Pikachu"
          />
        </button>
        <button
          id="adventure-inventory-modal-btn-emit-3"
          v-gsap-hover="'button'"
          type="button"
          class="companion-btn is-meowth"
          :class="{ 'is-selected': isCompanionActive('meowth') }"
          title="+50% Monedas"
          @click="emit('updateCompanion', 'meowth')"
        >
          <img
            :src="COMPANION_SPRITES.meowth"
            class="adventure-companion-sprite"
            width="32"
            height="32"
            decoding="async"
            draggable="false"
            alt="Meowth"
          />
        </button>
        <button
          id="adventure-inventory-modal-btn-emit-4"
          v-gsap-hover="'button'"
          type="button"
          class="companion-btn is-squirtle"
          :class="{ 'is-selected': isCompanionActive('squirtle') }"
          title="+50% Pesca"
          @click="emit('updateCompanion', 'squirtle')"
        >
          <img
            :src="COMPANION_SPRITES.squirtle"
            class="adventure-companion-sprite"
            width="32"
            height="32"
            decoding="async"
            draggable="false"
            alt="Squirtle"
          />
        </button>
      </div>

      <p class="inv-section-label">Modificadores de Viaje</p>
      <div class="modifiers-grid">
        <label class="mod-card mod-wide is-bike">
          <span class="mod-wide-row">
            <span class="emoji mod-emoji">🚲</span>
            <span class="mod-title">Bicicleta</span>
            <input
              id="adventure-inventory-modal-input-emit"
              type="checkbox"
              aria-label="Posee Bicicleta"
              :checked="props.playerInventory['Bicicleta']"
              class="mod-check is-lg"
              @change="
                emit('updateInventory', 'Bicicleta', ($event.target as HTMLInputElement).checked)
              "
            />
          </span>
          <span class="mod-sub">Aumenta la velocidad de viaje x2</span>
        </label>

        <label class="mod-card mod-wide is-fishing">
          <span class="mod-wide-row">
            <span class="emoji mod-emoji">🎣</span>
            <span class="mod-title">Caña de Pescar</span>
            <input
              id="adventure-inventory-modal-input-fishing-rod"
              type="checkbox"
              aria-label="Posee Caña de Pescar"
              :checked="props.keyItems.has('cana_pescar')"
              class="mod-check is-lg"
              @change="emit('toggleKeyItem', 'cana_pescar')"
            />
          </span>
          <span class="mod-sub">Permite pescar en cualquier zona con acceso a agua</span>
        </label>

        <label v-for="mo in _HM_OPTIONS" :key="mo.id" class="mod-card" :class="mo.tone">
          <span class="emoji mod-emoji">{{ mo.emoji }}</span>
          <span class="mod-label">{{ mo.label }}</span>
          <input
            :id="`adventure-inventory-modal-input-hm-${mo.id}`"
            type="checkbox"
            :aria-label="'Posee MO ' + mo.label"
            :checked="props.playerInventory[mo.label]"
            class="mod-check"
            @change="emit('updateInventory', mo.label, ($event.target as HTMLInputElement).checked)"
          />
        </label>

        <div class="mod-card mod-wide is-league">
          <span class="mod-wide-row">
            <span class="emoji mod-emoji">🏅</span>
            <span class="mod-title is-gold">Medallas</span>
            <span class="badge-stepper">
              <button
                id="btn-inventory-badge-dec"
                type="button"
                class="badge-step-btn"
                :disabled="props.badgeCount <= 0"
                aria-label="Restar medalla"
                @click="emit('updateBadgeCount', props.badgeCount - 1)"
              >
                −
              </button>
              <span id="inventory-badge-count" class="badge-step-val"
                >{{ props.badgeCount }} / {{ MAX_BADGES }}</span
              >
              <button
                id="btn-inventory-badge-inc"
                type="button"
                class="badge-step-btn"
                :disabled="props.badgeCount >= MAX_BADGES"
                aria-label="Sumar medalla"
                @click="emit('updateBadgeCount', props.badgeCount + 1)"
              >
                +
              </button>
            </span>
          </span>
        </div>
      </div>

      <p class="inv-section-label">Objetos Clave y Eventos (Test)</p>
      <div class="gate-flags-grid">
        <button
          v-for="item in NON_ROD_KEY_ITEMS"
          :id="`btn-inventory-keyitem-${item.id}`"
          :key="item.id"
          v-gsap-hover="'button'"
          type="button"
          class="gate-flag-chip"
          :class="{ 'is-owned': props.keyItems.has(item.id) }"
          :aria-pressed="props.keyItems.has(item.id)"
          @click="emit('toggleKeyItem', item.id)"
        >
          <span class="emoji">{{ item.emoji }}</span>
          <span class="gate-flag-label">{{ item.label }}</span>
        </button>
        <button
          v-for="flag in ROUTE_GATE_STORY_FLAG_LIST"
          :id="`btn-inventory-flag-${flag.id}`"
          :key="flag.id"
          v-gsap-hover="'button'"
          type="button"
          class="gate-flag-chip"
          :class="{ 'is-owned': props.storyFlags.has(flag.id) }"
          :aria-pressed="props.storyFlags.has(flag.id)"
          @click="emit('toggleStoryFlag', flag.id)"
        >
          <span class="emoji">{{ flag.emoji }}</span>
          <span class="gate-flag-label">{{ flag.label }}</span>
        </button>
      </div>
    </div>

    <template #footer>
      <button
        id="adventure-inventory-modal-btn-cerrar-equipo"
        v-gsap-hover="'button'"
        type="button"
        class="inv-close-btn"
        @click="emit('close')"
      >
        Cerrar Equipo
      </button>
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.inv-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  max-height: 62dvh;
  padding: $spacing-lg;
  background: var(--slate-900);
  color: var(--slate-100);
  overflow-y: auto;
}

.inv-section-label {
  margin: 0;
  color: var(--slate-400);
  font-size: var(--font-11);
  font-weight: $font-weight-bold;
  text-align: center;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.skin-grid {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  padding: $spacing-sm;
  border: 1px solid var(--slate-700);
  border-radius: $radius-xl;
  background: var(--slate-800);
}

.skin-btn {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: $spacing-2xs;
  padding: $spacing-xs $spacing-2xs;
  border: 2px solid var(--slate-600);
  border-radius: $radius-lg;
  background: var(--slate-900);
  color: var(--slate-200);
  cursor: pointer;

  &.is-selected {
    background: color-mix(in sRGB, var(--sky) 14%, var(--slate-900));
    color: var(--white);
    border-color: var(--sky);
    outline: 2px solid var(--sky);
    outline-offset: 1px;
  }
}

.skin-preview-box {
  display: block;
  inline-size: 36px;
  block-size: 36px;
  overflow: hidden;
  pointer-events: none;
}

.skin-preview-sheet {
  display: block;
  max-inline-size: none;
  max-block-size: none;
  image-rendering: pixelated;
  pointer-events: none;
  user-select: none;
  -webkit-user-drag: none;
}

.skin-label {
  font-size: var(--font-9);
  font-weight: $font-weight-bold;
  text-align: center;
  max-inline-size: 100%;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
}

.companion-row {
  display: flex;
  justify-content: space-around;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-sm;
  border: 1px solid var(--slate-700);
  border-radius: $radius-xl;
  background: var(--slate-800);
}

.companion-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  min-width: 48px;
  min-height: 48px;
  padding: $spacing-xs;
  border: 2px solid var(--slate-600);
  border-radius: $radius-lg;
  background: var(--slate-900);
  cursor: pointer;

  &.is-none {
    opacity: 0.65;
  }

  &.is-pikachu {
    border-color: var(--yellow-400);
  }

  &.is-meowth {
    border-color: var(--amber-400);
  }

  &.is-squirtle {
    border-color: var(--blue-400);
  }

  &.is-selected {
    opacity: 1;
    border-color: var(--sky);
    outline: 3px solid var(--sky);
    outline-offset: 1px;
  }
}

.adventure-companion-sprite {
  width: 32px;
  height: 32px;
  object-fit: contain;
  image-rendering: pixelated;
  pointer-events: none;
  user-select: none;
  -webkit-user-drag: none;
}

.modifiers-grid {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: repeat(2, 1fr);
}

.mod-card {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-sm;
  border: 2px solid var(--slate-700);
  border-radius: $radius-xl;
  background: var(--slate-800);
  color: var(--slate-100);
  cursor: pointer;

  &:nth-child(n + 7) {
    content-visibility: auto;
    contain-intrinsic-size: auto none auto 88px;
  }

  &:hover {
    background: var(--slate-700);
  }

  &.mod-wide {
    grid-column: span 2;
  }

  &.is-sky {
    border-color: var(--sky);
  }

  &.is-green {
    border-color: var(--emerald-400);
  }

  &.is-blue {
    border-color: var(--blue-400);
  }

  &.is-purple {
    border-color: var(--purple-400);
  }

  &.is-league {
    border-color: var(--yellow-400);
  }

  &.is-fishing {
    border-color: var(--cyan-400, #22d3ee);
  }
}

.mod-wide-row {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-sm;
  width: 100%;
}

.mod-emoji {
  font-size: var(--font-24);
}

.mod-title {
  color: var(--white);
  font-size: var(--font-14);
  font-weight: $font-weight-black;
  text-transform: uppercase;

  &.is-gold {
    color: var(--yellow-400);
  }
}

.mod-label {
  font-size: var(--font-13);
  font-weight: $font-weight-bold;
}

.mod-sub {
  color: var(--slate-400);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
}

.mod-check {
  width: 20px;
  height: 20px;
  accent-color: var(--sky);
  cursor: pointer;

  &.is-lg {
    width: 22px;
    height: 22px;
  }

  &.is-gold {
    accent-color: var(--yellow-400);
  }
}

.inv-close-btn {
  width: 100%;
  min-height: 44px;
  padding: $spacing-sm $spacing-md;
  border: 1px solid var(--slate-600);
  border-radius: $radius-lg;
  background: var(--slate-800);
  color: var(--white);
  font-size: var(--font-14);
  font-weight: $font-weight-bold;
  cursor: pointer;

  &:hover {
    background: var(--slate-700);
  }
}

.badge-stepper {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
}

.badge-step-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  border: 1px solid var(--yellow-400);
  border-radius: $radius-md;
  background: var(--slate-900);
  color: var(--yellow-400);
  font-size: var(--font-14);
  font-weight: $font-weight-black;
  inline-size: 28px;
  block-size: 28px;
  cursor: pointer;

  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }
}

.badge-step-val {
  color: var(--white);
  font-size: var(--font-13);
  font-weight: $font-weight-black;
  text-align: center;
  min-inline-size: 46px;
}

.gate-flags-grid {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.gate-flag-chip {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-xs $spacing-sm;
  border: 1px solid var(--slate-700);
  border-radius: $radius-lg;
  background: var(--slate-800);
  color: var(--slate-300);
  font-size: var(--font-11);
  font-weight: $font-weight-bold;
  cursor: pointer;

  &.is-owned {
    background: color-mix(in sRGB, var(--emerald-400) 18%, var(--slate-800));
    color: var(--white);
    border-color: var(--emerald-400);
  }
}

.gate-flag-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
