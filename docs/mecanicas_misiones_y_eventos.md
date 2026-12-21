# Ecosistema de Misiones, Eventos y Retención

> **Estado:** Verificado contra `src/`, `items.json`, `ENABLED_POKEMON_IDS`, `gameBus.ts` y `cosmetics.ts`.  
> **Reglas activas:**
>
> - **0 ₽ en combates salvajes + ₽5.000 iniciales:** el Calendario de Sellos Diario (Fase 1) actúa como colchón económico diario.
> - **Chapas MMO implementadas ([`src/logic/pokemon/hyperTrainingMath.ts`](../src/logic/pokemon/hyperTrainingMath.ts)):** `bottlecap` suma `+1` y `goldbottlecap` suma `+3` a un solo IV en `pokemon.hyperTrainedIvs` (tope efectivo `31`, no heredable en crianza).
> - **Whitelist estricta:** especies de **Kanto (Gen 1) + los 8 bebés Gen 2**.
> - **Escudo de Ítems:** solo `ItemId` activos en `items.json` y `src/logic/items/itemCapabilityGuard.ts`.

---

## 1. Estado de Implementación y Contratos Activos

| Subsistema                                  | Archivos en `src/`                                                                                                                                                                                                                                                                                                      | Estado Actual                                                                                                                                                                                                                |
| :------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Login Diario, Racha 7d y Tareas Diarias** | [`dailyQuestsEngine.ts`](../src/logic/quests/dailyQuestsEngine.ts), [`dailyLoginData.ts`](../src/data/quests/dailyLoginData.ts), [`quests.ts`](../src/stores/quests.ts), [`DailyLoginModal.vue`](../src/components/modals/DailyLoginModal.vue), [`DailyQuestsPanel.vue`](../src/components/events/DailyQuestsPanel.vue) | Implementado con ciclo de sellos de 7 días (sin reset por inactividad), Racha de Acción de 7 días, 3 tareas diarias atómicas (1 por categoría), re-sorteo (`1` gratis + pagos hasta `MAX_DAILY_REROLLS = 3`) y Cofre Diario. |
| **Misión de Guardería Diaria**              | [`missionEngine.ts`](../src/logic/breeding/missionEngine.ts), [`daycareMissions.ts`](../src/stores/daycareMissions.ts)                                                                                                                                                                                                  | Entrega diaria de Pokémon (GMT-3, devuelve `heldItem`).                                                                                                                                                                      |
| **Expediciones de Clase**                   | [`playerClasses.ts`](../src/data/player/playerClasses.ts), [`classDeploymentEngine.ts`](../src/logic/player/classDeploymentEngine.ts)                                                                                                                                                                                   | Despliegues idle de 6h/12h/24h alineados a `classLevel`.                                                                                                                                                                     |
| **Eventos Programados**                     | [`eventEngine.ts`](../src/logic/events/eventEngine.ts)                                                                                                                                                                                                                                                                  | Eventos semanales y rotativos con bonos reales y cierre idempotente.                                                                                                                                                         |
| **UI de Misiones**                          | [`EventMissions.vue`](../src/components/events/EventMissions.vue), [`EventMissionsModal.vue`](../src/components/modals/EventMissionsModal.vue), [`MissionCard.vue`](../src/components/events/MissionCard.vue)                                                                                                           | Pestañas `Diarias` y `Guardería y Clase` activas inline en `INICIO` y dentro del modal.                                                                                                                                      |

---

## 2. Fases Futuras (Mundo Vivo, Pase Estacional y Narrativa)

### Fase 2 — Mundo Vivo, Eventos RTC y Encargos NPC

1. **Eventos RTC Diarios (00:00 GMT-3):**
   - **Salón de Masajes Diario:** `+30` amistad a 1 Pokémon del equipo + 20% chance de hallar una baya rara (`sitrusberry`, `lumberry`).
   - **Lotería de ID Pokémon:** compara los últimos 5 dígitos de `ot_id` (`freshwater`/`sodapop`, `ppup`, `expshare`, `rarecandy`, `masterball`).
   - **Brote Masivo Diario (Daily Swarms):** especie poco común de Kanto (`chansey`, `scyther`, `pinsir`, `dratini`, `lapras`, `snorlax`, `electabuzz`, `magmar`, `porygon`) con 40% spawn y 2× Shiny durante 24h.
   - **Mercader Ambulante:** 3 ítems unitarios diarios con 40% descuento filtrados por `isItemFunctionallyActive`.
