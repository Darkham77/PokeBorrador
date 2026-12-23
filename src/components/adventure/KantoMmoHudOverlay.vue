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

type MmoHostedViewId = 'home' | 'box' | 'pokedex' | 'gyms';
import PVIcon from '@/components/common/PVIcon.vue';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import { getMapLocationById } from '@/data/world/maps';
import { canCompleteKantoQuest } from '@/logic/adventure/kantoQuestEngine';
import { activeKantoQuestToast, clearKantoQuestToast } from '@/logic/adventure/kantoQuestEvents';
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
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { HudWidgetId } from '@/types/ui/hudLayout';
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

const DAY_PHASE_EMOJI: Readonly<Record<'morning' | 'day' | 'dusk' | 'night', string>> = {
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
  return raw.replaceAll('_', ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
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
  <div
    ref="hudRootRef"
    class="kanto-mmo-hud-root"
    :class="{ 'is-hud-edit-mode': hudLayout.isEditMode }"
  >
    <!-- HUD Edit Mode Banner -->
    <div
      v-if="hudLayout.isEditMode"
      class="mmo-edit-banner"
      role="status"
      aria-label="Modo edición de HUD"
    >
      <span>✋ Arrastrá las ventanitas para acomodarlas</span>
      <button
        id="btn-mmo-hud-reset"
        type="button"
        class="mmo-edit-btn"
        @click.stop="hudLayout.resetLayout()"
      >
        Restablecer
      </button>
      <button
        id="btn-mmo-hud-done"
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
        <PVIcon name="scroll" :size="16" />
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
            <span class="mmo-mission-giver"
              ><PVIcon name="location" :size="16" /> {{ nextQuest.giverLabel }}</span
            >
            <span v-if="nextQuest.ready" class="mmo-badge-ready">¡Lista!</span>
          </div>
          <p class="mmo-mission-desc">
            {{ nextQuest.ready ? nextQuest.description : nextQuest.missingHint }}
          </p>
        </template>
        <p v-else class="mmo-mission-desc">
          <PVIcon name="trophy" :size="16" /> ¡Completaste las {{ totalQuestCount }} misiones de
          Kanto!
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
          <PVIcon name="location" :size="16" />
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
          <PVIcon name="search" :size="16" />
        </button>
      </div>

      <!-- Unified Events & Buffs: single pill directly, collapses into dropdown when > 1 -->
      <div v-if="activeBuffs.length === 1" class="mmo-buffs-single">
        <button
          type="button"
          class="mmo-buff-pill"
          :class="{
            'is-amber': activeBuffs[0]!.tone === 'amber',
            'is-sky': activeBuffs[0]!.tone === 'sky',
            'is-emerald': activeBuffs[0]!.tone === 'emerald'
          }"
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
          <PVIcon name="bolt" :size="16" />
          <span>{{ activeBuffs.length }} activos</span>
          <span v-for="buff in activeBuffs.slice(0, 3)" :key="buff.id" class="mmo-buff-mini">
            {{ buff.icon }}
          </span>
          <span>{{ isBuffsOpen ? '▴' : '▾' }}</span>
        </button>

        <div v-if="isBuffsOpen" class="mmo-buffs-dropdown">
          <div class="mmo-buffs-dd-title">
            <PVIcon name="bolt" :size="16" /> Eventos y Buffs ({{ activeBuffs.length }})
          </div>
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
        <PVIcon :name="props.isMapOverviewParked ? 'map' : 'location'" :size="16" />
      </button>
      <button
        id="btn-radar"
        type="button"
        class="mmo-tool-circle"
        title="Radar Rápido"
        aria-label="Abrir Radar Rápido"
        @click.stop="emit('open-radar')"
      >
        <PVIcon name="compass" :size="16" />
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
          width="40"
          height="40"
          class="mmo-slot-sprite"
        />
        <span v-else class="mmo-slot-empty-dot">—</span>
        <span v-if="slot.occupied" class="mmo-slot-lv">Nv.{{ slot.level }}</span>
        <span v-if="slot.occupied" class="mmo-slot-hp-track">
          <span
            class="mmo-slot-hp-fill"
            :class="{
              'is-high': slot.hpTone === 'high',
              'is-mid': slot.hpTone === 'mid',
              'is-low': slot.hpTone === 'low'
            }"
            :style="{ width: `${slot.hpPct}%` }"
          />
        </span>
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
          <PVIcon name="chat" :size="16" />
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
              <span class="mmo-menu-currencies"
                >₽{{ moneyFormatted }} · {{ battleCoinsFormatted }} BC</span
              >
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
        <PVIcon name="egg" :size="16" />
        <span class="mmo-eggs-count">{{ eggSummary.count }}</span>
        <span v-if="!eggSummary.ready" class="mmo-eggs-bar">
          <span class="mmo-eggs-fill" :style="{ width: `${eggSummary.pct}%` }" />
        </span>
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
      <span v-if="toast.kind === 'quest_completed'" class="emoji mmo-toast-icon">🎉</span>
      <PVIcon v-else name="gift" :size="16" class="mmo-toast-icon" />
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

    <!-- Hosted Modal Wrapper for Home / Box / Pokédex / Gyms (provided by parent view) -->
    <slot name="view-modal" :view-id="activeViewModal" :close="() => (activeViewModal = null)" />
  </div>
