<script setup lang="ts">
/**
 * src/components/adventure/KantoMmoHudOverlay.vue
 *
 * Implements the approved full-screen Kanto MMO HUD from `hud_mockup.html`:
 *   - Top-left: collapsible next-quest pill (`📜 <title> ▸`, no spoilers) + reward toast.
 *   - Top-right: compact route chip (`📍 <zone> · <day/night> · <faction>`) + active buffs.
 *   - Left edge: vertical 6-slot Team Rail with real Pokémon sprites, Lv, and HP bars.
 *   - Bottom-left: circular Chat button, circular `☰ Menú` button + drawer, and Eggs pill.
 *
 * Reversible via `uiStore.useLegacyHud` inside `LocalDebugPanel.vue`.
 */

import { gsap } from 'gsap';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';

import KantoMmoViewModal, { type MmoHostedViewId } from '@/components/adventure/KantoMmoViewModal.vue';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import { getMapLocationById } from '@/data/world/maps';
import { canCompleteKantoQuest } from '@/logic/adventure/kantoQuestEngine';
import {
  activeKantoQuestToast,
  clearKantoQuestToast
} from '@/logic/adventure/kantoQuestEvents';
import type { Event as GameEvent } from '@/logic/events/eventEngine';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import { getDayCycle } from '@/logic/utils/timeUtils';
import { WEATHER_REGISTRY } from '@/logic/weather/weatherRegistry';
import { useEventStore } from '@/stores/events';
import { useGameStore } from '@/stores/game';
import { useGTSStore } from '@/stores/gts';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useMapStore } from '@/stores/map';
import { useModalStore } from '@/stores/modals';
import { useSocialStore } from '@/stores/social/social';
import { useUIStore } from '@/stores/ui';
import type { HudWidgetId } from '@/types/ui/hudLayout';
import type { Pokemon } from '@/types/pokemon/pokemon';
import {
  EMPTY_KANTO_PROGRESS,
  KANTO_QUEST_IDS,
  type AdventureHmId,
  type KantoKeyItemId
} from '@/types/world/adventure';

const TOAST_AUTO_DISMISS_SEC = 3.6;
const MAX_TEAM_SLOTS = 6;
const SECONDS_PER_MIN = 60;
const SECONDS_PER_HOUR = 3600;
const HP_PCT_HIGH = 50;
const HP_PCT_LOW = 25;

const HM_LABELS: Readonly<Record<AdventureHmId, string>> = {
  cut: 'Corte',
  surf: 'Surf',
  strength: 'Fuerza',
  flash: 'Destello',
  fly: 'Vuelo',
  bicycle: 'Bici'
};

const KEY_ITEM_LABELS: Readonly<Record<KantoKeyItemId, string>> = {
  fishing_rod: 'Caña',
  bike_voucher: 'Vale Bici',
  pokeflute: 'PokéFlauta',
  ss_anne_ticket: 'Ticket S.S. Anne',
  silph_scope: 'Scope Silph',
  safari_pass: 'Pase Safari',
  secret_key: 'Llave Secreta',
  card_key: 'Llave Magnética'
};

const DAY_PHASE_EMOJI: Readonly<Record<string, string>> = {
  morning: '🌅',
  day: '☀️',
  dusk: '🌇',
  night: '🌙'
};

interface BuffPill {
  readonly id: string;
  readonly kind: 'buff' | 'event';
  readonly icon: string;
  readonly label: string;
  readonly timeLabel: string;
  readonly tone: 'amber' | 'sky' | 'emerald';
  readonly event?: GameEvent;
}

interface TeamRailSlot {
  readonly index: number;
  readonly occupied: boolean;
  readonly name: string;
  readonly level: number;
  readonly hpPct: number;
  readonly fainted: boolean;
  readonly spriteUrl: string;
  readonly hpTone: 'high' | 'mid' | 'low';
}

const props = withDefaults(
  defineProps<{
    isMapOverviewParked?: boolean;
  }>(),
  {
    isMapOverviewParked: true
  }
);

const emit = defineEmits<{
  (e: 'toggle-overview-map'): void;
  (e: 'open-radar'): void;
}>();

const gameStore = useGameStore();
const mapStore = useMapStore();
const eventStore = useEventStore();
const gtsStore = useGTSStore();
const socialStore = useSocialStore();
const hudLayout = useHudLayoutStore();
const modalStore = useModalStore();
const uiStore = useUIStore();

const hudRootRef = ref<HTMLElement | null>(null);
let activeDrag: {
  id: HudWidgetId;
  offsetX: number;
  offsetY: number;
  moved: boolean;
} | null = null;

function handleWidgetPointerDown(id: HudWidgetId, e: PointerEvent): void {
  if (!hudLayout.isEditMode) return;
  const rootEl = hudRootRef.value;
  const target = e.currentTarget as HTMLElement | null;
  if (!rootEl || !target) return;
  e.preventDefault();
  e.stopPropagation();

  const targetRect = target.getBoundingClientRect();
  activeDrag = {
    id,
    offsetX: e.clientX - targetRect.left,
    offsetY: e.clientY - targetRect.top,
    moved: false
  };
  globalThis.addEventListener('pointermove', handleWidgetPointerMove);
  globalThis.addEventListener('pointerup', handleWidgetPointerUp);
}

function handleWidgetPointerMove(e: PointerEvent): void {
  if (!activeDrag || !hudRootRef.value) return;
  const rootRect = hudRootRef.value.getBoundingClientRect();
  if (rootRect.width <= 0 || rootRect.height <= 0) return;

  const xPx = e.clientX - rootRect.left - activeDrag.offsetX;
  const yPx = e.clientY - rootRect.top - activeDrag.offsetY;
  const xPct = (xPx / rootRect.width) * 100;
  const yPct = (yPx / rootRect.height) * 100;
  activeDrag.moved = true;
  hudLayout.setWidgetPosition(activeDrag.id, xPct, yPct);
}

function handleWidgetPointerUp(): void {
  activeDrag = null;
  globalThis.removeEventListener('pointermove', handleWidgetPointerMove);
  globalThis.removeEventListener('pointerup', handleWidgetPointerUp);
}

function handleExternalToggleMenu(): void {
  isMenuOpen.value = !isMenuOpen.value;
}

function handleExternalOpenTab(event: Event): void {
  const custom = event as CustomEvent<'map' | 'box' | 'pokedex'>;
  const target = custom.detail;
  if (!target) return;
  isMenuOpen.value = false;
  if (target === 'map') {
    activeViewModal.value = null;
    uiStore.activeTab = 'map';
    return;
  }
  activeViewModal.value = activeViewModal.value === target ? null : target;
}

function openTeamSlot(index: number): void {
  const team = (gameStore.state.team ?? []) as (Pokemon | null)[];
  const mon = team[index];
  if (!mon) {
    openModal('TeamManagement');
    return;
  }
  modalStore.open('PokemonDetail', {
    pokemon: mon,
    index,
    context: 'team'
  });
}

const draggedTeamIndex = ref<number | null>(null);
const dragOverTeamIndex = ref<number | null>(null);

