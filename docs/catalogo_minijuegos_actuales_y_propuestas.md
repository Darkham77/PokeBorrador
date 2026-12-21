# Catálogo de Minijuegos: Estado Actual y Propuestas

> **Estado:** Verificado contra `src/`, `items.json`, `ENABLED_POKEMON_IDS`, `evMath.ts` y `gameBus.ts`.  
> **Alcance diferido:** Los minijuegos arcade dedicados de entrenamiento de EVs quedan diferidos a una versión futura. Todas las especies de ejemplo usan **Kanto (Gen 1) + los 8 bebés Gen 2**.

---

## 1. Diagnóstico Actual en Poké Vicio

Poké Vicio cuenta con **2 minijuegos interactivos activos**:

| Minijuego Actual              | Archivos en `src/`                                                                                                                                                                                                            | Mecánica Implementada                                                                                                                                                                                   | Recompensas Activas                                                                                                                                                                                                                                         |
| :---------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pesca (Fishing)**           | [`FishingModal.vue`](../src/components/modals/FishingModal.vue), [`fishingGameHelper.ts`](../src/components/modals/fishingGameHelper.ts), [`fishingEncounterHelper.ts`](../src/logic/encounters/fishingEncounterHelper.ts)    | **Anillos concéntricos por dificultad (`FISHING_DIFFICULTIES`):** 4 niveles (`5 / 8 / 11 / 13` notas) con ventanas de acierto de `200 / 160 / 130 / 100ms`.                                             | Especies acuáticas de Kanto, Torneo Semanal de Pesca, tesoros vendibles (`pearl`, `bigpearl`) y `waterstone`.                                                                                                                                               |
| **Arqueología (Archaeology)** | [`ArchaeologyModal.vue`](../src/components/modals/ArchaeologyModal.vue), [`archaeologyGameHelper.ts`](../src/components/modals/archaeologyGameHelper.ts), [`archaeologyHelpers.ts`](../src/logic/utils/archaeologyHelpers.ts) | **Excavación en cuadrícula cuadrada con pistas de distancia:** tableros de `5×5`, `6×6`, `7×7` y `8×8` con energía limitada (`12 / 10 / 8 / 6` intentos) y pistas `HOT`/`COLD` por distancia Manhattan. | Fósiles clonables (`helixfossil`, `domefossil`, `oldamber`), piedras evolutivas habilitadas (`firestone`, `waterstone`, `thunderstone`, `leafstone`, `moonstone`) y tesoros vendibles (`nugget`, `stardust`, `starpiece`, `pearl`, `bigpearl`, `rarebone`). |

---

## 2. Propuestas Activas para Próximas Fases

### Fase 1 — Prioridad Alta

1. **El Giro de Voltorb (Voltorb Flip — Casino de Ciudad Azulona):**
   - Cuadrícula 5×5 de deducción lógica (sumas de fila/columna + cantidad de Voltorb ocultos), niveles 1 al 8, fichas de casino sin apuestas azarosas.
   - Al lanzarse el Casino, **Porygon** podrá canjearse con Fichas de Casino junto a `dratini`, `abra` y MTs de `GAME_TMS` (`tm24` Rayo, `tm35` Lanzallamas, `tm13` Rayo Hielo).
2. **Licuadora de Bayas / Taller de Cocina:**
   - Ruleta rítmica GSAP que combina bayas de `items.json` para aumentar **amistad** (`pichu` → `pikachu`, `cleffa` → `clefairy`, `igglybuff` → `jigglypuff`) o reducir pasos en la Incubadora (respetando el retiro definitivo en Vigor 0).

### Fase 2 — Expansiones Temáticas de Kanto

1. **Lanzamiento Táctico en Zona Safari (Cebo, Lodo y Safari Ball):**
   - Reemplaza el combate estándar en `safari_zone` por encuentros con retícula GSAP (`Cebo`, `Lodo`, `safariball`) para capturar `chansey`, `kangaskhan`, `tauros`, `scyther`, `pinsir`, `doduo` y `dodrio`.
   - Al activar este modo, registrar `safariball` en `BALL_BEHAVIORS` (`src/logic/battle/battleCatchMath.ts`) y en `src/logic/items/itemCapabilityGuard.ts` (exclusiva de sesión Safari, fuera de tiendas normales).
