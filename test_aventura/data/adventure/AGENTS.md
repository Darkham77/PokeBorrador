# Purpose

Static data registries for playable adventure features in `test_aventura`, including trainer skins.

## Ownership

Game Prototyping / Adventure Suite.

## Local Contracts

- All finite domain catalogs in this directory MUST declare `as const` tuples, derived union types, and $O(1)$ lookup dictionaries (`Readonly<Record<DomainId, T>>`).
- Adding or deleting a trainer skin requires updating `@/data/world/playerSkins` (`src/data/world/playerSkins.ts`) and the matching sheet folders under `public/assets/world/kanto/trainers/<id>/` (and `test_aventura/assets/sprites/trainers/<id>/` for sandbox).

## Key Files

- [`playerSkins.ts`](./playerSkins.ts): One-way sandbox re-export wrapper of `@/data/world/playerSkins` (the Single Source of Truth catalog, type guards, and safe fallback resolver for playable adventure trainer skins).

## Work Guidance

- Keep every skin folder aligned with the 3-sheet contract (`walk.webp`, `bike.webp`, `surf.webp` in `public/assets/world/kanto/trainers/<id>/` and `.png` in sandbox).

## Verification

- `npm run test:node test_aventura/tests/adventure/playerSpriteAnimator.test.ts`
- `npm run auditor:dox-integrity`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
