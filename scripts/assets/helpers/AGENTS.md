# Purpose

Helper utilities for asset bounding box analysis, visual geometry computation, and automated asset catalog generation.

## Ownership

Asset Pipeline Engineers / Frontend Developers.

## Local Contracts

- Follow standard repository modularity guidelines governed by Fallow complexity metrics.
- Bounding box extraction algorithms must remain deterministic and cross-platform safe.
- **Shiny Asset Deduplication Protocol (`packFeetCoordinates`)**: When packing footprint databases (`pokemonFeetDatabase.json`), generator routines MUST compare shiny sprite coordinates against their base sprite counterpart. If coordinates are identical, the shiny entry MUST be omitted to minimize file size. If physical geometry differs, the unique shiny entry MUST be retained.
- **Manual Shadow & Feet Overrides Ingestion Protocol**: Catalog generators (`packFeetCoordinates`, `generateAnimatedSpriteDatabase`) MUST read manual overrides from `src/data/pokemon/spriteShadowOverrides.json`. When a sprite entry exists in the overrides file, its explicit normalized coordinates (`feetX`, `feetY`) and `isFlying` status MUST take precedence over the automatic buffer analysis algorithm.
- **Compact Extended Feet Tuple Contract**: In `pokemonFeetDatabase.json`, sprite coordinates default to `[feetY, feetX]`. When `isFlying: true` is set, a 3rd element `1` is appended: `[feetY, feetX, 1]`. When `isFlying` is false or unset, the 3rd element MUST be omitted to prevent payload inflation. The runtime getter `requireFeetPoints` returns `{ feetY, feetX, isFlying?: boolean }`.

## Key Files

- `assetBoundAnalyzer.ts`: Module implementation.
- `canonical_asset_compiler.ts`: Pure PNG IHDR dimension reader, Valibot `assetOverrides.json` parser, generator usage scanner, and deterministic SSoT catalog compiler for `test_aventura/`.
- `catalogGenerators.ts`: Module implementation.
- `kantoRuntimeBaker.ts`: Reusable Official Kanto runtime asset baker (`RegionPackage`, visual manifest, 16px/tile ground WebP compositing, and canon WebP sprite export helpers).
- `png_pixel_hasher.ts`: Pure-Node (`node:zlib` + `node:crypto`) PNG RGBA decoder and pixel/mirror SHA-256 hasher with zero native addons.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