2. **El Despertar de Snorlax (Pokéflauta rítmica):**
   - Notas direccionales sincronizadas a pista BGM (`bgmPlayer.ts`) para despertar y capturar a `snorlax` con bayas (`cheriberry`, `chestoberry`).
3. **Circuito Magnético de Central de Energía:**
   - Puzle de conductos eléctricos con `magnemite`/`voltorb` premiando `thunderstone` y encuentros Eléctricos de Kanto.
4. **Salón de Aseo y Cepillado (Vínculo y Felicidad):**
   - Herramientas interactivas GSAP para subir `pokemon.friendship` sin alterar el retiro definitivo en Vigor 0.
5. **Pinball Retro Arcade / Safari Fotográfico / Puzles Ancestrales de Fósiles:**
   - Variantes Kanto usando fósiles habilitados (`omanyte`, `kabuto`, `aerodactyl`).

---

## 3. Minijuegos de Entrenamiento de EVs — `[DIFERIDO]`

> [!NOTE]
> Los minijuegos dedicados de entrenamiento de EVs (**Mach Dash / Rapid Sprint**, **Punching Bag / Meteor Smash**, **Iron Fortress / Aegis Guard**, **Berry Catch / Endurance Juggling** y el catálogo en [`systems/ev_training_minigames_proposals.md`](./systems/ev_training_minigames_proposals.md)) quedan diferidos para una versión futura.
>
> **Notas de cableado en [`src/logic/pokemon/evMath.ts`](../src/logic/pokemon/evMath.ts):**
>
> - Los Objetos Recios (`powerweight`, `powerbracer`, etc.) **suman `+8` plano** (no multiplican) y recorren las 6 estadísticas; un minijuego mono-stat debe evitar inyectar `+8` en otra estadística y llamar siempre a `recalcPokemonStats(pokemon)` + `gameStore.scheduleSave()`.
> - `evMath.ts` todavía conserva multiplicadores latentes `machobrace` (`* 2`) y `hasPokerus` (`* 2`).
> - Nombres canónicos de Plumas en `items.json`: `healthfeather` (`Pluma Ímpetu` = HP), `musclefeather` (`Pluma Músculo` = ATK), `resistfeather` (`Pluma Aguante` = DEF), `geniusfeather` (`Pluma Intelecto` = SPA), `cleverfeather` (`Pluma Mente` = SPD), `swiftfeather` (`Pluma Brío` = SPE).

---

## 4. Arquitectura de Integración

1. **`GameBus` tipado ([`src/logic/events/gameBus.ts`](../src/logic/events/gameBus.ts)):**
   - `GameBusEventMap` ya está definido con `MINIGAME_IDS = ['fishing', 'archaeology', 'voltorb_flip', 'safari']`:
     - `MINIGAME_COMPLETED`: `{ minigameId: MinigameId; success: boolean; score?: number }`
     - `MINIGAME_ACTION`: `{ minigameId: MinigameId; action: string }`
2. **Stores y Modales:**
   - Registrar cada modal en `src/logic/modals/registries/` (`MODAL_REGISTRY`), conectar recompensas a `useGameStore` y `useInventoryStore` (`useQuestsStore` ya existe en `src/stores/quests.ts`).
3. **Persistencia Dual-DB (`user_minigames_progress`):**
   - Migración forward-only `.sql` + `.sqlite.sql`, políticas RLS owner-only, alta en `TABLES_SCHEMA` (`src/logic/db/schema.ts`), `npm run database:generate-migrations` y tests con `describeWithDatabase`.
4. **GSAP + Escudo de Ítems:**
   - Cero CSS `@keyframes`/`transition`, cero `setTimeout`/`setInterval` en gameplay (`gsap.ticker` / `gsap.delayedCall` con constantes `_SEC`). Todo ítem nuevo debe registrarse en `items.json` y `src/logic/items/itemCapabilityGuard.ts`.

---

## Verificación Estándar

- Tests `RED → GREEN` (unit + `describeWithDatabase` dual-DB cuando haya tablas/RPCs).
- `npm run test`, `npm run auditor:md` y `npm run auditor`.
