# Purpose

Node-level automated tests for Daycare breeding, egg generation, inheritance, and hatching logic.

## Ownership

Systems & QA Engineers.

## Local Contracts

- Test files in this directory must execute deterministically in Node.js environment without DOM dependencies.
- Ensure 100% test coverage for breeding compatibility, move inheritance, IV calculations, Destiny Knot Genetic Stabilizer invariants, daycare berry reductions, ability slot inheritance, and unreleased Pokemon egg hatching in debug mode.

## Key Files

- [`breedingCompatibilityMatrix.ts`](./breedingCompatibilityMatrix.ts): Parameterized 42-case breeding compatibility matrix across all 15 egg groups, slot orientations, single-gender/genderless lines, and baby forms.
- [`breeding_100_styles_matrix.test.ts`](./breeding_100_styles_matrix.test.ts): Exhaustive 110+ scenario breeding matrix covering all 15 egg groups, Destiny Knot Option A, berries, ability slots, class costs, deposit/vigor guards, and E2E Showdown legality.
- [`breeding_and_egg_hatch_suite.test.ts`](./breeding_and_egg_hatch_suite.test.ts): Warehouse persistence, canonical egg natures, and debug hatching regression suite.

## Work Guidance

- Use static inlined fixtures for testing reproduction cases.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
