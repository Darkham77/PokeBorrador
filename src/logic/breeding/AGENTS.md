# Purpose

Manage the logic and assets of breeding.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- Follow standard repository modularity guidelines.
- **Newborn Move Inheritance Level 1 Legality Mandate**: When computing inherited moves for newborn Pokémon in `inheritMoves` (`breedingInheritance.ts`), shared parent moves MUST be strictly validated via `canLearnMove(babyId, moveId, 1)`. Moves learnable exclusively through high-level level-up (and not classified as TMs, Tutors, or Egg Moves) must NEVER be assigned to a newborn Level 1 Pokémon at birth.
- **Universal Baby Form Resolution Mandate**: Whenever breeding, generating eggs (`eggFactory.ts`), calculating offspring species (`getEggSpecies` in `breedingEngine.ts`), or creating debug eggs, the system MUST ALWAYS resolve and instantiate the canonical Level 1 Baby form for all evolutionary lines possessing a baby stage (such as _Budew_, _Munchlax_, _Happiny_, _Pichu_, _Azurill_, _Smoochum_, _Tyrogue_, _Togepi_, _Toxel_). Offspring and eggs must never inherit or instantiate adult evolutionary stages.
- **Destiny Knot Option A (Genetic Stabilizer) & Daycare Berries SSoT**: `breedingData.ts` owns canonical `POWER_ITEM_STAT_MAP`, `POWER_ITEM_IDS`, `DAYCARE_BERRY_IDS`, and `DAYCARE_BERRY_REDUCTION_RATIO`. `destinyknot` removes recessive jumps (0%) and negative drift (0%) on unlocked IV stats (`30% A / 30% B / 40% avg`, `85% 0 / 15% +1..+2`), is consumable on egg generation, and never stacks if equipped on both parents. Daycare berries (`berrybronze` -10%, `berrysilver` -30%, `berrygold` -50%) are applied exclusively through the Daycare UI slot (max 1 per egg cycle, capped at 50% of active interval) and obtained exclusively via Daycare daily missions (`missionEngine.ts`).
- **Single-Source Breeding Cost & Hatch Parity**: `calculateBreedingCost` lives in `breedingEngine.ts` and reads multipliers directly from `PLAYER_CLASSES` (`0.75` for `criador`, `1.0` for all other classes). Egg hatching uses `buildHatchedPokemon` in `eggFactory.ts` across both `HatchAnimationModal.vue` and `executeHatch` so ability slots, gender, IVs, and merged Lv. 1 + Egg Moves remain identical and legal.

## Key Files

- `breedingData.ts`: Module implementation.
- `breedingPlanner.ts`: Pure guided MMO breeding planner, Realistic Genetics probabilities, and roadmap generator.
- `hatchAuras.ts`: Module implementation.
- `missionEngine.ts`: Module implementation.
- [`breedingEngine.ts`](./breedingEngine.ts): Module implementation.
- [`breedingInheritance.ts`](./breedingInheritance.ts): Module implementation.
- [`eggFactory.ts`](./eggFactory.ts): Module implementation.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run standard validation scripts.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
