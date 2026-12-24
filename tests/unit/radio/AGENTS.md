# Purpose

Unit test suites verifying radio broadcast formatting, cooldown, and deduplication contracts.

## Ownership

Poké Vicio Core Gameplay & QA Team.

## Local Contracts

- Keep radio engine unit tests deterministic and isolated from live timers or network calls.

## Key Files

- [`radioBroadcast.spec.ts`](./radioBroadcast.spec.ts): Unit tests for `src/logic/radio/radioBroadcastEngine.ts`.

## Work Guidance

- Assert broadcast formatting, deduplication keys, and cooldown behavior deterministically.

## Verification

- Run `npm run test:unit -- tests/unit/radio/radioBroadcast.spec.ts`
