# Estudio de Arquitectura Modular de Temas UI

> **Estado:** Diseño futuro alineado con `AGENTS.md`, `.auditor/audit.config.ts`, `scss-best-practices` y `/domain-type-first`.

---

## 1. Diagnóstico del Codebase (Snapshot Puntual)

- **Volumen de referencia al momento del estudio:** ~436 archivos `.vue` y ~154 archivos `.scss`/`.css` (31 `.styles.scss` co-ubicados). Estas cifras son orientativas y evolucionan con cada feature.
- **Estilos de botones:** `src/styles/core/mixins/_buttons.scss` y `src/styles/components/_buttons.scss` (`.btn-vicio-info`, `.btn-vicio-neutral`, `.btn-vicio-start`, `.btn-vicio-claim`, tamaños `.btn-vicio-xs/sm/md/lg/full`).
- **Tokens existentes:** `BattleInfoCard.styles.scss`, `HPBar.vue` y `_base-modal.scss` usan tokens SCSS; el motor de temas solo debe re-mapear custom properties CSS raíz (`--ui-panel-radius`, `--ui-panel-clip`, `--ui-control-clip`).
- **Iconografía pixel-art reutilizable:** ya existe el catálogo verificado [`src/data/ui/uiIcons.ts`](../../src/data/ui/uiIcons.ts) (`UI_ICON_IDS`, `UI_ICON_PATHS`, `resolveUiIconSrc`) y el componente [`src/components/common/PVIcon.vue`](../../src/components/common/PVIcon.vue).
- **Modales activos de referencia:** mochila es `InventoryModal.vue`, perfil es `ProfileModal.vue` y ajustes es `SettingsModal.vue`.

---

## 2. Reglas de Cumplimiento Obligatorias

1. **GSAP Exclusivo (cero CSS `transition` y cero `transform: none !important`):**
   - Orquestar micro-interacciones táctiles con `v-gsap-hover` o un composable GSAP usando constantes `_SEC` centralizadas en `src/logic/constants/animations.ts`.
2. **Sin colores crudos en `<style scoped>` (`scssArchitecture.allowScopedColors: false`):**
   - En `PVPanel.vue`, consumir exclusivamente custom properties definidas en `src/styles/tokens/_contracts.scss` (`var(--ui-panel-shadow-color)`, `var(--ui-panel-surface-bg)`, `var(--ui-panel-bevel-color)`).
3. **`/domain-type-first` Estricto:**
   - En `PVPanel.vue`, definir `PV_PANEL_TAGS = ['div', 'section', 'form', 'dialog', 'article'] as const` en un archivo compañero `pvPanelTypes.ts` (evitando `export` dentro de `<script setup>`).
   - En `src/stores/theme.ts` (Pinia 4 Setup Store), definir `UI_THEME_IDS = ['gba-wingull', 'modern', 'cyber-neon'] as const` y `PIXEL_SCALE_VALUES = [2, 3, 4] as const`, persistiendo en `safeStorage` con clave en `LOCAL_STORAGE_KEYS`.
4. **Sin capa de retrocompatibilidad (`AGENTS.md`):**
   - Migrar clases `.btn-vicio-*` hacia la primitiva unificada por lotes limpios, sin shims ni aliases duplicados.

---

## 3. Fases de Implementación

1. **Fase 1 — Contratos de Tokens (`src/styles/tokens/`):**
   - `_contracts.scss`, `_theme-gba-wingull.scss`, `_theme-modern.scss`, `_theme-cyber-neon.scss`, conectados en `src/styles/_index.scss` vía `[data-ui-theme="..."]` en `<html>`.
2. **Fase 2 — Store y Primitivas (`src/stores/theme.ts`, `src/components/common/PVPanel.vue` + `pvPanelTypes.ts`):**
   - Store Pinia 4 (`useThemeStore`) + selector de tema en `SettingsModal.vue`.
   - Integrar `BaseModal.vue` con `var(--ui-panel-clip)` / `var(--ui-panel-radius)`.
3. **Fase 3 — Migración de Controles e Inputs:**
   - Unificar `--ui-control-clip` en `input, select, textarea` dentro de `src/styles/core/_base.scss` y migrar botones directamente.

---

## Verificación Estándar

- `npm run auditor:scss-architecture`
- `npm run auditor:stylelint`
- `npm run auditor:gsap-animations`
- `npm run auditor:domain-types`
- `npm run auditor:component-styles`
- `npm run test` y `npm run auditor`