function onTeamDragStart(index: number, e: DragEvent): void {
  if (hudLayout.isEditMode) {
    e.preventDefault();
    return;
  }
  const team = (gameStore.state.team ?? []) as (Pokemon | null)[];
  if (!team[index]) {
    e.preventDefault();
    return;
  }
  draggedTeamIndex.value = index;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  }
}

function onTeamDragOver(index: number): void {
  if (draggedTeamIndex.value === null || draggedTeamIndex.value === index) return;
  dragOverTeamIndex.value = index;
}

function onTeamDragLeave(index: number): void {
  if (dragOverTeamIndex.value === index) {
    dragOverTeamIndex.value = null;
  }
}

function onTeamDrop(targetIndex: number): void {
  const fromIndex = draggedTeamIndex.value;
  onTeamDragEnd();
  if (fromIndex === null || fromIndex === targetIndex) return;
  const team = [...((gameStore.state.team ?? []) as (Pokemon | null)[])];
  if (fromIndex < 0 || fromIndex >= team.length || targetIndex < 0 || targetIndex >= team.length) {
    return;
  }
  const moved = team[fromIndex];
  if (!moved) return;
  team.splice(fromIndex, 1);
  team.splice(targetIndex, 0, moved);
  gameStore.state.team = team as Pokemon[];
  gameStore.scheduleSave();
}

function onTeamDragEnd(): void {
  draggedTeamIndex.value = null;
  dragOverTeamIndex.value = null;
}

onMounted(() => {
  globalThis.addEventListener('kanto-mmo-toggle-menu', handleExternalToggleMenu);
  globalThis.addEventListener('kanto-mmo-open-tab', handleExternalOpenTab);
});

const isMissionOpen = ref(false);
const isBuffsOpen = ref(false);
const isMenuOpen = ref(false);
const menuSearchQuery = ref('');
const activeViewModal = ref<MmoHostedViewId | null>(null);
let dismissTween: gsap.core.Tween | null = null;

watch(isMenuOpen, (open) => {
  if (!open) {
    menuSearchQuery.value = '';
  }
});

const progress = computed(() => gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS);

const drinkCounts = computed(() => {
  const inv = gameStore.state.inventory;
  return {
    freshwater: inv?.freshwater ?? 0,
    sodapop: inv?.sodapop ?? 0,
    lemonade: inv?.lemonade ?? 0
  };
});

const nextQuest = computed(() => {
  const completedSet = new Set(progress.value.completedQuests);
  const ctx = {
    progress: progress.value,
    badgeCount: gameStore.state.badges ?? 0,
    pokedexCount: (gameStore.state.pokedex ?? []).length,
    money: gameStore.state.money ?? 0,
    drinkCounts: drinkCounts.value
  };

  const uncompleted = KANTO_QUEST_IDS.filter((id) => !completedSet.has(id)).map((id) => {
    const def = KANTO_QUESTS[id];
    const check = canCompleteKantoQuest(id, ctx);
    return {
      id,
      title: def.title,
      giverLabel: def.giverLabel,
      description: def.description,
      missingHint: def.missingHint,
      ready: check.eligible
    };
  });

  return uncompleted.find((q) => q.ready) ?? uncompleted[0] ?? null;
});

const completedCount = computed(() => progress.value.completedQuests.length);
const totalQuestCount = KANTO_QUEST_IDS.length;

const ownedBadges = computed(() => [
  ...progress.value.hms.map((id) => ({ id: `hm-${id}`, label: `MO ${HM_LABELS[id]}`, isHm: true })),
  ...progress.value.keyItems.map((id) => ({
    id: `ki-${id}`,
    label: KEY_ITEM_LABELS[id],
    isHm: false
  }))
]);

function formatShortDuration(secs: number): string {
  const safe = Math.max(0, Math.floor(secs));
  if (safe >= SECONDS_PER_HOUR) {
    const h = Math.floor(safe / SECONDS_PER_HOUR);
    const m = Math.floor((safe % SECONDS_PER_HOUR) / SECONDS_PER_MIN);
    return `${h}h${String(m).padStart(2, '0')}m`;
  }
  const m = Math.max(1, Math.ceil(safe / SECONDS_PER_MIN));
  return `${m}m`;
}

const activeBuffs = computed<readonly BuffPill[]>(() => {
  const s = gameStore.state;
  const list: BuffPill[] = [];
  if ((s.luckyEggSecs ?? 0) > 0) {
    list.push({
      id: 'exp',
      kind: 'buff',
      icon: '🔥',
      label: 'EXP ×2',
      timeLabel: formatShortDuration(s.luckyEggSecs),
      tone: 'amber'
    });
  }
  if ((s.shinyBoostSecs ?? 0) > 0) {
    list.push({
      id: 'shiny',
      kind: 'buff',
      icon: '✨',
      label: 'Shiny',
      timeLabel: formatShortDuration(s.shinyBoostSecs),
      tone: 'sky'
    });
  }
  if ((s.amuletCoinSecs ?? 0) > 0) {
    list.push({
      id: 'money',
      kind: 'buff',
      icon: '💰',
      label: '₽ ×2',
      timeLabel: formatShortDuration(s.amuletCoinSecs),
      tone: 'emerald'
    });
  }
  if ((s.fishingRodSecs ?? 0) > 0) {
    list.push({
      id: 'fishing',
      kind: 'buff',
      icon: '🎣',
      label: 'Pesca',
      timeLabel: formatShortDuration(s.fishingRodSecs),
      tone: 'sky'
    });
  }
  if ((s.repelSecs ?? 0) > 0) {
    list.push({
      id: 'repel',
      kind: 'buff',
      icon: '🛡️',
      label: 'Repel',
      timeLabel: formatShortDuration(s.repelSecs),
      tone: 'amber'
    });
  }
  for (const ev of eventStore.activeEvents ?? []) {
    list.push({
      id: `ev-${ev.id}`,
      kind: 'event',
      icon: '🎉',
      label: ev.name || 'Evento activo',
      timeLabel: 'ACTIVO',
      tone: 'emerald',
      event: ev
    });
  }
  return list;
});

const weatherMeta = computed(() => {
  const weatherId = mapStore.currentWeather ?? 'clear';
  const def = WEATHER_REGISTRY[weatherId];
  if (!def || !def.icon) return null;
  return { icon: def.icon, label: def.name };
});

const isEntrenadorClass = computed(() => gameStore.state.playerClass === 'entrenador');
const isRocketBlackMarketUnlocked = computed(
  () => gameStore.state.playerClass === 'rocket' && (gameStore.state.classLevel ?? 1) >= 10
);
const gtsUnclaimedCount = computed(() => gtsStore.unclaimedGtsCount ?? 0);
const socialUnreadCount = computed(
  () =>
    (socialStore.notifications?.chats ?? 0) +
    (socialStore.notifications?.friends ?? 0) +
    (socialStore.notifications?.trades ?? 0)
);
const arenaBattleCount = computed(() => socialStore.notifications?.battles ?? 0);
const totalMenuBadge = computed(
  () => gtsUnclaimedCount.value + socialUnreadCount.value + arenaBattleCount.value
);

const dayPhaseEmoji = computed(() => DAY_PHASE_EMOJI[getDayCycle()] ?? '☀️');

