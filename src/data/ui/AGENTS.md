# Purpose

Typed canonical catalog of GBA pixel-art UI icons mapped to verified assets in `public/assets/`.

## Ownership

Frontend & Design Systems.

## Local Contracts

- Every `UiIconId` in `UI_ICON_IDS` MUST resolve to an existing non-empty `.webp` file under `public/`.

## Key Files

- `uiIcons.ts`: Canonical `UI_ICON_IDS`, `UI_ICON_PATHS`, and `resolveUiIconSrc` helper.

## Work Guidance

- Add new icon files to `public/assets/` before registering their ID in `UI_ICON_IDS`.

## Verification

- `npm run test:node`

## Child DOX Index

- _No subdirectories._
