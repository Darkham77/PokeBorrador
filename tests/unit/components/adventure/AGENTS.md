# Purpose

Unit tests for adventure overworld UI components.

## Ownership

Frontend Developers / QA Engineers.

## Local Contracts

- Test component mounting, keyboard navigation, props, and emitted events under `jsdom`.
- Clean up any DOM listeners or Pinia state between test cases.

## Key Files

- [`AdventureLocationHud.keyboard.test.ts`](./AdventureLocationHud.keyboard.test.ts): Tests `W/A/S/D/F/G` bottom bar shortcuts and `W` stop-hunt behavior.
- [`AdventureOrbitNav.keyboard.test.ts`](./AdventureOrbitNav.keyboard.test.ts): Tests cardinal arrow selection, cycling, and `Space` confirmation.

## Work Guidance

- Adhere to domain-type-first contracts and import test utilities from `vite-plus/test`.

## Verification

- Run `npm run test:unit -- tests/unit/components/adventure/` to verify adventure component tests.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
