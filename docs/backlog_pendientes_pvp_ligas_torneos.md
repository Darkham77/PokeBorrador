# Backlog Técnico: PvP, Ligas, Torneos y Administración

> **Estado:** Verificado contra `src/`, `database/` y `AGENTS.md`.  
> **Cumplimiento obligatorio:** `@/architecture`, `@/project-standards`, `@/domain-type-first`, `validate_battle_ui_branching`, paridad dual-DB SQLite/PostgreSQL (`describeWithDatabase`) y `npm run auditor`.

---

## 1. Liga Pokémon PvE (Meseta Añil / Alto Mando y Campeón)

### Estado en Código

- **Implementado:**
  - Datos de los 5 retadores en [`src/data/world/pokemonLeague.ts`](../src/data/world/pokemonLeague.ts) (100% especies dentro de `ENABLED_POKEMON_IDS`, equipos `initial` y `rematch`).
  - Motor puro de recompensas y clave semanal en [`src/logic/league/leagueEngine.ts`](../src/logic/league/leagueEngine.ts).
  - Store [`src/stores/league.ts`](../src/stores/league.ts) (con persistencia completa de `p_serialized_team` mediante `serializePokemonTeam` y desbloqueo de cosméticos `av-league-champion` / `av-sq-league-champion` en [`src/data/player/cosmeticsData.ts`](../src/data/player/cosmeticsData.ts)) y modales `IndigoPlateauModal.vue` (rediseñado al estándar Gauntlet con banner de Meseta Añil, retratos del Alto Mando y cards de modos/mutadores), `LeagueCorridorModal.vue` (conectado a `battleStore.startBattle` con `isLeague: true` y `locationId: 'indigo_plateau'`) y `HallOfFameModal.vue` (accesibles desde el botón `#open-league-hub-btn` en `HomeGymsProgress.vue`).
  - Ubicación `indigo_plateau` registrada en [`src/data/world/map-assets.ts`](../src/data/world/map-assets.ts) (`MAP_ROUTE_MAPPING.indigo_plateau`) y [`src/data/world/maps.ts`](../src/data/world/maps.ts).
  - Tabla `hall_of_fame` con migraciones dual-DB en `database/migrations/20261221160000_pokemon_league_hall_of_fame.{sql,sqlite.sql}` y `src/logic/db/schema.ts`.
  - `'league'` incluido en `BATTLE_MODES` en [`src/types/battle/battleConfig.ts`](../src/types/battle/battleConfig.ts).
- **Estado:** §1 completado.

### Equipos Actuales Implementados (`pokemonLeague.ts`)

1. **Lorelei:** `dewgong` (54), `cloyster` (53), `slowbro` (54), `jynx` (56), `lapras` (56).
2. **Bruno:** `onix` (53), `hitmonchan` (55), `hitmonlee` (55), `onix` (56), `machamp` (58).
3. **Agatha:** `gengar` (56), `golbat` (56), `haunter` (55), `arbok` (58), `gengar` (60).
4. **Lance:** `gyarados` (58), `dragonair` (56), `dragonair` (56), `aerodactyl` (60), `dragonite` (62).
5. **Campeón Azul:** 6 Pokémon (`pidgeot` 61, `alakazam` 59, `rhydon` 61, `exeggutor` 63, `gyarados` 63, `charizard` 65), más equipos `rematchTeam` de nivel 76–85.

### Empalme con Level Cap (`src/logic/pokemon/levelCapEngine.ts`)

- `getRegionalLevelCap('kanto', badges, hasChampionTitle)` retorna `70` con 7 medallas, `75` con 8 medallas sin título de Campeón y `100` con `hasChampionTitle === true`.
- Al coronarse, `src/stores/league.ts` invoca `releaseBankedExpForNewCap([...team, ...box], 100)`.

---

## 2. Motor de Torneos por Eliminación (Brackets)

### Contratos de Dominio (`/domain-type-first`)