</template>

<style scoped lang="scss">
.kanto-mmo-hud-root {
  position: absolute;
  z-index: calc(var(--z-low) - 8);
  pointer-events: none;
  inset: 0;
}

.mmo-edit-banner {
  position: absolute;
  top: 12px;
  left: 50%;
  z-index: calc(var(--z-low) + 10);
  display: inline-flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 7px 12px;
  border: 2px solid #fbbf24;
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 96%);
  color: $yellow-light;
  font-size: $font-size-12;
  font-weight: $font-weight-extrabold;
  transform: Translatex(-50%);
  pointer-events: auto;
  box-shadow: $shadow-card-dark;
}

.mmo-edit-btn {
  padding: 4px 10px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: $slate-800;
  color: $white;
  font-size: $font-size-11;
  font-weight: $font-weight-extrabold;
  cursor: pointer;

  &.is-done {
    background: $emerald-500;
    color: $slate-900;
    border-color: $emerald-500;
  }
}

.is-editable-widget {
  border-radius: $radius-lg-alt;
  outline: 2px dashed #fbbf24;
  outline-offset: 4px;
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
  position: absolute;
  top: 10px;
  left: 10px;
  max-width: min(230px, 56dvw);
  border: 1px solid Rgb(250 204 21 / 55%);
  border-radius: $radius-lg-alt;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  pointer-events: auto;
  box-shadow: $shadow-card;
  overflow: hidden;
}

