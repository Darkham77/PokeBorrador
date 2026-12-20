/**
 * scripts/assets/extract_official_kanto_tiles.ts
 *
 * Offline tile extractor for the official FireRed Kanto overworld map
 * (`test_aventura/assets/raw/kanto_full_official.png`, 6560x6400 px = 410x400 tiles).
 *
 * Hashes every 16x16 RGB tile using FNV-1a 64-bit, sorts unique tiles by descending
 * frequency, and outputs:
 *   1. `scratch/kanto_official_tiles_sheet.png` — 2x zoomed numbered visual contact sheet
 *   2. `scratch/kanto_official_tiles_index.json` — frequency, percentage, and sample coordinates
 */

import fs from 'node:fs';
import path from 'node:path';

import { isMainModule } from '@francogp/auditor';
import { defineCommand, runMain } from 'citty';
import sharp from 'sharp';

const MAP_WIDTH_TILES = 410;
const MAP_HEIGHT_TILES = 400;
const TILE_SIZE_PX = 16;
const EXPECTED_WIDTH_PX = MAP_WIDTH_TILES * TILE_SIZE_PX;
const EXPECTED_HEIGHT_PX = MAP_HEIGHT_TILES * TILE_SIZE_PX;
const RGB_CHANNELS = 3;

const FNV_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const HASH_WORD_MASK = 0xffffffffffffffffn;

const SHEET_COLS = 16;
const SHEET_MAX_TILES = 320;
const EXTRA_SHEET_PAGES = 2;
const TILE_ZOOM = 2;
const ZOOMED_TILE_PX = TILE_SIZE_PX * TILE_ZOOM;
const LABEL_HEIGHT_PX = 12;
const CELL_PAD_PX = 4;
const CELL_WIDTH_PX = ZOOMED_TILE_PX + CELL_PAD_PX * 2;
const CELL_HEIGHT_PX = ZOOMED_TILE_PX + LABEL_HEIGHT_PX + CELL_PAD_PX * 2;
const MAX_SAMPLE_COORDS = 6;
const DIGIT_ADVANCE_PX = 4;
const LABEL_TEXT_OFFSET_Y_PX = 4;
const SUMMARY_MAX_ROWS = 1000;
const PERCENT_MULTIPLIER = 100;
const HASH_HEX_LENGTH = 16;

const LABEL_TEXT_RGB: readonly [number, number, number] = [255, 240, 120];
const SHEET_BG_RGB: readonly [number, number, number] = [30, 36, 48];

const SHEET_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
type SheetDigit = (typeof SHEET_DIGITS)[number];

const DIGIT_BITMAPS: Readonly<Record<SheetDigit, readonly string[]>> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '001', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111']
};

interface TileCoord {
  readonly x: number;
  readonly y: number;
}

interface TileAccumulator {
  readonly hash: string;
  count: number;
  readonly sampleCoords: TileCoord[];
  readonly firstTileX: number;
  readonly firstTileY: number;
}

interface ExtractedTileRecord {
  readonly index: number;
  readonly hash: string;
  readonly count: number;
  readonly pct: number;
  readonly sampleCoords: readonly TileCoord[];
}

function hashTileRgb(
  rawPixels: Uint8Array,
  imageWidthPx: number,
  tileX: number,
  tileY: number
): string {
  let hash = FNV_OFFSET_BASIS;
  const startX = tileX * TILE_SIZE_PX;
  const startY = tileY * TILE_SIZE_PX;
  const rowBytes = TILE_SIZE_PX * RGB_CHANNELS;

  for (let py = 0; py < TILE_SIZE_PX; py++) {
    const rowOffset = ((startY + py) * imageWidthPx + startX) * RGB_CHANNELS;
    for (let b = 0; b < rowBytes; b++) {
      hash ^= BigInt(rawPixels[rowOffset + b] ?? 0);
      hash = (hash * FNV_PRIME) & HASH_WORD_MASK;
    }
  }

  return hash.toString(16).padStart(HASH_HEX_LENGTH, '0');
}

function isSheetDigit(ch: string): ch is SheetDigit {
  return ch >= '0' && ch <= '9' && ch.length === 1;
}