const currentLocationLabel = computed(() => {
  const raw = mapStore.currentMap ?? gameStore.state.map?.currentMap ?? 'pallet_town';
  return raw
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
});

const factionLabel = computed(() => {
  if (gameStore.state.faction === 'union') return 'Unión';
  if (gameStore.state.faction === 'poder') return 'Poder';
  return null;
});

const teamSlots = computed<readonly TeamRailSlot[]>(() => {
  const team = (gameStore.state.team ?? []) as (Pokemon | null)[];
  const slots: TeamRailSlot[] = [];
  for (let i = 0; i < MAX_TEAM_SLOTS; i++) {
    const mon = team[i];
    if (!mon) {
      slots.push({
        index: i,
        occupied: false,
        name: 'Ranura vacía',
        level: 0,
        hpPct: 0,
        fainted: false,
        spriteUrl: '',
        hpTone: 'high'
      });
      continue;
    }
    const maxHp = Math.max(1, mon.maxHp ?? 1);
    const hp = Math.max(0, mon.hp ?? 0);
    const hpPct = Math.min(100, Math.round((hp / maxHp) * 100));
    const fainted = hp <= 0;
    const hpTone = hpPct > HP_PCT_HIGH ? 'high' : hpPct > HP_PCT_LOW ? 'mid' : 'low';
    slots.push({
      index: i,
      occupied: true,
      name: mon.name ?? mon.id,
      level: mon.level ?? 1,
      hpPct,
      fainted,
      spriteUrl: getAssetUrl(ASSET_TYPES.POKEMON, mon.id, { shiny: Boolean(mon.isShiny) }),
      hpTone
    });
  }
  return slots;
});

const eggSummary = computed(() => {
  const eggs = gameStore.state.eggs ?? [];
  const count = eggs.length;
  if (count === 0) {
    return { count: 0, ready: false, pct: 0 };
  }
  let ready = false;
  let bestPct = 0;
  for (const egg of eggs) {
    const total = Math.max(1, egg.totalSteps ?? 1);
    const cur = Math.max(0, egg.steps ?? 0);
    const pct = Math.min(100, Math.round(((total - cur) / total) * 100));
    if (cur <= 0 || pct >= 100) ready = true;
    if (pct > bestPct) bestPct = pct;
  }
  return { count, ready, pct: ready ? 100 : bestPct };
});

const moneyFormatted = computed(() => (gameStore.state.money ?? 0).toLocaleString('es-AR'));
const battleCoinsFormatted = computed(() =>
  (gameStore.state.battleCoins ?? 0).toLocaleString('es-AR')
);

const toast = computed(() => activeKantoQuestToast.value);

function toggleMission(): void {
  isMissionOpen.value = !isMissionOpen.value;
  if (isMissionOpen.value) {
    isBuffsOpen.value = false;
  }
}

function toggleBuffs(): void {
  isBuffsOpen.value = !isBuffsOpen.value;
  if (isBuffsOpen.value) {
    isMissionOpen.value = false;
  }
}

type MmoMenuTabId = 'home' | 'map' | 'box' | 'pokedex' | 'gyms';
type MmoMenuModalName =
  | 'Inventory'
  | 'Daycare'
  | 'TeamManagement'
  | 'IndigoPlateau'
  | 'Shop'
  | 'BCShop'
  | 'WarShop'
  | 'ReputationShop'
  | 'BlackMarket'
  | 'GlobalMarket'
  | 'SocialCenter'
  | 'Arena'
  | 'FactionWar';

function handleStatusPillClick(pill: BuffPill): void {
  if (pill.kind === 'event' && pill.event) {
    isBuffsOpen.value = false;
    modalStore.open('EventDetail', { event: pill.event });
  }
}

function openRouteSpawns(): void {
  const routeId = mapStore.currentMap ?? gameStore.state.map?.currentMap;
  if (!routeId) return;
  try {
    const loc = getMapLocationById(routeId);
    modalStore.open('RouteSpawns', {
      map: loc,
      weather: mapStore.currentWeather ?? 'clear',
      cycle: getDayCycle()
    });
  } catch {
    openTab('map');
  }
}

function openTab(tab: MmoMenuTabId): void {
  isMenuOpen.value = false;
  if (!uiStore.useLegacyHud && tab !== 'map') {
    activeViewModal.value = tab;
    return;
  }
  uiStore.activeTab = tab;
}

function openModal(name: MmoMenuModalName): void {
  isMenuOpen.value = false;
  modalStore.open(name);
}

function openGlobalChat(): void {
  isMenuOpen.value = false;
  uiStore.isChatOpen = !uiStore.isChatOpen;
}

function openProfile(): void {
  isMenuOpen.value = false;
  uiStore.toggleProfile();
}

function openSettings(): void {
  isMenuOpen.value = false;
  uiStore.toggleSettings();
}

function openLibrary(): void {
  isMenuOpen.value = false;
  uiStore.toggleLibrary();
}

interface MmoMenuItemEntry {
  readonly id: string;
  readonly icon: string;
  readonly label: string;
  readonly section: 'main' | 'secondary';
  readonly hint?: string;
  readonly badge?: number;
  readonly run: () => void;
}

const allMenuItems = computed<readonly MmoMenuItemEntry[]>(() => {
  const items: MmoMenuItemEntry[] = [
    {
      id: 'home',
      icon: '🏠',
      label: 'Inicio',
      section: 'main',
      hint: `🏆 ${gameStore.state.badges ?? 0}/8`,
      run: () => openTab('home')
    },
    {
      id: 'team',
      icon: '⚡',
      label: 'Equipo',
      section: 'main',
      hint: hudLayout.keybinds.team.toUpperCase(),
      run: () => openModal('TeamManagement')
    },
    {
      id: 'bag',
      icon: '🎒',
      label: 'Mochila',
      section: 'main',
      hint: hudLayout.keybinds.bag.toUpperCase(),
      run: () => openModal('Inventory')
    },
    {
      id: 'box',
      icon: '💻',
      label: 'Caja PC',
      section: 'main',
      hint: hudLayout.keybinds.box.toUpperCase(),
      run: () => openTab('box')
    },
    {
      id: 'pokedex',
      icon: '📖',
      label: 'Pokédex',
      section: 'main',
      hint: hudLayout.keybinds.pokedex.toUpperCase(),
      run: () => openTab('pokedex')
    },
    {
      id: 'shop',
      icon: '🛒',
      label: 'Tienda',
      section: 'main',
      hint: hudLayout.keybinds.shop.toUpperCase(),
      run: () => openModal('Shop')
    },
    {
      id: 'market',
      icon: '🌎',
      label: 'Market Global',
      section: 'main',
      badge: gtsUnclaimedCount.value,
      run: () => openModal('GlobalMarket')
    },
    {
      id: 'bc-shop',
      icon: '🎖️',
      label: 'BC Shop',
      section: 'main',
      run: () => openModal('BCShop')
    },
    {
      id: 'war-shop',
      icon: '🚩',
      label: 'Tienda Guerra',
      section: 'main',
      run: () => openModal('WarShop')
    }
  ];

  if (isEntrenadorClass.value) {
    items.push({
      id: 'rep-shop',
      icon: '★',
      label: 'Reputación',
      section: 'main',
      run: () => openModal('ReputationShop')
    });
  }
  if (isRocketBlackMarketUnlocked.value) {
    items.push({
      id: 'black-market',
      icon: '🚀',
      label: 'Mercado Negro',
      section: 'main',
      run: () => openModal('BlackMarket')
    });
  }

  items.push(
    { id: 'gyms', icon: '🏆', label: 'Gimnasios', section: 'main', run: () => openTab('gyms') },
    {
      id: 'league',
      icon: '👑',
      label: 'Liga Pokémon',
      section: 'main',
      run: () => openModal('IndigoPlateau')
    },
    {
      id: 'daycare',
      icon: '🥚',
      label: 'Guardería',
      section: 'main',
      hint: hudLayout.keybinds.daycare.toUpperCase(),
      run: () => openModal('Daycare')
    },
    {
      id: 'social',
      icon: '🤝',
      label: 'Amigos',
      section: 'main',
      badge: socialUnreadCount.value,
      run: () => openModal('SocialCenter')
    },
    {
      id: 'arena',
      icon: '🏟️',
      label: 'Coliseo',
      section: 'main',
      badge: arenaBattleCount.value,
      run: () => openModal('Arena')
    },
    {
      id: 'war',
      icon: '⚔️',
      label: 'Dominancia',
      section: 'main',
      run: () => openModal('FactionWar')
    },
    { id: 'library', icon: '📘', label: 'Biblioteca', section: 'secondary', run: openLibrary },
    { id: 'profile', icon: '👤', label: 'Perfil', section: 'secondary', run: openProfile },
    { id: 'settings', icon: '⚙️', label: 'Ajustes', section: 'secondary', run: openSettings }
  );

  return items;
});

