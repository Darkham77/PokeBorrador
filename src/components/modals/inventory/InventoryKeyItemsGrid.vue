<script setup lang="ts">
import { computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { ADVENTURE_HM_TO_ITEM_ID, type HmItemId } from '@/logic/items/helpers/hmItems';
import { useGameStore } from '@/stores/game';
import {
  EMPTY_KANTO_PROGRESS,
  type AdventureHmId,
  type KantoKeyItemId
} from '@/types/world/adventure';

interface KeyItemDisplayMeta {
  readonly id: string;
  readonly icon: string;
  readonly name: string;
  readonly description: string;
  readonly badge: string;
  readonly hmItemId?: HmItemId;
}

const emit = defineEmits<(e: 'use-hm', itemId: HmItemId) => void>();

const KEY_ITEM_META: Readonly<Record<KantoKeyItemId, Omit<KeyItemDisplayMeta, 'id' | 'badge'>>> = {
  fishing_rod: {
    icon: '🎣',
    name: 'Caña Vieja',
    description: 'Permite pescar Pokémon comunes de nivel bajo (sin clima).'
  },
  good_rod: {
    icon: '🎣',
    name: 'Caña Buena',
    description: 'Abre especies variadas de nivel medio y visitantes por clima.'
  },
  super_rod: {
    icon: '🎣',
    name: 'Supercaña',
    description: 'Abre especies raras y evoluciones, exclusivos por clima y Shiny ×1.5.'
  },
  bike_voucher: {
    icon: '🎟️',
    name: 'Vale por una Bici',
    description: 'Canjeable en la Tienda de Bicis de Ciudad Celeste.'
  },
  pokeflute: {
    icon: '🪈',
    name: 'PokéFlauta',
    description: 'Despierta a los Snorlax dormidos que bloquean las rutas.'
  },
  ss_anne_ticket: {
    icon: '🚢',
    name: 'Ticket S.S. Anne',
    description: 'Pase de embarque para el crucero S.S. Anne en Ciudad Carmín.'
  },
  silph_scope: {
    icon: '🥽',
    name: 'Scope Silph',
    description: 'Revela la verdadera identidad de los fantasmas en la Torre Pokémon.'
  },
  safari_pass: {
    icon: '🎫',
    name: 'Pase Safari',
    description: 'Autoriza el ingreso a la Zona Safari de Ciudad Fucsia.'
  },
  secret_key: {
    icon: '🗝️',
    name: 'Llave Secreta',
    description: 'Abre el Gimnasio de Isla Canela.'
  },
  card_key: {
    icon: '💳',
    name: 'Llave Magnética',
    description: 'Abre las puertas electrónicas de Silph S.A.'
  }
};

const HM_META: Readonly<Record<AdventureHmId, Omit<KeyItemDisplayMeta, 'id' | 'badge'>>> = {
  cut: { icon: '🌿', name: 'MO01 Corte', description: 'Despeja arbustos pequeños en Kanto.' },
  fly: {
    icon: '🦅',
    name: 'MO02 Vuelo',
    description: 'Permite viajar por aire a ciudades visitadas.'
  },
  surf: { icon: '🌊', name: 'MO03 Surf', description: 'Permite navegar por mares y lagos.' },
  strength: {
    icon: '💪',
    name: 'MO04 Fuerza',
    description: 'Permite mover rocas pesadas en cuevas.'
  },
  flash: { icon: '💡', name: 'MO05 Destello', description: 'Ilumina túneles y cuevas oscuras.' },
  bicycle: {
    icon: '🚲',
    name: 'Bicicleta',
    description: 'Permite desplazarse mucho más rápido por tierra.'
  }
};

const gameStore = useGameStore();

const keyEntries = computed<KeyItemDisplayMeta[]>(() => {
  const progress = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
  const items: KeyItemDisplayMeta[] = [];

  for (const keyId of progress.keyItems) {
    const meta = KEY_ITEM_META[keyId];
    if (!meta) {
      throw new Error(`[InventoryKeyItemsGrid] Unknown key item id: ${keyId}`);
    }
    items.push({ id: `key-${keyId}`, ...meta, badge: 'CLAVE' });
  }

  for (const hmId of progress.hms) {
    const meta = HM_META[hmId];
    if (!meta) {
      throw new Error(`[InventoryKeyItemsGrid] Unknown HM id: ${hmId}`);
    }
    const hmItemId = ADVENTURE_HM_TO_ITEM_ID[hmId];
    items.push({ id: `hm-${hmId}`, ...meta, badge: 'MO', hmItemId });
  }

  return items;
});
</script>

<template>
  <div v-if="keyEntries.length" class="key-items-grid">
    <article v-for="entry in keyEntries" :key="entry.id" class="key-item-card">
      <div class="key-item-top">
        <span class="emoji key-item-icon">{{ entry.icon }}</span>
        <span class="key-item-badge">{{ entry.badge }}</span>
      </div>
      <strong class="key-item-name">{{ entry.name }}</strong>
      <p class="key-item-desc">{{ entry.description }}</p>
      <div class="key-item-footer">
        <span class="key-item-lock"><PVIcon name="lock" :size="16" /> No vendible</span>
        <button
          v-if="entry.hmItemId"
          :id="`key-item-use-${entry.hmItemId}`"
          type="button"
          class="key-item-use-btn"
          @click.stop="emit('use-hm', entry.hmItemId)"
        >
          <PVIcon name="shiny" :size="14" /> USAR
        </button>
      </div>
    </article>
  </div>
  <div v-else class="key-items-empty">
    <span class="emoji key-items-empty-icon">🔑</span>
    <p>Todavía no obtuviste objetos clave ni MOs.</p>
  </div>
</template>

<style scoped lang="scss">
.key-items-grid {
  display: grid;
  gap: $spacing-md-alt;
  grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
}

.key-item-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm-alt;
  padding: 12px;
  border: 1px solid Rgb(250 204 21 / 35%);
  border-radius: $radius-xl;
  background: Rgb(15 23 42 / 86%);
}

.key-item-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.key-item-icon {
  font-size: $font-size-24;
}

.key-item-badge {
  padding: 2px 6px;
  border: 1px solid Rgb(250 204 21 / 45%);
  border-radius: $radius-md;
  background: Rgb(250 204 21 / 18%);
  color: $amber-300;
  font-size: $font-size-9;
  font-weight: $font-weight-black;
  letter-spacing: 0.05em;
}

.key-item-name {
  color: var(--white, #fff);
  font-size: $font-size-13;
}

.key-item-desc {
  margin: 0;
  color: var(--slate-300, #cbd5e1);
  font-size: $font-size-11;
  line-height: 1.3;
  flex: 1;
}

.key-item-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
}

.key-item-lock {
  color: var(--gray, #94a3b8);
  font-size: $font-size-9;
  font-weight: $font-weight-extrabold;
}

.key-item-use-btn {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: 4px 10px;
  border: 1px solid Rgb(250 204 21 / 55%);
  border-radius: $radius-md;
  background: Rgb(250 204 21 / 18%);
  color: $amber-300;
  font-size: $font-size-10;
  font-weight: $font-weight-black;
  cursor: pointer;

  &:hover {
    background: Rgb(250 204 21 / 30%);
  }
}

.key-items-empty {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: $spacing-sm;
  min-height: 180px;
  color: var(--gray, #94a3b8);
  font-size: $font-size-12;
  text-align: center;
}

.key-items-empty-icon {
  font-size: $font-size-32;
  opacity: 0.7;
}
</style>
