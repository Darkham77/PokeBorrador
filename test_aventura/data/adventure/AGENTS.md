# Purpose

Static data registries for playable adventure features in `test_aventura`, including trainer skins.

## Ownership

Game Prototyping / Adventure Suite.

## Local Contracts

- All finite domain catalogs in this directory MUST declare `as const` tuples, derived union types, and $O(1)$ lookup dictionaries (`Readonly<Record<DomainId, T>>`).
- Adding or deleting a trainer skin requires only updating `playerSkins.ts` and the matching folder under `test_aventura/assets/sprites/trainers/<id>/`.

## Key Files

- [`playerSkins.ts`](./playerSkins.ts): Single Source of Truth catalog, type guards, and safe fallback resolver for playable adventure trainer skins.

## Work Guidance

- Keep every skin folder aligned with the 3-sheet contract (`walk.png`, `bike.png`, `surf.png`).

## Verification

- `npm run test:node test_aventura/tests/adventure/playerSpriteAnimator.test.ts`
- `npm run auditor:dox-integrity`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
