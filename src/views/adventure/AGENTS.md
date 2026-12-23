# Purpose

Overworld adventure, map exploration, and pathfinding views.

## Ownership

Poké Vicio Development Team.

## Local Contracts

- Follow repository architecture, clean code standards, and strict domain typing.
- Ensure strict module decoupling and zero side-effects.

## Key Files

- `AdventureTestView.styles.base.scss`: Module implementation.
- `AdventureTestView.styles.manual.scss`: Module implementation.
- `AdventureTestView.styles.map.scss`: Module implementation.
- `AdventureTestView.styles.scss`: Module implementation.
- `AdventureTestView.vue`: Module implementation.
- `CroquisKantoEmbed.vue`: View host embedding `test_aventura/views/KantoAdventureView.vue` with the production MMO HUD.
- `KantoMmoViewModal.vue`: Modal host rendering `home`, `box`, `pokedex`, and `gyms` views over the Kanto 2D map.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
