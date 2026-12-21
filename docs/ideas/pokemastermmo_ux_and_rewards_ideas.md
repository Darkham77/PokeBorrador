# PokéMaster MMO → Adaptación UX/UI y Recompensas para Poké Vicio

> **Estado:** Adaptado a las reglas, monedas (**0% P2W**: `₽`, `BC`, `War Coins`, `Reputación`) y arquitectura de Poké Vicio.

---

## 1. Principios de Adaptación a Poké Vicio

- **Monedas canónicas (0% P2W):** `₽` (`money`), `BC` (`battleCoins`), `War Coins` (`warCoins`) y cosméticos desbloqueables jugando (sin monetización ni bonos de pago).
- **Guardería fiel a Poké Vicio:**
  1. Padres no consumibles con sistema de **Vigor** (`pokemon.vigor`: `6` salvajes, `3` crías, retiro en `0`).
  2. **Eclosión por pasos/combates** (`PokemonEgg.steps` en [`src/types/pokemon/pokemon.ts`](../../src/types/pokemon/pokemon.ts)).
  3. Se conservan **`EggWarehouse`** y **`FossilCloning`** dentro de [`src/components/modals/DaycareModal.vue`](../../src/components/modals/DaycareModal.vue).
  4. `MARKET_ASSET_TYPES` en [`src/logic/economy/market.ts`](../../src/logic/economy/market.ts) soporta `'pokemon' | 'item' | 'money'` (sin venta de huevos incubando).
- **Whitelist estricta:** especies de **Kanto (Gen 1) + los 8 bebés Gen 2**.

---

## 2. Roadmap en 3 Fases

### Fase 1 — HUD Shell, Dock Personalizable, Menú Buscable y Switcher (`[1]`–`[6]`)

- **Ya implementado:**
  - `BaseModal.vue` con `role="dialog"` y `aria-modal="true"`.
  - `useAudioStore` exponiendo `bgmVolume`, `sfxVolume` e `isMuted`.
  - [`src/logic/modals/metadata.ts`](../../src/logic/modals/metadata.ts): define `{ isFullscreen, obscuresBackground, dismissMode, singletonPolicy }` para 8 modales y exporta `QUICK_SWITCHER_MODALS` (`[1]` `Map`, `[2]` `Box`, `[3]` `Inventory`, `[4]` `Shop`, `[5]` `Daycare`, `[6]` `Pokedex`).
  - Composable [`src/composables/ui/useGlobalModalHotkeys.ts`](../../src/composables/ui/useGlobalModalHotkeys.ts).
- **Pendiente de conectar:**
  - Montar `useGlobalModalHotkeys()` en `src/views/game/MainGameView.vue`.
  - `MenuDrawerModal.vue` (5 categorías: `Jugar`, `Equipo`, `Tiendas`, `Social`, `Yo`, barra `FAVORITOS` y buscador en vivo, animado con GSAP) + favoritos persistidos en `useUIStore` y `HUD_Navigation.vue`.

### Fase 2 — Calidad de Vida en PC (`BoxView`), Tiendas y Mercado (GTS)

- **PC ([`src/components/box/BoxView.vue`](../../src/components/box/BoxView.vue)):**
  - Split desktop de 3 columnas (`Equipo 0/6` | `Grilla de Cajas` | `Inspector`), navegación por teclado (`Flechas`, `Q`/`E`, `Enter`), multi-selección y chip rápido `31` respetando `₽` y el Hard Level Cap (`levelCapEngine.ts`).
- **Tiendas ([`src/stores/inventory/shop.ts`](../../src/stores/inventory/shop.ts), [`ShopModal.vue`](../../src/components/modals/ShopModal.vue), [`BCShopModal.vue`](../../src/components/modals/BCShopModal.vue)):**
  - Filtro `"Solo lo que puedo pagar"` (`affordableOnly`) y selector de cantidad (`+1`, `+5`, `máx.`) con vista previa de saldo restante.
- **Mercado / GTS ([`src/components/market/MarketFilters.vue`](../../src/components/market/MarketFilters.vue), [`MarketExplorer.vue`](../../src/components/market/MarketExplorer.vue), [`MarketExplorerListingCard.vue`](../../src/components/market/MarketExplorerListingCard.vue)):**
  - Categorías ocultas de crafteo ya retiradas de `MarketFilters.vue`.
  - Pendiente: filtros `"Dentro de mi saldo"`, `"Solo bajo la media"`, `"Solo variocolor"`, `IV 31`, chips `IV%` (`60+`/`80+`/`90+`) y RPC dual-DB `fn_get_species_market_avg_7d` (requiere columna `sold_at` en `market_listings`).

### Fase 3 — Taller de Guardería, Eclosión en Lote y Planificador MMO

- **Ya implementado:**
  - Motor puro [`src/logic/breeding/breedingPlanner.ts`](../../src/logic/breeding/breedingPlanner.ts) (`MAX_SAVED_BREEDING_PLANS = 3`, `evaluateBreedingPlan`, `computeStatProbability`, `roadmap` paso a paso, persistencia en `safeStorage`).
  - Panel UI [`src/components/breeding/BreedingPlannerPanel.vue`](../../src/components/breeding/BreedingPlannerPanel.vue) montado en [`src/components/modals/DaycareModal.vue`](../../src/components/modals/DaycareModal.vue) vía el toggle `#daycare-planner-toggle-btn` (`🎯 Planear`), con checklist `Qué ya tenés` / `Qué te falta`, probabilidades calculadas por `computeStatProbability`, hoja de ruta de 5 pasos y botón `Armar pareja y equipar`.
- **Pendiente opcional:**
  - Migrar `DaycareModal.vue` del layout colapsable actual a 5 sub-pestañas fijas (`Guardería`, `Incubadora`, `Almacén`, `Fósiles`, `Planear`) y añadir eclosión en lote (`Abrir los listos`).

---

## 3. Recompensas Relacionadas

- **Días seguidos (7 días):** gobernado por [`../mecanicas_misiones_y_eventos.md`](../mecanicas_misiones_y_eventos.md) (`₽`, Pokéballs, `BC`, `naturepatch`/`abilitypill`).
- **Desafíos Semanales y Logros:** recompensados en `₽`, `BC`, `War Coins` y medallas en `<ProfileAchievementsGrid />` (`ProfileModal.vue`).
- **Hora de la Arena (`2× BC`) y Torneos:** alineados con [`../backlog_pendientes_pvp_ligas_torneos.md`](../backlog_pendientes_pvp_ligas_torneos.md).

---

## Verificación Estándar

- Tests `RED → GREEN` (`breedingPlanner.test.ts`, `globalModalHotkeys.test.ts`, `fn_get_species_market_avg_7d` dual-DB).
- `npm run auditor:sql-migrations`, `npm run test`, `npm run auditor:md` y `npm run auditor`.
