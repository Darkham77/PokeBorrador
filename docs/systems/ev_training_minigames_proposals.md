# Propuestas de Minijuegos de Entrenamiento de EVs `[DIFERIDO — VERSIÓN FUTURA]`

> **Estado:** Diferido para una versión futura (fuera del ciclo actual).  
> **Objetivo:** Preservar los 6 conceptos de minijuegos de EVs con sus requisitos técnicos alineados a la arquitectura real de Poké Vicio.

---

## 1. Catálogo de 6 Minijuegos por Estadística

Alineado con [`../catalogo_minijuegos_actuales_y_propuestas.md`](../catalogo_minijuegos_actuales_y_propuestas.md):

1. **Velocidad (`spe`) — Mach Dash / Rapid Sprint:** `+12` a `+32` EVs de `spe` + `swiftfeather` (`Pluma Brío`) / `carbos`.
2. **Ataque (`atk`) — Punching Bag / Meteor Smash:** `+12` a `+32` EVs de `atk` + `musclefeather` (`Pluma Músculo`) / `protein`.
3. **Defensa (`def`) — Iron Fortress / Aegis Guard:** `+12` a `+32` EVs de `def` + `resistfeather` (`Pluma Aguante`) / `iron`.
4. **Ataque Especial (`spa`) — Psychic Burst / Star Alignment:** `+12` a `+32` EVs de `spa` + `geniusfeather` (`Pluma Intelecto`) / `calcium`.
5. **Defensa Especial (`spd`) — Zen Meditation / Aura Balance:** `+12` a `+32` EVs de `spd` + `cleverfeather` (`Pluma Mente`) / `zinc`.
6. **PS (`hp`) — Berry Catch / Endurance Juggling:** `+12` a `+32` EVs de `hp` + `healthfeather` (`Pluma Ímpetu`) / `hpup` (usar `oranberry`/`sitrusberry` como visuales; `pomegberry` resta `-10` EVs de HP).

---

## 2. Notas Técnicas de Integración (Al Retomar en Versión Futura)

1. **`applyEvGains` ([`src/logic/pokemon/evMath.ts`](../../src/logic/pokemon/evMath.ts)):**
   - Los Objetos Recios (`powerweight`, `powerbracer`, etc.) **suman `+8` plano (`POWER_ITEM_EV_BONUS = 8`)**, no multiplican.
   - `applyEvGains` itera sobre los 6 stats: en minijuegos mono-stat aplicar el bono de Objeto Recio solo si coincide con el stat entrenado (o crear `applySingleStatEvGain`).
   - Tras recibir `EvGainResult`: escribir `pokemon.evs = result.updatedEvs`, llamar a `recalcPokemonStats(pokemon)` (`src/logic/pokemon/pokemonFactory.ts`) y persistir vía `gameStore.scheduleSave()`.
2. **Estado real de ítems y multiplicadores latentes:**
   - `machobrace` no existe en `src/data/inventory/items.json`, pero `src/logic/pokemon/evMath.ts` todavía conserva la constante `MACHO_BRACE_EV_MULTIPLIER = 2` y el multiplicador `hasPokerus` (`POKERUS_EV_MULTIPLIER = 2`). Decidir al retomar si se habilitan o se retiran esas ramas.
   - No existen `Training Tickets` ni `cafeteria meals`: usar límite diario en `user_minigames_progress` (sin consumir `pokemon.vigor`).
3. **Registros, Bus y DOX:**
   - Registrar `EVTrainingHubModal.vue` y `MinigameResultModal.vue` en `src/logic/modals/registries/` (`MODAL_REGISTRY`).
   - `MINIGAME_COMPLETED` ya existe en `GameBusEventMap` (`src/logic/events/gameBus.ts`); `EV_GAINED` es un evento futuro propuesto que habría que agregar al mapa tipado.
   - Indexar los futuros `minigame.ts` (store) y componentes de minijuegos en sus `AGENTS.md` y verificar con `npm run auditor:md`, `npm run test` y `npm run auditor`.

---

## Verificación Estándar

- `npm run test`, `npm run auditor:md` y `npm run auditor`.