const normalizedMenuQuery = computed(() => menuSearchQuery.value.trim().toLowerCase());

const filteredMainMenuItems = computed(() =>
  allMenuItems.value.filter(
    (item) =>
      item.section === 'main' &&
      (!normalizedMenuQuery.value || item.label.toLowerCase().includes(normalizedMenuQuery.value))
  )
);

const filteredSecondaryMenuItems = computed(() =>
  allMenuItems.value.filter(
    (item) =>
      item.section === 'secondary' &&
      (!normalizedMenuQuery.value || item.label.toLowerCase().includes(normalizedMenuQuery.value))
  )
);

const favoriteMenuItems = computed(() =>
  hudLayout.favoriteMenuIds
    .map((id) => allMenuItems.value.find((item) => item.id === id))
    .filter((item): item is MmoMenuItemEntry => Boolean(item))
);

watch(toast, (next) => {
  if (dismissTween) {
    dismissTween.kill();
    dismissTween = null;
  }
  if (!next) return;
  const currentId = next.id;
  dismissTween = gsap.delayedCall(TOAST_AUTO_DISMISS_SEC, () => {
    clearKantoQuestToast(currentId);
  });
});

onUnmounted(() => {
  handleWidgetPointerUp();
  globalThis.removeEventListener('kanto-mmo-toggle-menu', handleExternalToggleMenu);
  globalThis.removeEventListener('kanto-mmo-open-tab', handleExternalOpenTab);
  if (dismissTween) {
    dismissTween.kill();
    dismissTween = null;
  }
});
</script>

