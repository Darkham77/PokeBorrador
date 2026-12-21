# Purpose

Unit tests for the audio Pinia store, volume persistence, and BGM player.

## Ownership

Frontend & Audio Systems.

## Local Contracts

- Tests must work without a browser `AudioContext` implementation.

## Key Files

- `audio_store_and_bgm.spec.ts`: Verifies mute/volume persistence, BGM state, and SFX dispatch keys.

## Work Guidance

- Import test helpers from `vite-plus/test`.

## Verification

- `npm run test:unit`

## Child DOX Index

- _No subdirectories._