.mmo-mission-trigger {
  display: flex;
  align-items: center;
  gap: $spacing-sm-alt;
  width: 100%;
  padding: 6px 10px;
  border: none;
  background: transparent;
  color: $white;
  font-size: $font-size-12;
  font-weight: $font-weight-extrabold;
  cursor: pointer;

  &.is-ready .mmo-mission-title {
    color: var(--emerald-300, #6ee7b7);
  }
}

.mmo-mission-title {
  text-align: left;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mmo-mission-count {
  color: var(--amber-300, #fcd34d);
  font-size: $font-size-11;
}

.mmo-mission-arrow {
  color: var(--gray, #94a3b8);
  font-size: $font-size-12;
}

.mmo-mission-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm-alt;
  padding: 7px 10px 9px;
  border-top: 1px solid Rgb(255 255 255 / 12%);
}

.mmo-mission-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm-alt;
}

.mmo-mission-giver {
  color: var(--amber-300, #fcd34d);
  font-size: $font-size-11;
  font-weight: $font-weight-bold;
}

.mmo-badge-ready {
  padding: 1px 6px;
  border-radius: $radius-full;
  background: var(--emerald-500, #10b981);
  color: $slate-900;
  font-size: $font-size-10;
  font-weight: $font-weight-black;
}

.mmo-mission-desc {
  margin: 0;
  color: var(--slate-200, #e2e8f0);
  font-size: $font-size-11;
  line-height: 1.3;
}

.mmo-owned-bar {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.mmo-owned-pill {
  padding: 2px 6px;
  border-radius: $radius-full;
  font-size: $font-size-10;
  font-weight: $font-weight-extrabold;

  &.is-hm {
    background: $sky-dark;
    color: $white;
  }

  &.is-key {
    background: $amber-dark;
    color: $yellow-light;
  }
}

/* --- Top-Right: Route Chip + Buffs --- */
.mmo-top-right-wrap {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: calc(var(--z-low) - 2);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: $spacing-sm-alt;
  pointer-events: auto;
}

.mmo-map-tools {
  position: absolute;
  top: 90px;
  right: 12px;
  z-index: calc(var(--z-low) - 6);
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  pointer-events: auto;
}

.mmo-tool-circle {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: $font-size-16;
  cursor: pointer;
  box-shadow: $shadow-card;

  &:hover {
    border-color: var(--amber-300, #fcd34d);
  }
}

.mmo-route-chip {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs-5;
  padding: 6px 11px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: $font-size-12;
  font-weight: $font-weight-bold;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: $shadow-card;
}

.mmo-chip-sep {
  color: var(--gray, #94a3b8);
}

.mmo-faction-text {
  color: $sky;
  font-weight: $font-weight-extrabold;
}

.mmo-route-row {
  display: inline-flex;
  align-items: center;
  gap: $spacing-sm-alt;
}

.mmo-spawns-chip {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 30px;
  height: 30px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: $font-size-12;
  cursor: pointer;
  box-shadow: $shadow-card;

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
  gap: $spacing-xs;
  padding: 3px 8px;
  border: 1px solid Rgb(255 255 255 / 20%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 90%);
  font-size: $font-size-11;
  font-weight: $font-weight-bold;
  cursor: pointer;

  &.is-amber {
    color: $amber-300;
    border-color: Rgb(251 191 36 / 55%);
  }

  &.is-sky {
    color: $blue-300;
    border-color: Rgb(56 189 248 / 55%);
  }

  &.is-emerald {
    color: $emerald-400;
    border-color: Rgb(52 211 153 / 55%);
  }
}

.mmo-buffs-toggle {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs-5;
  padding: 4px 9px;
  border: 1px solid Rgb(251 191 36 / 55%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: $font-size-11;
  font-weight: $font-weight-bold;
  cursor: pointer;
}

.mmo-buffs-dropdown {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: calc(var(--z-low) + 5);
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  min-width: 215px;
  padding: 8px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-lg-alt;
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  font-size: $font-size-11;
  box-shadow: $shadow-card;
}

.mmo-buffs-dd-title {
  font-weight: $font-weight-extrabold;
  border-bottom: 1px solid Rgb(255 255 255 / 12%);
  padding-bottom: 3px;
}

.mmo-buffs-dd-row {
  display: flex;
  justify-content: space-between;
  gap: $spacing-sm;
  width: 100%;
  padding: 3px 5px;
  border: none;
  border-radius: $radius-md;
  background: transparent;
  color: $white;
  font-size: inherit;
  text-align: left;
  cursor: default;

  &.is-event {
    color: $emerald-400;
    cursor: pointer;

    &:hover {
      background: $slate-800;
    }
  }
}

.mmo-buffs-dd-time {
  color: var(--gray, #94a3b8);
}

/* --- Left Edge: Vertical 6-Slot Team Rail --- */
.mmo-team-rail {
  position: absolute;
  top: 56px;
  left: 10px;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs-5;
  pointer-events: auto;
}

.mmo-team-slot {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  width: 48px;
  min-height: 52px;
  padding: 3px 4px 4px;
  border: 1px solid Rgb(148 163 184 / 40%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 88%);
  color: var(--white, #fff);
  cursor: pointer;
  box-shadow: $shadow-card;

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
    border-color: $amber;
    outline: 2px dashed #fbbf24;
    outline-offset: -2px;
  }
}

.mmo-slot-num {
  position: absolute;
  top: 1px;
  left: 4px;
  color: var(--gray, #94a3b8);
  font-size: $font-size-8;
  font-weight: $font-weight-extrabold;
}

.mmo-slot-sprite {
  width: 28px;
  height: 28px;
  object-fit: contain;
  image-rendering: pixelated;
}

.mmo-slot-empty-dot {
  color: var(--gray, #94a3b8);
  font-size: $font-size-13;
}

.mmo-slot-lv {
  font-size: $font-size-9;
  font-weight: $font-weight-extrabold;
  line-height: 1.1;
}

.mmo-slot-hp-track {
  width: 100%;
  height: 4px;
  border-radius: $radius-full;
  background: Rgb(51 65 85 / 90%);
  margin-top: 2px;
  overflow: hidden;
}

.mmo-slot-hp-fill {
  height: 100%;
  border-radius: $radius-full;

  &.is-high {
    background: $emerald-400;
  }

  &.is-mid {
    background: $amber;
  }

  &.is-low {
    background: $red-light;
  }
}

/* --- Bottom-Left: Chat + Circular Menu + Eggs Pill --- */
.mmo-bottom-left-cluster {
  position: absolute;
  bottom: 12px;
  left: 12px;
  display: flex;
  align-items: flex-end;
  gap: $spacing-sm;
  pointer-events: auto;
}

.mmo-left-stack {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-sm;
}

.mmo-chat-circle {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: $font-size-16;
  cursor: pointer;
  box-shadow: $shadow-card;
}

.mmo-menu-anchor {
  position: relative;
}

.mmo-menu-circle {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  width: 52px;
  height: 52px;
  border: 2px solid Rgb(255 255 255 / 35%);
  border-radius: $radius-full;
  background: $amber-dark;
  color: $slate-900;
  cursor: pointer;
  box-shadow: $shadow-card;
}

.mmo-menu-icon {
  font-size: $font-size-16;
  font-weight: $font-weight-black;
  line-height: 1;
}

.mmo-menu-label {
  font-size: $font-size-10;
  font-weight: $font-weight-black;
  line-height: 1.15;
}

.mmo-menu-drawer {
  position: absolute;
  bottom: 60px;
  left: 0;
  z-index: calc(var(--z-low) + 10);
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  min-width: 220px;
  max-height: calc(100dvh - 100px);
  padding: 6px 8px;
  border: 1px solid Rgb(250 204 21 / 50%);
  border-radius: $radius-xl-alt;
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  overflow-y: auto;
  box-shadow: $shadow-card-dark;
}

.mmo-menu-profile {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
  padding: 6px 8px;
  border-radius: $radius-lg;
  background: $slate-800;
  font-size: $font-size-11;
  margin-bottom: 4px;
}

.mmo-menu-trainer {
  font-weight: $font-weight-extrabold;
}

.mmo-menu-currencies {
  color: var(--amber-300, #fcd34d);
  font-weight: $font-weight-bold;
}

.mmo-menu-search-wrap {
  margin-bottom: 5px;
}

.mmo-menu-search {
  width: 100%;
  padding: 5px 8px;
  border: 1px solid Rgb(148 163 184 / 35%);
  border-radius: $radius-7;
  background: $slate-900;
  color: var(--white, #fff);
  font-size: $font-size-11;
  box-sizing: border-box;

  &::placeholder {
    color: var(--gray, #94a3b8);
  }
}

.mmo-menu-favs {
  padding: 5px;
  border: 1px solid Rgb(250 204 21 / 25%);
  border-radius: $radius-lg;
  background: Rgb(250 204 21 / 8%);
  margin-bottom: 5px;
}

.mmo-menu-favs-label {
  color: var(--amber-300, #fcd34d);
  font-size: $font-size-9;
  font-weight: $font-weight-black;
  letter-spacing: 0.06em;
  margin-bottom: 4px;
}

.mmo-menu-favs-grid {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.mmo-fav-chip {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: 3px 7px;
  border: 1px solid Rgb(250 204 21 / 40%);
  border-radius: $radius-full;
  background: $slate-800;
  color: var(--white, #fff);
  font-size: $font-size-10;
  font-weight: $font-weight-bold;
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
  gap: $spacing-2xs;
}

.mmo-fav-star {
  height: 24px;
  border: none;
  border-radius: $radius-md;
  background: transparent;
  color: var(--gray, #94a3b8);
  font-size: $font-size-12;
  flex: 0 0 22px;
  cursor: pointer;

  &:hover {
    background: $slate-800;
  }

  &.is-pinned {
    color: $amber;
  }
}

.mmo-menu-empty {
  padding: 10px 6px;
  color: var(--gray, #94a3b8);
  font-size: $font-size-11;
  text-align: center;
}

.mmo-menu-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-width: 0;
  padding: 4px 9px;
  border: none;
  border-radius: $radius-7;
  background: transparent;
  color: var(--white, #fff);
  font-size: $font-size-12;
  font-weight: $font-weight-bold;
  flex: 1;
  cursor: pointer;

  &:hover {
    background: $slate-800;
  }
}

.mmo-menu-hint {
  color: var(--gray, #94a3b8);
  font-size: $font-size-11;
  font-weight: $font-weight-bold;
}

.mmo-menu-badge {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: $radius-full;
  background: $red-600;
  color: $white;
  font-size: $font-size-10;
  font-weight: $font-weight-extrabold;
}

.mmo-menu-circle-badge {
  position: absolute;
  top: -3px;
  right: -3px;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border: 2px solid #0f172a;
  border-radius: $radius-full;
  background: $red-600;
  color: $white;
  font-size: $font-size-10;
  font-weight: $font-weight-black;
}

.mmo-menu-divider {
  height: 1px;
  margin: 3px 0;
  background: Rgb(255 255 255 / 12%);
}

.mmo-eggs-pill {
  display: inline-flex;
  align-items: center;
  gap: $spacing-sm;
  padding: 7px 12px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 92%);
  color: var(--white, #fff);
  font-size: $font-size-12;
  font-weight: $font-weight-extrabold;
  cursor: pointer;
  box-shadow: $shadow-card;

  &.is-ready {
    border: 2px solid #fbbf24;
    background: Rgb(120 53 15 / 92%);
    color: $amber-300;
  }
}

.mmo-eggs-bar {
  width: 44px;
  height: 6px;
  border-radius: $radius-full;
  background: $slate-700;
  overflow: hidden;
}

.mmo-eggs-fill {
  height: 100%;
  border-radius: $radius-full;
  background: $amber;
}

.mmo-eggs-pct {
  color: $amber-300;
  font-size: $font-size-11;
}

/* --- Toast --- */
.mmo-quest-toast {
  position: absolute;
  top: 14px;
  left: 50%;
  z-index: var(--z-map-spawns);
  display: flex;
  align-items: center;
  gap: $spacing-md-alt;
  min-width: 240px;
  max-width: 90%;
  padding: 10px 14px;
  border: 2px solid var(--emerald-400, #34d399);
  border-radius: $radius-xl-alt;
  background: Rgb(15 23 42 / 96%);
  color: var(--white, #fff);
  transform: Translatex(-50%);
  pointer-events: auto;
  box-shadow: $shadow-card-dark;
}

.mmo-toast-icon {
  font-size: $font-size-18;
}

.mmo-toast-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  flex: 1;
}

.mmo-toast-title {
  color: var(--emerald-300, #6ee7b7);
  font-size: $font-size-13;
}

.mmo-toast-sub {
  color: var(--slate-200, #e2e8f0);
  font-size: $font-size-11;
}

.mmo-toast-close {
  border: none;
  background: transparent;
  color: var(--gray, #94a3b8);
  font-size: $font-size-14;
  cursor: pointer;
}

@media (width <= 640px) {
  .mmo-mission-wrap {
    top: 52px;
    left: 8px;
    max-width: min(200px, calc(100dvw - 180px));
  }

  .mmo-top-right-wrap {
    top: 8px;
    right: 8px;
    left: 8px;
    align-items: flex-end;
    max-width: calc(100% - 16px);
  }

  .mmo-route-row {
    justify-content: flex-end;
    max-width: 100%;
  }

  .mmo-route-chip {
    max-width: calc(100dvw - 56px);
    overflow: hidden;
  }

  .mmo-route-name {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mmo-map-tools {
    top: auto;
    right: 8px;
    bottom: 156px;
    flex-direction: column;
    gap: $spacing-sm-alt;
  }

  .mmo-tool-circle {
    width: 34px;
    height: 34px;
    font-size: $font-size-14;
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
    z-index: calc(var(--z-low) - 4);
  }

  .mmo-left-stack {
    flex-direction: row;
    align-items: center;
    gap: $spacing-sm-alt;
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
