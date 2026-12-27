# Purpose

Manage the logic and assets of breeding.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

### Directory Structure

- `BreedingSummary.vue`: Daycare summary panel showing active pairs and breeding rate.
- `DaycareBerryAccelerator.vue`: Dedicated daycare berry accelerator button, picker, and active bonus badge (max 1 use per egg cycle).
- `DaycareSlot.vue`: Single daycare Pokémon slot for depositing/withdrawing breeding parents.
- `DaycareSlotFilled.vue`: Filled daycare slot card displaying deposited Pokémon sprite, IVs, nature tooltip, vigor bar, held item, and withdraw action.
- `EggWarehouse.vue`: Warehouse grid component displaying stored eggs, capacity badge, and scanner cooldown.
- `EggWarehouseCard.vue`: Atomic egg card rendering egg sprite, scanned IV badge, grade badge, 6-stat IV grid, price, and actions.
- `FossilCloning.vue`: Fossil resurrection laboratory view.
- `HatchAnimationModal.vue`: Egg hatching animation modal with step counters and reveal sequence.
- `HatchEggCrackStage.vue`: Egg stage and glowing ring visualization for hatching scene.
- `HatchRevealContent.vue`: Post-hatch announcement, stat card, and confirmation action button.
- `HatchStatsCard.vue`: Stats card for newly hatched Pokémon displaying IVs, nature, and ability.
- `IncubatingEggs.vue`: Active incubator slots view showing egg incubation progress and walk steps.
- `IncubatingEggCard.vue`: Atomic incubating egg card rendering egg sprite, shiny indicator, name, step progress bar, and hatch action button.

- Follow standard repository modularity guidelines.
- **Hatch Animation Baby Species Parity Mandate**: When preparing the visual preview in `HatchAnimationModal.vue` (`prepareResult`), the component MUST resolve the species ID through `getEggSpecies(rawSpeciesId)` ensuring 1:1 visual parity with the baby stage, sprite, and stats created in the final save. Displaying evolved parent forms during the hatching sequence is strictly forbidden.

## Key Files

- `EggWarehouse.styles.scss`: Module implementation.
- `EggWarehouseCard.styles.scss`: Module implementation.
- `FossilCloning.styles.scss`: Module implementation.
- [`BreedingPlannerPanel.vue`](./BreedingPlannerPanel.vue): Guided MMO breeding planner panel with checklist, probabilities, roadmap, and equip-pair action.
- [`BreedingSummary.vue`](./BreedingSummary.vue): Module implementation.
- [`DaycareBerryAccelerator.vue`](./DaycareBerryAccelerator.vue): Dedicated daycare berry accelerator control and picker.
- [`DaycareSlot.vue`](./DaycareSlot.vue): Module implementation.
- [`DaycareSlotFilled.vue`](./DaycareSlotFilled.vue): Module implementation.
- [`EggWarehouse.vue`](./EggWarehouse.vue): Module implementation.
- [`EggWarehouseCard.vue`](./EggWarehouseCard.vue): Module implementation.
- [`FossilCloning.vue`](./FossilCloning.vue): Module implementation.
- [`HatchAnimationModal.vue`](./HatchAnimationModal.vue): Module implementation.
- [`HatchEggCrackStage.vue`](./HatchEggCrackStage.vue): Module implementation.
- [`HatchRevealContent.vue`](./HatchRevealContent.vue): Module implementation.
- [`HatchStatsCard.vue`](./HatchStatsCard.vue): Module implementation.
- [`IncubatingEggCard.vue`](./IncubatingEggCard.vue): Module implementation.
- [`IncubatingEggs.vue`](./IncubatingEggs.vue): Module implementation.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run standard validation scripts.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
