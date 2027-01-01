import { ref, watch, type Ref } from 'vue';

import {
  useKeyboardRouter,
  type RoutableKeyboardContext
} from '@/composables/ui/useKeyboardRouter';
import { useWindowListener } from '@/composables/ui/useWindowListener';
import { useUIStore } from '@/stores/ui';

const SPATIAL_DIRECTIONS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] as const;
export type SpatialDirection = (typeof SPATIAL_DIRECTIONS)[number];

export interface UseModalSpatialNavOptions {
  panelRef: Ref<HTMLElement | null>;
  isActive: Ref<boolean>;
  context?: RoutableKeyboardContext;
}

const SPATIAL_NAV_PRIORITY = 1;
const ORTHOGONAL_WEIGHT = 2.5;
const SPATIAL_DIRECTION_SET: ReadonlySet<string> = new Set(SPATIAL_DIRECTIONS);

export const SPATIAL_CANDIDATE_SELECTOR =
  'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [role="button"]:not([aria-disabled="true"]), [tabindex]:not([tabindex="-1"]):not(:disabled)';

const VUE_MANAGED_CARD_SELECTOR =
  '[data-kb-grid-card="true"], .shop-item-card, .bc-shop-item-card, .rep-shop-item-card, .war-shop-item-card, .inventory-item-card';

const NATIVE_ACTIVATING_TAGS: ReadonlySet<string> = new Set([
  'BUTTON',
  'A',
  'INPUT',
  'SELECT',
  'TEXTAREA'
]);

function isSpatialDirection(key: string): key is SpatialDirection {
  return SPATIAL_DIRECTION_SET.has(key);
}

function getInteractiveCandidates(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(SPATIAL_CANDIDATE_SELECTOR)).filter(
    (el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      if (globalThis.getComputedStyle(el).visibility === 'hidden') return false;
      return !el.closest('[aria-hidden="true"], [inert]');
    }
  );
}