<template>
  <div ref="hudRootRef" class="kanto-mmo-hud-root" :class="{ 'is-hud-edit-mode': hudLayout.isEditMode }">
    <!-- HUD Edit Mode Banner -->
    <div v-if="hudLayout.isEditMode" class="mmo-edit-banner" aria-label="Modo edición de HUD">
      <span>✋ Arrastrá las ventanitas para acomodarlas</span>
      <button type="button" class="mmo-edit-btn" @click.stop="hudLayout.resetLayout()">
        Restablecer
      </button>
      <button
        type="button"
        class="mmo-edit-btn is-done"
        @click.stop="hudLayout.setEditMode(false)"
      >
        Listo
      </button>
    </div>

    <!-- Top-Left: Collapsible Next Mission Pill (no spoilers) -->
    <div
      v-show="hudLayout.isEditMode || hudLayout.widgets.mission.visible"
      class="mmo-mission-wrap"
      :class="{ 'is-editable-widget': hudLayout.isEditMode }"
      :style="hudLayout.getWidgetStyle('mission')"
      @pointerdown.capture="handleWidgetPointerDown('mission', $event)"
    >
      <button
        id="btn-kanto-quest-log"
        type="button"
        class="mmo-mission-trigger"
        :class="{ 'is-ready': nextQuest?.ready }"
        aria-label="Misión actual de Kanto"
        @click.stop="toggleMission"
      >
        <span class="emoji">📜</span>
        <span class="mmo-mission-title">{{
          nextQuest ? nextQuest.title : `Kanto ${completedCount}/${totalQuestCount}`
        }}</span>
        <span class="mmo-mission-count">{{ completedCount }}/{{ totalQuestCount }}</span>
        <span class="mmo-mission-arrow">{{ isMissionOpen ? '▾' : '▸' }}</span>
      </button>

      <section
        v-if="isMissionOpen"
        id="kanto-quest-log-panel"
        class="mmo-mission-body"
        aria-label="Detalle de siguiente misión"
      >
        <template v-if="nextQuest">
          <div class="mmo-mission-head">
            <span class="mmo-mission-giver">📍 {{ nextQuest.giverLabel }}</span>
            <span v-if="nextQuest.ready" class="mmo-badge-ready">¡Lista!</span>
          </div>
          <p class="mmo-mission-desc">
            {{ nextQuest.ready ? nextQuest.description : nextQuest.missingHint }}
          </p>
        </template>
        <p v-else class="mmo-mission-desc">
          🏆 ¡Completaste las {{ totalQuestCount }} misiones de Kanto!
        </p>

        <div v-if="ownedBadges.length > 0" class="mmo-owned-bar">
          <span
            v-for="badge in ownedBadges"
            :key="badge.id"
            class="mmo-owned-pill"
            :class="badge.isHm ? 'is-hm' : 'is-key'"
          >
            {{ badge.label }}
          </span>
        </div>
      </section>
    </div>

    <!-- Top-Right: Route Chip + Weather + Spawns + Unified Events/Buffs Dropdown -->
    <div
      v-show="hudLayout.isEditMode || hudLayout.widgets.route_chip.visible"
      class="mmo-top-right-wrap"
      :class="{ 'is-editable-widget': hudLayout.isEditMode }"
      :style="hudLayout.getWidgetStyle('route_chip')"
      @pointerdown.capture="handleWidgetPointerDown('route_chip', $event)"
    >
      <div class="mmo-route-row">
        <button
          id="btn-mmo-route-chip"
          type="button"
          class="mmo-route-chip"
          aria-label="Ubicación actual"
          @click.stop="openTab('map')"
        >
          <span class="emoji">📍</span>
          <span class="mmo-route-name">{{ currentLocationLabel }}</span>
          <template v-if="weatherMeta">
            <span class="mmo-chip-sep">·</span>
            <span class="emoji" :title="weatherMeta.label">{{ weatherMeta.icon }}</span>
          </template>
          <span class="mmo-chip-sep">·</span>
          <span class="emoji">{{ dayPhaseEmoji }}</span>
          <template v-if="factionLabel">
            <span class="mmo-chip-sep">·</span>
            <span class="mmo-faction-text">{{ factionLabel }}</span>
          </template>
        </button>

        <button
          id="btn-mmo-route-spawns"
          type="button"
          class="mmo-spawns-chip"
          title="Ver spawns de la ruta"
          aria-label="Ver spawns de la ruta actual"
          @click.stop="openRouteSpawns"
        >
          <span class="emoji">🔍</span>
        </button>
      </div>

      <!-- Unified Events & Buffs: single pill directly, collapses into dropdown when > 1 -->
      <div v-if="activeBuffs.length === 1" class="mmo-buffs-single">
        <button
          type="button"
          class="mmo-buff-pill"
          :class="`is-${activeBuffs[0]!.tone}`"
          @click.stop="handleStatusPillClick(activeBuffs[0]!)"
        >
          <span class="emoji">{{ activeBuffs[0]!.icon }}</span>
          <span>{{ activeBuffs[0]!.label }} · {{ activeBuffs[0]!.timeLabel }}</span>
        </button>
      </div>

      <div v-else-if="activeBuffs.length > 1" class="mmo-buffs-collapsible">
        <button
          id="btn-mmo-buffs-toggle"
          type="button"
          class="mmo-buffs-toggle"
          aria-label="Eventos y buffs activos"
          @click.stop="toggleBuffs"
        >
          <span class="emoji">⚡</span>
          <span>{{ activeBuffs.length }} activos</span>
          <span v-for="buff in activeBuffs.slice(0, 3)" :key="buff.id" class="mmo-buff-mini">
            {{ buff.icon }}
          </span>
          <span>{{ isBuffsOpen ? '▴' : '▾' }}</span>
        </button>

        <div v-if="isBuffsOpen" class="mmo-buffs-dropdown">
          <div class="mmo-buffs-dd-title">⚡ Eventos y Buffs ({{ activeBuffs.length }})</div>
          <button
            v-for="buff in activeBuffs"
            :key="buff.id"
            type="button"
            class="mmo-buffs-dd-row"
            :class="{ 'is-event': buff.kind === 'event' }"
            @click.stop="handleStatusPillClick(buff)"
          >
            <span>{{ buff.icon }} {{ buff.label }}</span>
            <span class="mmo-buffs-dd-time">{{ buff.timeLabel }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Map & Radar Tools (Editable HUD widget matching MMO aesthetics) -->
    <aside
      v-show="hudLayout.isEditMode || hudLayout.widgets.map_tools.visible"
      id="kanto-map-tools"
      class="mmo-map-tools"
      :class="{ 'is-editable-widget': hudLayout.isEditMode }"
      :style="hudLayout.getWidgetStyle('map_tools')"
      aria-label="Herramientas de mapa y radar"
      @pointerdown.capture="handleWidgetPointerDown('map_tools', $event)"
    >
      <button
        id="btn-free-map"
        type="button"
        class="mmo-tool-circle"
        :title="props.isMapOverviewParked ? 'Ver Mapa Completo' : 'Volver a Ubicación'"
        :aria-label="props.isMapOverviewParked ? 'Ver Mapa Completo' : 'Volver a Ubicación'"
        @click.stop="emit('toggle-overview-map')"
      >
        <span class="emoji">{{ props.isMapOverviewParked ? '🗺️' : '📍' }}</span>
      </button>
      <button
        id="btn-radar"
        type="button"
        class="mmo-tool-circle"
        title="Radar Rápido"
        aria-label="Abrir Radar Rápido"
        @click.stop="emit('open-radar')"
      >
        <span class="emoji">🧭</span>
      </button>
    </aside>

    <!-- Left Edge: Vertical 6-Slot Team Rail -->
    <aside
      v-show="hudLayout.isEditMode || hudLayout.widgets.team_rail.visible"
      id="kanto-team-rail"
      class="mmo-team-rail"
      :class="{ 'is-editable-widget': hudLayout.isEditMode }"
      :style="hudLayout.getWidgetStyle('team_rail')"
      aria-label="Equipo Pokémon"
      @pointerdown.capture="handleWidgetPointerDown('team_rail', $event)"
    >
      <button
        v-for="slot in teamSlots"
        :key="slot.index"
        :id="`btn-team-rail-${slot.index}`"
        type="button"
        class="mmo-team-slot"
        :class="{
          'is-empty': !slot.occupied,
          'is-fainted': slot.fainted,
          'is-dragging': draggedTeamIndex === slot.index,
          'is-drag-over': dragOverTeamIndex === slot.index
        }"
        :draggable="!hudLayout.isEditMode && slot.occupied"
        :title="
          slot.occupied
            ? `${slot.name} Nv.${slot.level} (${slot.hpPct}% HP) · Arrastrá para reordenar`
            : 'Ranura vacía'
        "
        @dragstart="onTeamDragStart(slot.index, $event)"
        @dragover.prevent="onTeamDragOver(slot.index)"
        @dragleave="onTeamDragLeave(slot.index)"
        @drop.prevent="onTeamDrop(slot.index)"
        @dragend="onTeamDragEnd"
        @click.stop="openTeamSlot(slot.index)"
      >
        <span class="mmo-slot-num">{{ slot.index + 1 }}</span>
        <img
          v-if="slot.occupied"
          :src="slot.spriteUrl"
          :alt="slot.name"
          class="mmo-slot-sprite"
        />
        <span v-else class="mmo-slot-empty-dot">—</span>
        <span v-if="slot.occupied" class="mmo-slot-lv">Nv.{{ slot.level }}</span>
        <div v-if="slot.occupied" class="mmo-slot-hp-track">
          <div
            class="mmo-slot-hp-fill"
            :class="`is-${slot.hpTone}`"
            :style="{ width: `${slot.hpPct}%` }"
          />
        </div>
      </button>
    </aside>

    <!-- Bottom-Left: Chat + Circular Menu Button + Drawer + Eggs Pill -->
    <div
      v-show="hudLayout.isEditMode || hudLayout.widgets.menu_cluster.visible"
      class="mmo-bottom-left-cluster"
      :class="{ 'is-editable-widget': hudLayout.isEditMode }"
      :style="hudLayout.getWidgetStyle('menu_cluster')"
      @pointerdown.capture="handleWidgetPointerDown('menu_cluster', $event)"
    >
      <div class="mmo-left-stack">
        <button
          id="btn-mmo-chat"
          type="button"
          class="mmo-chat-circle"
          aria-label="Abrir chat global"
          @click.stop="openGlobalChat"
        >
          <span class="emoji">💬</span>
        </button>

        <div class="mmo-menu-anchor">
          <nav
            v-if="isMenuOpen"
            id="kanto-mmo-menu-drawer"
            class="mmo-menu-drawer"
            aria-label="Menú principal"
          >
            <div class="mmo-menu-profile">
              <span class="mmo-menu-trainer">🧢 {{ gameStore.state.trainer || 'Entrenador' }}</span>
              <span class="mmo-menu-currencies">₽{{ moneyFormatted }} · {{ battleCoinsFormatted }} BC</span>
            </div>

            <div class="mmo-menu-search-wrap">
              <input
                id="mmo-menu-search-input"
                v-model="menuSearchQuery"
                type="text"
                class="mmo-menu-search"
                placeholder="Buscar en el menú..."
                aria-label="Buscar en el menú principal"
                @click.stop
              />
            </div>

            <div v-if="!normalizedMenuQuery && favoriteMenuItems.length > 0" class="mmo-menu-favs">
              <div class="mmo-menu-favs-label">FAVORITOS</div>
              <div class="mmo-menu-favs-grid">
                <button
                  v-for="fav in favoriteMenuItems"
                  :key="`fav-${fav.id}`"
                  :id="`btn-mmo-menu-fav-quick-${fav.id}`"
                  type="button"
                  class="mmo-fav-chip"
                  :title="fav.label"
                  @click.stop="fav.run()"
                >
                  <span class="emoji">{{ fav.icon }}</span>
                  <span class="mmo-fav-chip-text">{{ fav.label }}</span>
                </button>
              </div>
            </div>

            <div v-for="item in filteredMainMenuItems" :key="item.id" class="mmo-menu-row">
              <button
                :id="`btn-mmo-menu-${item.id}`"
                type="button"
                class="mmo-menu-item"
                @click.stop="item.run()"
              >
                <span>{{ item.icon }} {{ item.label }}</span>
                <span v-if="item.badge && item.badge > 0" class="mmo-menu-badge">{{
                  item.badge
                }}</span>
                <span v-else-if="item.hint" class="mmo-menu-hint">{{ item.hint }}</span>
              </button>
              <button
                :id="`btn-mmo-fav-toggle-${item.id}`"
                type="button"
                class="mmo-fav-star"
                :class="{ 'is-pinned': hudLayout.isFavoriteMenuItem(item.id) }"
                :aria-label="
                  hudLayout.isFavoriteMenuItem(item.id)
                    ? `Quitar ${item.label} de favoritos`
                    : `Fijar ${item.label} en favoritos`
                "
                @click.stop="hudLayout.toggleFavoriteMenuItem(item.id)"
              >
                {{ hudLayout.isFavoriteMenuItem(item.id) ? '★' : '☆' }}
              </button>
            </div>

            <div
              v-if="filteredMainMenuItems.length > 0 && filteredSecondaryMenuItems.length > 0"
              class="mmo-menu-divider"
            />

            <div v-for="item in filteredSecondaryMenuItems" :key="item.id" class="mmo-menu-row">
              <button
                :id="`btn-mmo-menu-${item.id}`"
                type="button"
                class="mmo-menu-item"
                @click.stop="item.run()"
              >
                <span>{{ item.icon }} {{ item.label }}</span>
              </button>
              <button
                :id="`btn-mmo-fav-toggle-${item.id}`"
                type="button"
                class="mmo-fav-star"
                :class="{ 'is-pinned': hudLayout.isFavoriteMenuItem(item.id) }"
                :aria-label="
                  hudLayout.isFavoriteMenuItem(item.id)
                    ? `Quitar ${item.label} de favoritos`
                    : `Fijar ${item.label} en favoritos`
                "
                @click.stop="hudLayout.toggleFavoriteMenuItem(item.id)"
              >
                {{ hudLayout.isFavoriteMenuItem(item.id) ? '★' : '☆' }}
              </button>
            </div>

            <div
              v-if="filteredMainMenuItems.length === 0 && filteredSecondaryMenuItems.length === 0"
              class="mmo-menu-empty"
            >
              Sin resultados para "{{ menuSearchQuery }}"
            </div>
          </nav>

          <button
            id="btn-kanto-mmo-menu"
            type="button"
            class="mmo-menu-circle"
            aria-label="Abrir menú principal"
            @click.stop="isMenuOpen = !isMenuOpen"
          >
            <span class="mmo-menu-icon">{{ isMenuOpen ? '✕' : '☰' }}</span>
            <span class="mmo-menu-label">Menú</span>
            <span v-if="!isMenuOpen && totalMenuBadge > 0" class="mmo-menu-circle-badge">
              {{ totalMenuBadge > 99 ? '99+' : totalMenuBadge }}
            </span>
          </button>
        </div>
      </div>

      <button
        v-if="eggSummary.count > 0 || hudLayout.isEditMode"
        v-show="hudLayout.isEditMode || hudLayout.widgets.eggs_pill.visible"
        id="btn-mmo-eggs-pill"
        type="button"
        class="mmo-eggs-pill"
        :class="{ 'is-ready': eggSummary.ready, 'is-editable-widget': hudLayout.isEditMode }"
        :style="hudLayout.getWidgetStyle('eggs_pill')"
        aria-label="Abrir incubadora de huevos"
        @pointerdown.capture="handleWidgetPointerDown('eggs_pill', $event)"
        @click.stop="!hudLayout.isEditMode && openModal('Daycare')"
      >
        <span class="emoji">🥚</span>
        <span class="mmo-eggs-count">{{ eggSummary.count }}</span>
        <div v-if="!eggSummary.ready" class="mmo-eggs-bar">
          <div class="mmo-eggs-fill" :style="{ width: `${eggSummary.pct}%` }" />
        </div>
        <span class="mmo-eggs-pct">{{ eggSummary.ready ? '¡LISTO!' : `${eggSummary.pct}%` }}</span>
      </button>
    </div>

    <!-- Reward / Mission Completed Popup -->
    <section
      v-if="toast"
      id="kanto-quest-toast"
      class="mmo-quest-toast"
      aria-label="Notificación de misión"
    >
      <span class="emoji mmo-toast-icon">{{ toast.kind === 'quest_completed' ? '🎉' : '🎁' }}</span>
      <div class="mmo-toast-body">
        <strong class="mmo-toast-title">{{ toast.title }}</strong>
        <span class="mmo-toast-sub">{{ toast.subtitle }}</span>
      </div>
      <button
        type="button"
        class="mmo-toast-close"
        aria-label="Cerrar aviso"
        @click.stop="clearKantoQuestToast(toast.id)"
      >
        ✕
      </button>
    </section>

    <!-- Hosted Modal Wrapper for Home / Box / Pokédex / Gyms (keeps player inside new HUD) -->
    <KantoMmoViewModal
      :view-id="activeViewModal"
      @close="activeViewModal = null"
    />
  </div>
