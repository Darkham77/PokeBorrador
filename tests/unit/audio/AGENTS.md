# Purpose

Unit tests for the audio Pinia store, volume persistence, and BGM player.

## Ownership

Frontend & Audio Systems.

## Local Contracts

- Tests must work without a browser `AudioContext` implementation.

## Key Files

- Consolidated into [`../stores/audio_and_cosmetics_suite.spec.ts`](../stores/audio_and_cosmetics_suite.spec.ts): Verifies mute/volume persistence, BGM state, and SFX dispatch keys.

## Work Guidance

- Import test helpers from `vite-plus/test`.

## Verification

- `npm run test:unit`

## Child DOX Index

- _No subdirectories._
