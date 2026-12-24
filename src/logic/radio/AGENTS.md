# Purpose

Pure radio broadcast engine for formatting and deduplicating live in-game radio announcements (such as global guardian spawns and server alerts).

## Ownership

Poké Vicio Core Gameplay & Live Events Team.

## Local Contracts

- Keep broadcast logic pure and side-effect free; state lives in `src/stores/radio.ts`.
- Deduplicate repeated spawn/event keys before emitting live ticker notifications.

## Key Files

- [`radioBroadcastEngine.ts`](./radioBroadcastEngine.ts): Formatting, cooldown, and deduplication logic for live radio broadcasts.

## Work Guidance

- Keep broadcast formatting deterministic and avoid side effects or timers inside this pure module.

## Verification

- Run `npm run test:unit -- tests/unit/radio/radioBroadcast.spec.ts`