</template>

<style scoped lang="scss">
.kanto-mmo-hud-root {
  pointer-events: none;
  position: absolute;
  inset: 0;
  z-index: 42;
}

.mmo-edit-banner {
  pointer-events: auto;
  position: absolute;
  top: 12px;
  left: 50%;
  transform: Translatex(-50%);
  z-index: 60;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  border-radius: 999px;
  border: 2px solid #fbbf24;
  background: Rgb(15 23 42 / 96%);
  color: #fef3c7;
  font-size: 0.75rem;
  font-weight: 800;
  box-shadow: 0 10px 26px Rgb(0 0 0 / 60%);
}

.mmo-edit-btn {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid Rgb(148 163 184 / 45%);
  background: #1e293b;
  color: #fff;
  font-size: 0.7rem;
  font-weight: 800;
  cursor: pointer;

  &.is-done {
    border-color: #10b981;
    background: #10b981;
    color: #020617;
  }
}

.is-editable-widget {
  outline: 2px dashed #fbbf24;
  outline-offset: 4px;
  border-radius: 10px;
  cursor: grab !important;

  &:active {
    cursor: grabbing !important;
  }

  * {
    pointer-events: none;
  }
}

/* --- Top-Left: Mission Pill --- */
.mmo-mission-wrap {
  pointer-events: auto;
  position: absolute;
  top: 10px;
  left: 10px;
  max-width: min(230px, 56vw);
  border: 1px solid Rgb(250 204 21 / 55%);
  border-radius: 10px;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  box-shadow: 0 6px 18px Rgb(0 0 0 / 45%);
  overflow: hidden;
}

