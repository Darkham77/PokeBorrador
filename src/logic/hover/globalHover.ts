import { gsap } from 'gsap';

import { triggerEnter } from './hoverEnter.ts';
import { is3DButton, getElementShadowColorAndDepth } from './hoverHelpers.ts';
import { triggerLeave } from './hoverLeave.ts';

const activeHoveredElements = new Set<HTMLElement>();

function isInsideCustomHoverBoundary(el: HTMLElement): boolean {
  return Boolean(el.closest('[data-gsap-custom-hover="true"]'));
}

export function initGlobalHoverSystem(): void {
  if (typeof globalThis.window === 'undefined') return;

  const selectors =
    '.pokecenter-banner, .pc-banner, .egg-hud-card, .egg-card, .pokemon-display-card, .box-pokemon-card, .team-swap-card, .pokemon-summary-card, .unified-card, .interactive-pill, .trainer-card, .class-card, .item-node, .pv-tooltip-trigger, .friend-card, .map-row, .hud-pill, .shop-item-card, .bc-shop-item-card, .war-shop-item-card, .hud-nav-btn, .list-item, .market-item-wrapper, .quick-item-card, .gym-card, .pdx-pokemon-card, .inventory-item-card, .trainer-avatar-container, .badge-icon, .main-sprite, .edit-nick-btn, .upd-tab-btn, .info-item, .map-pill, .location-tag, .faction-status-pill, .dom-badge, .btn-catch-ball, button, [role="button"], .btn-confirm, .btn-cancel';

  // Listen to mouseover (bubbles)
  document.addEventListener('mouseover', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Find all interactive ancestors matching our interactive selectors
    const currentInteractive = new Set<HTMLElement>();
    let curr: HTMLElement | null = target;
    while (curr && curr !== document.body) {
      if (curr.matches(selectors) && !isInsideCustomHoverBoundary(curr)) {
        currentInteractive.add(curr);
      }
      curr = curr.parentElement;
    }

    // 1. Trigger leave for elements no longer hovered (use snapshot to prevent mutation during iteration)
    for (const el of Array.from(activeHoveredElements)) {
      if (!currentInteractive.has(el)) {
        triggerLeave(el);
        activeHoveredElements.delete(el);
      }
    }

    // 2. Trigger enter for new elements
    for (const el of currentInteractive) {
      if (!activeHoveredElements.has(el)) {
        triggerEnter(el);
        activeHoveredElements.add(el);
      }
    }
  });

  // Clear all when mouse leaves document entirely
  document.addEventListener('mouseleave', () => {
    for (const el of activeHoveredElements) {
      triggerLeave(el);
    }
    activeHoveredElements.clear();
  });

  // Click/press scaling feedback
  document.addEventListener('mousedown', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const el = target.closest<HTMLElement>(selectors);
    if (el && !el.dataset.gsapHover && !isInsideCustomHoverBoundary(el)) {
      const isCloseBtn =
        el.classList.contains('modal-close-btn') ||
        el.classList.contains('modal-close-btn-floating');
      const isConfirm = is3DButton(el);
      const isCancel = el.classList.contains('btn-cancel');
      const isRetro =
        !!el.closest('.variant-retro') &&
        !Array.from(el.classList).some((cls) => cls.startsWith('btn-vicio'));
      const is3D = isConfirm || (isCancel && isRetro);

      const PRESS_ANIMATION_DURATION_SEC = 0.08;
      const CLICK_SCALE_FACTOR = 0.96;

      if (isCloseBtn) {
        gsap.to(el, {
          scale: 0.9,
          duration: PRESS_ANIMATION_DURATION_SEC,
          ease: 'power1.out',
          overwrite: 'auto'
        });
      } else if (is3D) {
        const shadowInfo = getElementShadowColorAndDepth(el);
        if (isRetro) {
          gsap.to(el, {
            x: 0,
            y: 0,
            boxShadow: `2px 2px 1.5px ${shadowInfo.color}`,
            duration: PRESS_ANIMATION_DURATION_SEC,
            ease: 'power1.out',
            overwrite: 'auto'
          });
        } else {
          const targetDepth = Math.max(0, shadowInfo.depth - 2);
          gsap.to(el, {
            y: 2,
            boxShadow: `0 ${targetDepth}px 1.5px ${shadowInfo.color}`,
            duration: PRESS_ANIMATION_DURATION_SEC,
            ease: 'power1.out',
            overwrite: 'auto'
          });
        }
      } else {
        gsap.to(el, {
          scale: CLICK_SCALE_FACTOR,
          duration: PRESS_ANIMATION_DURATION_SEC,
          ease: 'power1.out',
          overwrite: 'auto'
        });
      }
    }
  });

  document.addEventListener('mouseup', (e) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const el = target.closest<HTMLElement>(selectors);
    if (
      el &&
      activeHoveredElements.has(el) &&
      !el.dataset.gsapHover &&
      !isInsideCustomHoverBoundary(el)
    ) {
      triggerEnter(el);
    }
  });
}
