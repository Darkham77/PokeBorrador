# Purpose

Unit tests for modal components, composables, and user interface state management.

## Ownership

Poké Vicio Development Team.

## Local Contracts

- Follow repository architecture, clean code standards, and strict domain typing.
- Ensure strict module decoupling and zero side-effects.
- [`modalKeyboardCoverage.test.ts`](./modalKeyboardCoverage.test.ts): Contract test verifying every `MODAL_REGISTRY` key is registered in `MODAL_KEYBOARD_COVERAGE` and wired with `useKeyboardRouter` or `useGridKeyboardNav`.

## Work Guidance

- Ensure pure helper functions and fallbacks in modal composables are thoroughly tested.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