.mmo-mission-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: none;
  background: transparent;
  color: inherit;
  font-size: 0.75rem;
  font-weight: 800;
  cursor: pointer;

  &.is-ready .mmo-mission-title {
    color: var(--emerald-300, #6ee7b7);
  }
}

.mmo-mission-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}

.mmo-mission-count {
  color: var(--amber-300, #fcd34d);
  font-size: 0.68rem;
}

.mmo-mission-arrow {
  color: var(--gray, #94a3b8);
  font-size: 0.72rem;
}

.mmo-mission-body {
  padding: 7px 10px 9px;
  border-top: 1px solid Rgb(255 255 255 / 12%);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.mmo-mission-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.mmo-mission-giver {
  font-size: 0.67rem;
  color: var(--amber-300, #fcd34d);
  font-weight: 700;
}

.mmo-badge-ready {
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--emerald-500, #10b981);
  color: #020617;
  font-size: 0.6rem;
  font-weight: 900;
}

.mmo-mission-desc {
  margin: 0;
  font-size: 0.71rem;
  line-height: 1.3;
  color: var(--slate-200, #e2e8f0);
}

.mmo-owned-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.mmo-owned-pill {
  padding: 2px 6px;
  border-radius: 999px;
  font-size: 0.62rem;
  font-weight: 800;

  &.is-hm {
    background: #0369a1;
    color: #fff;
  }

  &.is-key {
    background: #b45309;
    color: #fef3c7;
  }
}

/* --- Top-Right: Route Chip + Buffs --- */
.mmo-top-right-wrap {
  pointer-events: auto;
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 48;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}

.mmo-map-tools {
  pointer-events: auto;
  position: absolute;
  top: 90px;
  right: 12px;
  z-index: 44;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mmo-tool-circle {
  width: 38px;
  height: 38px;
  border-radius: 999px;
  border: 1px solid Rgb(148 163 184 / 45%);
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1rem;
  cursor: pointer;
  box-shadow: 0 4px 14px Rgb(0 0 0 / 45%);

  &:hover {
    border-color: var(--amber-300, #fcd34d);
  }
}

.mmo-route-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 11px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: 999px;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: 0.74rem;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 4px 14px Rgb(0 0 0 / 45%);
}

.mmo-chip-sep {
  color: var(--gray, #94a3b8);
}

.mmo-faction-text {
  color: #38bdf8;
  font-weight: 800;
}

.mmo-route-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.mmo-spawns-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: 999px;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: 0.78rem;
  cursor: pointer;
  box-shadow: 0 4px 14px Rgb(0 0 0 / 45%);

  &:hover {
    border-color: var(--amber-300, #fcd34d);
  }
}

.mmo-buffs-single,
.mmo-buffs-collapsible {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.mmo-buff-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 0.66rem;
  font-weight: 700;
  background: Rgb(15 23 42 / 90%);
  border: 1px solid Rgb(255 255 255 / 20%);
  cursor: pointer;

  &.is-amber {
    color: #fde68a;
    border-color: Rgb(251 191 36 / 55%);
  }

  &.is-sky {
    color: #bae6fd;
    border-color: Rgb(56 189 248 / 55%);
  }

  &.is-emerald {
    color: #a7f3d0;
    border-color: Rgb(52 211 153 / 55%);
  }
}

.mmo-buffs-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 999px;
  border: 1px solid Rgb(251 191 36 / 55%);
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: 0.66rem;
  font-weight: 700;
  cursor: pointer;
}

.mmo-buffs-dropdown {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 55;
  min-width: 215px;
  padding: 8px;
  border-radius: 10px;
  border: 1px solid Rgb(148 163 184 / 45%);
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  box-shadow: 0 10px 24px Rgb(0 0 0 / 55%);
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 0.7rem;
}

.mmo-buffs-dd-title {
  font-weight: 800;
  border-bottom: 1px solid Rgb(255 255 255 / 12%);
  padding-bottom: 3px;
}

.mmo-buffs-dd-row {
  width: 100%;
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 3px 5px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font-size: inherit;
  text-align: left;
  cursor: default;

  &.is-event {
    color: #a7f3d0;
    cursor: pointer;

    &:hover {
      background: #1e293b;
    }
  }
}

.mmo-buffs-dd-time {
  color: var(--gray, #94a3b8);
}

/* --- Left Edge: Vertical 6-Slot Team Rail --- */
.mmo-team-rail {
  pointer-events: auto;
  position: absolute;
  top: 56px;
  left: 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.mmo-team-slot {
  position: relative;
  width: 48px;
  min-height: 52px;
  padding: 3px 4px 4px;
  border: 1px solid Rgb(148 163 184 / 40%);
  border-radius: 8px;
  background: Rgb(15 23 42 / 88%);
  color: var(--white, #fff);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 4px 10px Rgb(0 0 0 / 35%);

  &:hover {
    border-color: var(--amber-300, #fcd34d);
  }

  &.is-empty {
    opacity: 0.45;
  }

  &.is-fainted {
    opacity: 0.6;
    border-color: Rgb(244 63 94 / 55%);
  }

  &.is-dragging {
    opacity: 0.45;
  }

  &.is-drag-over {
    border-color: #fbbf24;
    outline: 2px dashed #fbbf24;
    outline-offset: -2px;
  }
}

.mmo-slot-num {
  position: absolute;
  top: 1px;
  left: 4px;
  font-size: 0.52rem;
  font-weight: 800;
  color: var(--gray, #94a3b8);
}

.mmo-slot-sprite {
  width: 28px;
  height: 28px;
  object-fit: contain;
  image-rendering: pixelated;
}

.mmo-slot-empty-dot {
  font-size: 0.8rem;
  color: var(--gray, #94a3b8);
}

.mmo-slot-lv {
  font-size: 0.58rem;
  font-weight: 800;
  line-height: 1.1;
}

.mmo-slot-hp-track {
  width: 100%;
  height: 4px;
  margin-top: 2px;
  border-radius: 999px;
  background: Rgb(51 65 85 / 90%);
  overflow: hidden;
}

.mmo-slot-hp-fill {
  height: 100%;
  border-radius: 999px;

  &.is-high {
    background: #34d399;
  }

  &.is-mid {
    background: #fbbf24;
  }

  &.is-low {
    background: #f43f5e;
  }
}

/* --- Bottom-Left: Chat + Circular Menu + Eggs Pill --- */
.mmo-bottom-left-cluster {
  pointer-events: auto;
  position: absolute;
  bottom: 12px;
  left: 12px;
  display: flex;
  align-items: flex-end;
  gap: 8px;
}

.mmo-left-stack {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.mmo-chat-circle {
  width: 40px;
  height: 40px;
  border-radius: 999px;
  border: 1px solid Rgb(148 163 184 / 45%);
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: 1rem;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 6px 16px Rgb(0 0 0 / 45%);
}

.mmo-menu-anchor {
  position: relative;
}

.mmo-menu-circle {
  position: relative;
  width: 52px;
  height: 52px;
  border-radius: 999px;
  border: 2px solid Rgb(255 255 255 / 35%);
  background: #f59e0b;
  color: #020617;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 8px 20px Rgb(0 0 0 / 55%);
}

.mmo-menu-icon {
  font-size: 1rem;
  font-weight: 900;
  line-height: 1;
}

.mmo-menu-label {
  font-size: 0.62rem;
  font-weight: 900;
  line-height: 1.15;
}

.mmo-menu-drawer {
  position: absolute;
  bottom: 60px;
  left: 0;
  z-index: 60;
  min-width: 220px;
  max-height: calc(100dvh - 100px);
  overflow-y: auto;
  padding: 6px 8px;
  border-radius: 14px;
  border: 1px solid Rgb(250 204 21 / 50%);
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  box-shadow: 0 14px 32px Rgb(0 0 0 / 65%);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.mmo-menu-profile {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  margin-bottom: 4px;
  border-radius: 8px;
  background: #1e293b;
  font-size: 0.7rem;
}

.mmo-menu-trainer {
  font-weight: 800;
}

.mmo-menu-currencies {
  color: var(--amber-300, #fcd34d);
  font-weight: 700;
}

.mmo-menu-search-wrap {
  margin-bottom: 5px;
}

.mmo-menu-search {
  width: 100%;
  padding: 5px 8px;
  border-radius: 7px;
  border: 1px solid Rgb(148 163 184 / 35%);
  background: #0f172a;
  color: var(--white, #fff);
  font-size: 0.7rem;
  box-sizing: border-box;

  &::placeholder {
    color: var(--gray, #94a3b8);
  }
}

.mmo-menu-favs {
  margin-bottom: 5px;
  padding: 5px;
  border-radius: 8px;
  background: Rgb(250 204 21 / 8%);
  border: 1px solid Rgb(250 204 21 / 25%);
}

.mmo-menu-favs-label {
  font-size: 0.56rem;
  font-weight: 900;
  letter-spacing: 0.06em;
  color: var(--amber-300, #fcd34d);
  margin-bottom: 4px;
}

.mmo-menu-favs-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.mmo-fav-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 7px;
  border-radius: 999px;
  border: 1px solid Rgb(250 204 21 / 40%);
  background: #1e293b;
  color: var(--white, #fff);
  font-size: 0.64rem;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    border-color: var(--amber-300, #fcd34d);
  }
}

.mmo-fav-chip-text {
  max-width: 78px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mmo-menu-row {
  display: flex;
  align-items: center;
  gap: 2px;
}

.mmo-fav-star {
  flex: 0 0 22px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--gray, #94a3b8);
  font-size: 0.72rem;
  cursor: pointer;

  &.is-pinned {
    color: #fbbf24;
  }

  &:hover {
    background: #1e293b;
  }
}

.mmo-menu-empty {
  padding: 10px 6px;
  text-align: center;
  font-size: 0.68rem;
  color: var(--gray, #94a3b8);
}

.mmo-menu-item {
  flex: 1;
  min-width: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 9px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--white, #fff);
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    background: #1e293b;
  }
}

.mmo-menu-hint {
  color: var(--gray, #94a3b8);
  font-size: 0.66rem;
  font-weight: 700;
}

.mmo-menu-badge {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: #e11d48;
  color: #fff;
  font-size: 0.62rem;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.mmo-menu-circle-badge {
  position: absolute;
  top: -3px;
  right: -3px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  border: 2px solid #0f172a;
  background: #e11d48;
  color: #fff;
  font-size: 0.6rem;
  font-weight: 900;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.mmo-menu-divider {
  height: 1px;
  margin: 3px 0;
  background: Rgb(255 255 255 / 12%);
}

.mmo-eggs-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 12px;
  border-radius: 999px;
  border: 1px solid Rgb(148 163 184 / 45%);
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: 0.74rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 6px 16px Rgb(0 0 0 / 45%);

  &.is-ready {
    border: 2px solid #fbbf24;
    background: Rgb(120 53 15 / 92%);
    color: #fde68a;
  }
}

.mmo-eggs-bar {
  width: 44px;
  height: 6px;
  border-radius: 999px;
  background: #334155;
  overflow: hidden;
}

.mmo-eggs-fill {
  height: 100%;
  background: #fbbf24;
  border-radius: 999px;
}

.mmo-eggs-pct {
  color: #fcd34d;
  font-size: 0.7rem;
}

/* --- Toast --- */
.mmo-quest-toast {
  pointer-events: auto;
  position: absolute;
  top: 14px;
  left: 50%;
  transform: Translatex(-50%);
  z-index: 50;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border: 2px solid var(--emerald-400, #34d399);
  border-radius: 14px;
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  min-width: 240px;
  max-width: 90%;
  box-shadow: 0 10px 26px Rgb(0 0 0 / 60%);
}

.mmo-toast-icon {
  font-size: 1.2rem;
}

.mmo-toast-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
}

.mmo-toast-title {
  font-size: 0.82rem;
  color: var(--emerald-300, #6ee7b7);
}

.mmo-toast-sub {
  font-size: 0.7rem;
  color: var(--slate-200, #e2e8f0);
}

.mmo-toast-close {
  border: none;
  background: transparent;
  color: var(--gray, #94a3b8);
  cursor: pointer;
  font-size: 0.9rem;
}

@media (width <= 640px) {
  .mmo-mission-wrap {
    top: 52px;
    left: 8px;
    max-width: min(200px, calc(100vw - 180px));
  }

  .mmo-top-right-wrap {
    top: 8px;
    left: 8px;
    right: 8px;
    align-items: flex-end;
    max-width: calc(100% - 16px);
  }

  .mmo-route-row {
    max-width: 100%;
    justify-content: flex-end;
  }

  .mmo-route-chip {
    max-width: calc(100vw - 56px);
    overflow: hidden;
  }

  .mmo-route-name {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mmo-map-tools {
    top: auto;
    bottom: 156px;
    right: 8px;
    flex-direction: column;
    gap: 6px;
  }

  .mmo-tool-circle {
    width: 34px;
    height: 34px;
    font-size: 0.9rem;
  }

  .mmo-buffs-single,
  .mmo-buffs-collapsible {
    align-self: flex-end;
    margin-top: 2px;
  }

  .mmo-team-rail {
    top: 96px;
    left: 8px;
  }

  .mmo-bottom-left-cluster {
    bottom: 10px;
    left: 10px;
    z-index: 46;
  }

  .mmo-left-stack {
    flex-direction: row;
    align-items: center;
    gap: 6px;
  }

  .mmo-chat-circle {
    width: 38px;
    height: 38px;
  }

  .mmo-menu-circle {
    width: 46px;
    height: 46px;
  }
}
</style>
