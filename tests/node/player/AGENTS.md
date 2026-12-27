# Purpose

Node.js logical tests for trainer classes math and custom phrases mapping.

## Ownership

Poké Vicio Development Team.

## Local Contracts

- Follow repository architecture, clean code standards, and strict domain typing.
- Ensure strict module decoupling and zero side-effects.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Key Files

- [`player_classes_runtime_shield.test.ts`](./player_classes_runtime_shield.test.ts): Persistent runtime shield verifying modifiers, formulas, penalties, and idle-mission previews across all 4 player classes.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
