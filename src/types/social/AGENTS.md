# Purpose

Type definitions for social and peer-to-peer trade contracts.

## Ownership

Social / Trade Architecture Team.

## Local Contracts

- Strict DTO contracts without loose `any`/`unknown` or private state leakage (e.g., `TradePartnerPokemonDto` exposes only tradable `team` and `box` arrays).

## Key Files

- `trade.ts`: DTOs for peer-to-peer friend trade views.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