2. **Tablón de Rescates y Forajidos (PMD) + Encargos de Aldeanos (PLA):**
   - Encargos de combate/captura/entrega con rangos `D → C → B → A → S` (rango máximo temático de Kanto: `Rango Dragón / Campeón`).
   - Encargos físicos usando `pokemon.weight` y `pokemon.height` (`pokemonFactory.ts`).
   - Las Patrullas Ranger de mapa 2D dependen de integrar `test_aventura/`.

### Fase 3 — Progresión Semanal, Pase Estacional y Logros

1. **Hitos Semanales (Lunes 00:00 GMT-3):** eclosionar 3 huevos, 10 combates PvP, 20 capturas, 5 excavaciones en Arqueología, acumular `₽20.000` en combates de Entrenadores/Gimnasios/Defensores, subir 50 niveles. Premio: `naturepatch`, `abilitypill`, `1× Brazal` y `1× bottlecap`.
2. **Pase de Entrenador Estacional (50 Niveles — sin P2W):**
   - Carril Gratuito (monedas, consumibles, piedras Gen 1, Brazales y `everstone`) + Carril de Élite desbloqueable únicamente con **Battle Coins (`BC`)** o **War Coins**.
   - **Integración cosmética pendiente:** extender `src/stores/player/cosmetics.ts` y `cosmeticsData.ts` con `unlockedCosmetics` / `requiredUnlockId` para recompensas de Pase/Logros (hoy solo evalúa `requiredRole` y `requiredClass`).
3. **Sistema de Insignias y Tareas Pokédex:**
   - Reutilizar `<ProfileAchievementsGrid />` en [`src/components/modals/ProfileModal.vue`](../src/components/modals/ProfileModal.vue).
   - Los logros de pasos requieren el contador `steps` del Modo Aventura 2D (`test_aventura/`); las Tareas Pokédex requieren extender `pokedex_entries` (`schema.ts`) con contadores por especie.

### Fase 4 — Investigaciones Especiales Narrativas, Metas Globales y Torre de Batalla

1. **Cadena de Mew («El Genoma Perdido»):** usa únicamente sistemas reales (capturas, eclosión, Arqueología, evoluciones, amistad, gimnasios).
2. **Trío de Aves Legendarias (`articuno`, `zapdos`, `moltres`), Metas Globales Cooperativas y Torre/Fábrica de Batalla (Draft Showdown):**
   - Metas Globales: tabla global + RPC atómica en Postgres con emulación local en SQLite (`describeWithDatabase`).
   - BBQs de Crafteo: diferidas hasta la etapa de Crafteo.

---

## 3. Contratos Técnicos (`GameBus` y Dual-DB)

- **`GameBusEventMap` ([`src/logic/events/gameBus.ts`](../src/logic/events/gameBus.ts)):**
  - `BATTLE_ENDED` → `{ result: 'win' | 'loss'; opponentType: 'wild' | 'trainer' | 'gym' | 'pvp' | 'war_defender' | 'league'; enemySpecies: PokemonSpeciesId; isSuperEffective: boolean; moneyAwarded: number }`
  - `POKEMON_CAUGHT` → `{ speciesId: PokemonSpeciesId; level: number; types: readonly PokemonType[]; isShiny: boolean }`
  - `EGG_HATCHED` → `{ speciesId: PokemonSpeciesId; isShiny: boolean }`
  - `ITEM_BOUGHT` → `{ itemId: ItemId; qty: number; totalCost: number; currency: 'money' | 'bc' }`
  - `MINIGAME_COMPLETED` / `MINIGAME_ACTION` (unificados con [`catalogo_minijuegos_actuales_y_propuestas.md`](./catalogo_minijuegos_actuales_y_propuestas.md)).
- **Persistencia Dual-DB:** `user_daily_stamps` y `user_daily_quests` ya creadas en `database/migrations/20261221150000_daily_stamps_and_quests.{sql,sqlite.sql}` y registradas en `src/logic/db/schema.ts`.
- **Escudo de Ítems:** todo premio nuevo debe pasar `tests/node/items/functional_item_exposure_shield.test.ts`.

---

## Verificación Estándar

- `npm run auditor:sql-migrations`, `npm run test`, `npm run auditor:md` y `npm run auditor`.