function drawDigits(
  sheet: Uint8Array,
  sheetWidth: number,
  originX: number,
  originY: number,
  text: string
): void {
  const [textR, textG, textB] = LABEL_TEXT_RGB;
  let cursorX = originX;
  for (const ch of text) {
    if (!isSheetDigit(ch)) {
      cursorX += DIGIT_ADVANCE_PX;
      continue;
    }
    const glyph = DIGIT_BITMAPS[ch];
    for (let gy = 0; gy < glyph.length; gy++) {
      const row = glyph[gy];
      if (!row) continue;
      for (let gx = 0; gx < row.length; gx++) {
        if (row[gx] !== '1') continue;
        const px = cursorX + gx;
        const py = originY + gy;
        const idx = (py * sheetWidth + px) * RGB_CHANNELS;
        sheet[idx] = textR;
        sheet[idx + 1] = textG;
        sheet[idx + 2] = textB;
      }
    }
    cursorX += DIGIT_ADVANCE_PX;
  }
}

async function writeContactSheet(
  sorted: readonly TileAccumulator[],
  rawPixels: Uint8Array,
  imageWidthPx: number,
  startIndex: number,
  maxTiles: number,
  outPath: string
): Promise<{ width: number; height: number; count: number }> {
  const slice = sorted.slice(startIndex, startIndex + maxTiles);
  const sheetCount = slice.length;
  const sheetRows = Math.ceil(sheetCount / SHEET_COLS);
  const sheetWidth = SHEET_COLS * CELL_WIDTH_PX;
  const sheetHeight = Math.max(1, sheetRows) * CELL_HEIGHT_PX;
  const sheetBuffer = new Uint8Array(sheetWidth * sheetHeight * RGB_CHANNELS);
  const [bgR, bgG, bgB] = SHEET_BG_RGB;

  for (let i = 0; i < sheetBuffer.length; i += RGB_CHANNELS) {
    sheetBuffer[i] = bgR;
    sheetBuffer[i + 1] = bgG;
    sheetBuffer[i + 2] = bgB;
  }

  for (let i = 0; i < sheetCount; i++) {
    const entry = slice[i];
    if (!entry) continue;
    const globalIndex = startIndex + i;
    const col = i % SHEET_COLS;
    const row = Math.floor(i / SHEET_COLS);
    const cellX = col * CELL_WIDTH_PX;
    const cellY = row * CELL_HEIGHT_PX;

    drawDigits(
      sheetBuffer,
      sheetWidth,
      cellX + CELL_PAD_PX,
      cellY + LABEL_TEXT_OFFSET_Y_PX,
      String(globalIndex)
    );

    const srcStartX = entry.firstTileX * TILE_SIZE_PX;
    const srcStartY = entry.firstTileY * TILE_SIZE_PX;
    const dstStartX = cellX + CELL_PAD_PX;
    const dstStartY = cellY + LABEL_HEIGHT_PX + CELL_PAD_PX;

    for (let py = 0; py < TILE_SIZE_PX; py++) {
      for (let px = 0; px < TILE_SIZE_PX; px++) {
        const srcIdx = ((srcStartY + py) * imageWidthPx + (srcStartX + px)) * RGB_CHANNELS;
        const r = rawPixels[srcIdx] ?? 0;
        const g = rawPixels[srcIdx + 1] ?? 0;
        const b = rawPixels[srcIdx + 2] ?? 0;

        for (let zy = 0; zy < TILE_ZOOM; zy++) {
          for (let zx = 0; zx < TILE_ZOOM; zx++) {
            const dstX = dstStartX + px * TILE_ZOOM + zx;
            const dstY = dstStartY + py * TILE_ZOOM + zy;
            const dstIdx = (dstY * sheetWidth + dstX) * RGB_CHANNELS;
            sheetBuffer[dstIdx] = r;
            sheetBuffer[dstIdx + 1] = g;
            sheetBuffer[dstIdx + 2] = b;
          }
        }
      }
    }
  }

  await sharp(sheetBuffer, {
    raw: { width: sheetWidth, height: sheetHeight, channels: RGB_CHANNELS }
  })
    .png()
    .toFile(outPath);

  return { width: sheetWidth, height: sheetHeight, count: sheetCount };
}