function findBestSpatialCandidate(
  originRect: DOMRect,
  direction: SpatialDirection,
  candidates: readonly HTMLElement[],
  currentOrigin: HTMLElement | null
): HTMLElement | null {
  const cx = originRect.left + originRect.width / 2;
  const cy = originRect.top + originRect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const el of candidates) {
    if (el === currentOrigin) continue;
    const rect = el.getBoundingClientRect();
    const tx = rect.left + rect.width / 2;
    const ty = rect.top + rect.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    let primary: number;
    let ortho: number;
    if (direction === 'ArrowRight') {
      if (dx <= 0) continue;
      primary = dx;
      ortho = Math.abs(dy);
    } else if (direction === 'ArrowLeft') {
      if (dx >= 0) continue;
      primary = -dx;
      ortho = Math.abs(dy);
    } else if (direction === 'ArrowDown') {
      if (dy <= 0) continue;
      primary = dy;
      ortho = Math.abs(dx);
    } else {
      if (dy >= 0) continue;
      primary = -dy;
      ortho = Math.abs(dx);
    }

    const score = primary + ortho * ORTHOGONAL_WEIGHT;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

function canExitEditable(target: HTMLElement, direction: SpatialDirection): boolean {
  if (target instanceof HTMLSelectElement) {
    return direction === 'ArrowLeft' || direction === 'ArrowRight';
  }
  if (target instanceof HTMLInputElement) {
    if (direction === 'ArrowUp' || direction === 'ArrowDown') return true;
    if (target.type === 'range') return false;
    if (target.selectionStart === null || target.selectionEnd === null) return true;
    if (direction === 'ArrowLeft') return target.selectionStart === 0 && target.selectionEnd === 0;
    return (
      target.selectionStart === target.value.length && target.selectionEnd === target.value.length
    );
  }
  if (target instanceof HTMLTextAreaElement) {
    if (direction === 'ArrowLeft') return target.selectionStart === 0 && target.selectionEnd === 0;
    if (direction === 'ArrowRight') {
      return (
        target.selectionStart === target.value.length && target.selectionEnd === target.value.length
      );
    }
    if (direction === 'ArrowUp') {
      return !target.value.slice(0, target.selectionStart).includes('\n');
    }
    return !target.value.slice(target.selectionEnd).includes('\n');
  }
  return false;
}

/**
 * Universal 2D spatial keyboard navigation across all visible interactive controls inside a modal.
 */
export function useModalSpatialNav(options: UseModalSpatialNavOptions): void {
  const uiStore = useUIStore();
  const { registerKeyboardHandler } = useKeyboardRouter();
  const highlightedEl = ref<HTMLElement | null>(null);

  const clearHighlight = (): void => {
    const prev = highlightedEl.value;
    if (prev && !prev.matches(VUE_MANAGED_CARD_SELECTOR)) {
      prev.classList.remove('is-kb-selected');
    }
    highlightedEl.value = null;
  };

  const applyFocusTarget = (target: HTMLElement): void => {
    clearHighlight();
    target.focus();
    if (!target.matches(VUE_MANAGED_CARD_SELECTOR)) {
      target.classList.add('is-kb-selected');
      highlightedEl.value = target;
    }
    target.scrollIntoView?.({ block: 'nearest' });
  };

  const moveSpatially = (direction: SpatialDirection): boolean => {
    const panel = options.panelRef.value;
    if (!panel) return false;
    const candidates = getInteractiveCandidates(panel);
    if (candidates.length === 0) return false;

    const activeEl =
      typeof globalThis.document !== 'undefined' ? globalThis.document.activeElement : null;
    const activeCandidate =
      activeEl instanceof HTMLElement && candidates.includes(activeEl) ? activeEl : null;
    const originEl =
      activeCandidate ?? highlightedEl.value ?? panel.querySelector<HTMLElement>('.is-kb-selected');

    if (!originEl || !panel.contains(originEl)) {
      const first = candidates[0];
      if (!first) return false;
      applyFocusTarget(first);
      return true;
    }

    const best = findBestSpatialCandidate(
      originEl.getBoundingClientRect(),
      direction,
      candidates,
      originEl
    );
    if (!best) return false;
    applyFocusTarget(best);
    return true;
  };

  watch(
    () => options.isActive.value && !uiStore.isTouchDevice,
    (enabled) => {
      if (!enabled) clearHighlight();
    }
  );

  useWindowListener('pointerdown', () => {
    clearHighlight();
  });

  registerKeyboardHandler(
    options.context ?? 'modal',
    (e: KeyboardEvent): boolean => {
      if (!options.isActive.value || uiStore.isTouchDevice) return false;

      if (isSpatialDirection(e.key)) {
        return moveSpatially(e.key);
      }

      if (e.key === ' ' || e.key === 'Enter') {
        const panel = options.panelRef.value;
        const activeEl =
          typeof globalThis.document !== 'undefined' ? globalThis.document.activeElement : null;
        if (
          panel &&
          activeEl instanceof HTMLElement &&
          panel.contains(activeEl) &&
          !NATIVE_ACTIVATING_TAGS.has(activeEl.tagName.toUpperCase())
        ) {
          activeEl.click();
          return true;
        }
      }

      return false;
    },
    SPATIAL_NAV_PRIORITY
  );

  useWindowListener('keydown', (e: KeyboardEvent) => {
    if (!options.isActive.value || uiStore.isTouchDevice) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (!isSpatialDirection(e.key)) return;

    const target = e.target;
    const panel = options.panelRef.value;
    if (!(target instanceof HTMLElement) || !panel || !panel.contains(target)) return;

    const tag = target.tagName.toUpperCase();
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return;

    if (
      target.dataset.chromeSearch === 'true' &&
      (e.key === 'ArrowDown' || e.key === 'ArrowRight')
    ) {
      return;
    }

    if (!canExitEditable(target, e.key)) return;
    if (moveSpatially(e.key)) {
      e.preventDefault();
    }
  });
}