```ts
export const TOURNAMENT_MATCH_STATUSES = ['pending', 'in_progress', 'completed', 'bye'] as const;
export type TournamentMatchStatus = (typeof TOURNAMENT_MATCH_STATUSES)[number];

export interface TournamentMatch {
  readonly id: string;
  readonly roundIndex: number;
  readonly matchIndex: number;
  readonly player1Id?: string;
  readonly player2Id?: string;
  readonly winnerId?: string;
  readonly battleCode?: BattleCode;
  readonly status: TournamentMatchStatus;
}
```

- `battleCode` permanece opcional hasta habilitar la publicación de Replays Tácticos.
- **Persistencia dual-DB:** tablas `tournaments` y `tournament_matches` con migración `.sql` + `.sqlite.sql`, `TABLES_SCHEMA` y RPCs atómicas con paridad en `sqliteRpcEmulation.ts`.

---

## 3. Torneos Blitz / Flash Programados

- Programación mediante `Temporal` (`APP_TIMEZONE` / `timeUtils.ts`), entrada en **Battle Coins (`BC`)** o nivel mínimo de entrenador.
- Distribución automática idempotente validada por reloj del servidor (`SECURITY DEFINER` + `pg_advisory_xact_lock`).

---

## 4. Paneles Laterales de Entrenador en Ranked (`BattleArena.vue`)

### Contratos Verificados

- Montar los paneles laterales widescreen en [`src/components/battle/BattleArena.vue`](../src/components/battle/BattleArena.vue), nunca en `BattleArenaView.vue`.
- `BattleUiConfig.showRankedSidebars: boolean` **ya existe** en [`src/types/battle/battleConfig.ts`](../src/types/battle/battleConfig.ts) (habilitado para `pvp_ranked` y `pvp_spectator`).
- Resolver avatares con `getAssetUrl(ASSET_TYPES.TRAINER, spriteId)`, ocultar bajo `< 1024px`, y animar entrada con GSAP (sin CSS `transition` ni `@keyframes`).

---

## 5. Botón de Rendición Manual (`[🏳️ RENDIRSE]`)

- Usar el campo existente `BattleUiConfig.allowForfeit: boolean` en [`src/types/battle/battleConfig.ts`](../src/types/battle/battleConfig.ts) (junto a `#pvp-forfeit-btn` en `BattleActionButtons.vue`, `ConfirmModal.vue` y broadcast `pvp_forfeit`).

---

## 6. Ligas Comunitarias y de Facciones

- Ranking agrupado por `FactionId` canónico de DB (`'union' | 'poder'`).
- Aporte de victorias PvP faccionales conectado a `useWarStore` (`src/stores/war.ts`) respetando la Fase de Disputa (Lun–Vie).

---

## 7. Concurso de Caza de Bichos (Parque Nacional PvE)

- **Especies habilitadas:** `pinsir`, `scyther`, `butterfree`, `beedrill`, `caterpie`, `metapod`, `weedle`, `kakuna`, `venonat`, `venomoth`, `paras`, `parasect`.
- **Integración con el Escudo de Ítems:** al implementar este modo, exportar/extender `BALL_BEHAVIORS` en `src/logic/battle/battleCatchMath.ts` con `parkball` y registrarla en `src/logic/items/itemCapabilityGuard.ts` exclusivamente como ítem de sesión (manteniendo `showInNormalShop: false`, `showInBCShop: false`).
- **Temporizador:** usar `Temporal` / GSAP ticker (sin `setInterval`/`setTimeout` en `src/`).

---

## 8. Panel Administrativo In-Game

- Reutilizar la lectura de `role` en `authStore.login()`.
- **Requisitos DB:** agregar políticas RLS de escritura para `role = 'admin'` sobre `events_config` y configuración de temporadas Ranked, con paridad en SQLite (`describeWithDatabase`).

---

## Verificación Estándar

- Tests `RED → GREEN` (unit + `describeWithDatabase` dual-DB cuando haya tablas/RPCs).
- `npm run auditor:battle-ui-branching` (§4), `npm run auditor:sql-migrations` (§1, §2, §8), `npm run test` y `npm run auditor`.
