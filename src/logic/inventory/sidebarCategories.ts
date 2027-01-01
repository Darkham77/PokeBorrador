import { CATEGORY_LABELS } from '@/data/inventory/items';
import {
  SIDEBAR_CATEGORY_IDS,
  type BagMainTab,
  type SidebarCategoryId
} from '@/types/inventory/items';

export interface SidebarCategoryItem {
  readonly id: SidebarCategoryId;
  readonly label: string;
  readonly icon: string;
}

const SIDEBAR_CATEGORY_SET: ReadonlySet<string> = new Set(SIDEBAR_CATEGORY_IDS);

export function isSidebarCategoryId(id: string): id is SidebarCategoryId {
  return SIDEBAR_CATEGORY_SET.has(id);
}

export function toSidebarCategoryId(id: string): SidebarCategoryId {
  return isSidebarCategoryId(id) ? id : 'todos';
}

const MATERIAL_CATEGORIES: readonly SidebarCategoryItem[] = [
  { id: 'todos', label: 'Todos', icon: '📦' },
  { id: 'raw_material', label: CATEGORY_LABELS.raw_material, icon: '🪵' },
  { id: 'refined_material', label: CATEGORY_LABELS.refined_material, icon: '🪙' },
  { id: 'component', label: CATEGORY_LABELS.component, icon: '⚙️' }
];

const PRODUCT_CATEGORIES: readonly SidebarCategoryItem[] = [
  { id: 'todos', label: 'Todos', icon: '📦' },
  { id: 'utilizables', label: 'Utilizables', icon: '⭐' },
  { id: 'stones', label: CATEGORY_LABELS.stones || 'Piedras', icon: '💎' },
  { id: 'pokeballs', label: CATEGORY_LABELS.pokeballs, icon: '⚪' },
  { id: 'potions', label: CATEGORY_LABELS.potions, icon: '🧪' },
  { id: 'combat_held', label: CATEGORY_LABELS.combat_held, icon: '🎒' },
  { id: 'breeding_held', label: CATEGORY_LABELS.breeding_held, icon: '🥚' },
  { id: 'machinery', label: CATEGORY_LABELS.machinery, icon: '🏭' },
  { id: 'tools', label: CATEGORY_LABELS.tools, icon: '🛠️' },
  { id: 'tms', label: CATEGORY_LABELS.tms, icon: '📀' },
  { id: 'otros', label: CATEGORY_LABELS.otros, icon: '✨' }
];

/**
 * Returns the ordered category items shown in UnifiedSidebar for a given main tab.
 */
export function getOrderedSidebarCategories(
  mainTab: BagMainTab,
  availableCategories?: readonly SidebarCategoryId[]
): readonly SidebarCategoryItem[] {
  const allCats = mainTab === 'materiales' ? MATERIAL_CATEGORIES : PRODUCT_CATEGORIES;
  if (!availableCategories) return allCats;

  const availSet: ReadonlySet<SidebarCategoryId> = new Set(availableCategories);
  return allCats.filter((cat) => cat.id === 'todos' || availSet.has(cat.id));
}

/**
 * Cycles to the next (+1) or previous (-1) category id in an ordered list.
 */
export function cycleCategoryId(
  categories: readonly SidebarCategoryItem[],
  currentId: SidebarCategoryId,
  delta: 1 | -1
): SidebarCategoryId {
  if (categories.length === 0) return 'todos';
  const idx = categories.findIndex((c) => c.id === currentId);
  const baseIdx = idx === -1 ? 0 : idx;
  const nextIdx = (baseIdx + delta + categories.length) % categories.length;
  return categories[nextIdx]?.id ?? 'todos';
}