async function runTileExtractor(): Promise<void> {
  const repoRoot = process.cwd();
  const sourcePath = path.join(
    repoRoot,
    'test_aventura',
    'assets',
    'raw',
    'kanto_full_official.png'
  );
  const scratchDir = path.join(repoRoot, 'scratch');
  const sheetOutPath = path.join(scratchDir, 'kanto_official_tiles_sheet.png');
  const indexOutPath = path.join(scratchDir, 'kanto_official_tiles_index.json');

  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Official Kanto map not found at ${sourcePath}`);
  }
  fs.mkdirSync(scratchDir, { recursive: true });

  const { data: rawPixels, info } = await sharp(sourcePath)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (info.width !== EXPECTED_WIDTH_PX || info.height !== EXPECTED_HEIGHT_PX) {
    throw new Error(
      `Expected ${EXPECTED_WIDTH_PX}x${EXPECTED_HEIGHT_PX} image, got ${info.width}x${info.height}`
    );
  }

  const tileMap = new Map<string, TileAccumulator>();
  const totalTiles = MAP_WIDTH_TILES * MAP_HEIGHT_TILES;

  for (let ty = 0; ty < MAP_HEIGHT_TILES; ty++) {
    for (let tx = 0; tx < MAP_WIDTH_TILES; tx++) {
      const hash = hashTileRgb(rawPixels, info.width, tx, ty);
      const existing = tileMap.get(hash);
      if (existing) {
        existing.count += 1;
        if (existing.sampleCoords.length < MAX_SAMPLE_COORDS) {
          existing.sampleCoords.push({ x: tx, y: ty });
        }
      } else {
        tileMap.set(hash, {
          hash,
          count: 1,
          sampleCoords: [{ x: tx, y: ty }],
          firstTileX: tx,
          firstTileY: ty
        });
      }
    }
  }

  const sorted = [...tileMap.values()].sort((a, b) => b.count - a.count);
  const primarySheet = await writeContactSheet(
    sorted,
    rawPixels,
    info.width,
    0,
    SHEET_MAX_TILES,
    sheetOutPath
  );

  for (let page = 1; page <= EXTRA_SHEET_PAGES; page++) {
    const startIdx = page * SHEET_MAX_TILES;
    if (startIdx >= sorted.length) break;
    const extraPath = path.join(scratchDir, `kanto_official_tiles_sheet_${page + 1}.png`);
    await writeContactSheet(sorted, rawPixels, info.width, startIdx, SHEET_MAX_TILES, extraPath);
  }

  const records: ExtractedTileRecord[] = sorted.map((entry, index) => ({
    index,
    hash: entry.hash,
    count: entry.count,
    pct: Number(((entry.count / totalTiles) * PERCENT_MULTIPLIER).toFixed(4)),
    sampleCoords: entry.sampleCoords
  }));

  const topCoverage = records
    .slice(0, primarySheet.count)
    .reduce((acc, item) => acc + item.count, 0);
  const allSheetsCoverage = records
    .slice(0, SHEET_MAX_TILES * (EXTRA_SHEET_PAGES + 1))
    .reduce((acc, item) => acc + item.count, 0);

  const payload = {
    widthTiles: MAP_WIDTH_TILES,
    heightTiles: MAP_HEIGHT_TILES,
    tileSizePx: TILE_SIZE_PX,
    totalTiles,
    uniqueTileCount: sorted.length,
    sheetTileCount: primarySheet.count,
    sheetCoveragePct: Number(((topCoverage / totalTiles) * PERCENT_MULTIPLIER).toFixed(3)),
    allSheetsCoveragePct: Number(
      ((allSheetsCoverage / totalTiles) * PERCENT_MULTIPLIER).toFixed(3)
    ),
    tiles: records
  };

  fs.writeFileSync(indexOutPath, JSON.stringify(payload, null, 2), 'utf8');

  const summaryLines = records.slice(0, SUMMARY_MAX_ROWS).map((r) => {
    const coords = r.sampleCoords.map((c) => `(${c.x},${c.y})`).join(' ');
    return `${String(r.index).padStart(4)} | ${r.hash} | ${String(r.count).padStart(5)} | ${coords}`;
  });
  fs.writeFileSync(
    path.join(scratchDir, 'kanto_official_tiles_summary.txt'),
    summaryLines.join('\n'),
    'utf8'
  );

  console.log(
    `[extract_official_kanto_tiles] Unique tiles: ${sorted.length} / ${totalTiles}. ` +
      `Top ${primarySheet.count} cover ${payload.sheetCoveragePct}% (top ${SHEET_MAX_TILES * (EXTRA_SHEET_PAGES + 1)} cover ${payload.allSheetsCoveragePct}%).`
  );
  console.log(`  Sheet 1: ${sheetOutPath} (${primarySheet.width}x${primarySheet.height})`);
  console.log(`  Index: ${indexOutPath}`);
}

const command = defineCommand({
  meta: {
    name: 'extract-official-kanto-tiles',
    description:
      'Extracts unique 16x16 FNV-1a tile hashes and numbered contact sheets from kanto_full_official.png'
  },
  async run() {
    await runTileExtractor();
  }
});

if (isMainModule(import.meta.url)) {
  void runMain(command);
}
