# Purpose

Manage the logic and assets of ui.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- Follow standard repository modularity guidelines.
- **HUD Action Modals Idle & Hover Preloading (`ActionButtons.vue`)**: Primary HUD action controls (Profile, Settings, Library) must prefetch their lazy-loaded modal SFC chunks during browser idle time (`requestIdleCallback`) and on container/button hover (`@mouseenter`), ensuring instantaneous modal opening without on-demand compilation delays in development or network latency in production.
- **Criminality Bar HUD (`CriminalityBar.vue`)**: Visual gauge floating on map tab exclusively for Team Rocket members. Exposes explicit test IDs (`#criminality-bar`, `#criminality-bar-fill`, `#criminality-percent-label`), calculates excess levels via `calculatePoliceBonusLevel()`, enforces a visual height ceiling of 100%, and activates red pulse/glow upon reaching or exceeding 100% criminality.
  - **Fixed Viewport Vertical Centering**: Positioned fixed on the right viewport margin and vertically centered across the full screen using pure CSS Box Alignment (`top: 0; bottom: 0; margin-block: auto; height: fit-content;`), preventing clipping across varying display heights and avoiding GSAP transform conflicts.
- **Unified Notifications Widget & Edge Anchoring (`ToastNotification.vue`, `KantoNotificationsPopover.vue`)**: Mount the notification history bell (`#btn-mmo-notifications`) and `KantoNotificationsPopover` directly inside `#notification-stack` so bell, history, and floating toasts share the single draggable `notifications` widget. Always preserve `hudLayout.widgets.notifications` coordinates even when modals, battles, or chat are open (only elevate `z-index`). Anchor `#notification-stack` to the bell's own edge (`right`/`left`, `bottom`/`top` with `flex-direction: column-reverse` on the bottom half) and derive drag offsets from `#btn-mmo-notifications` so toggling the preview toast or receiving new toasts produces `0px` drift. Default to top-right on desktop (`top: 100px; right: 64px`) and mobile (`top: 90px; right: 10px; max-width: calc(100dvw - 72px)`), with solid `$slate-900` popover background and directional `alignX`/`alignY` placement.
- **Responsive Radio Broadcast Slot (`RadioBroadcastBanner.vue`)**: On desktop (`>= 1200px`), occupy the safe top gap between the mission pill and the top-right status cluster (`inset: 14px 404px auto 256px; max-width: 1260px; margin-inline: auto;`) with a compact dock (`min-width: 144px`). On mobile (`<= 640px`), span `calc(100dvw - 16px)` at `46px` height with `min-width: 0` on the dock so the announcement text retains the majority of screen width.

## Key Files

- `ConnectionWarning.vue`: Module implementation.
- `HUD_Navigation.vue`: Module implementation.
- `HUD_SidebarLeft.vue`: Module implementation.
- `ToastNotification.vue`: Module implementation.
- [`ActionButtons.vue`](./ActionButtons.vue): Module implementation.
- [`CriminalityBar.vue`](./CriminalityBar.vue): Module implementation.
- [`RadioBroadcastBanner.vue`](./RadioBroadcastBanner.vue): Live floating radio broadcast ticker banner.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run standard validation scripts.

## Child DOX Index

- [navigation/](./navigation/AGENTS.md): Modular HUD navigation groups and submenus.
