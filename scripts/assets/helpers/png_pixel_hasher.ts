/**
 * scripts/assets/helpers/png_pixel_hasher.ts
 *
 * PURE-NODE PNG RGBA DECODER & PIXEL HASHER (ZERO NATIVE ADDONS)
 * Decodes standard PNG files (color types 0/2/3/4/6, bit depths 1/2/4/8/16,
 * PLTE/tRNS chunks, and scanline filters None/Sub/Up/Average/Paeth) using
 * Node.js built-in `node:zlib` and `node:crypto` for deterministic duplicate
 * and mirror detection under Node `--permission`.
 */

import crypto from 'node:crypto';
import zlib from 'node:zlib';

import type { AssetFlipFlags } from '../../../test_aventura/types/map/canonicalAssetTypes.ts';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const CHUNK_HEADER_BYTES = 8;
const CHUNK_CRC_BYTES = 4;
const CHUNK_OVERHEAD_BYTES = CHUNK_HEADER_BYTES + CHUNK_CRC_BYTES;
const IHDR_DATA_BYTES = 13;
const BYTES_PER_RGBA_PIXEL = 4;
const ALPHA_CHANNEL_OFFSET = 3;
const BITS_PER_BYTE = 8;
const BYTE_MASK = 0xff;
const OPAQUE_ALPHA = 255;

const COLOR_TYPE_GRAY = 0;
const COLOR_TYPE_RGB = 2;
const COLOR_TYPE_INDEXED = 3;
const COLOR_TYPE_GRAY_ALPHA = 4;
const COLOR_TYPE_RGBA = 6;

const FILTER_NONE = 0;
const FILTER_SUB = 1;
const FILTER_UP = 2;
const FILTER_AVERAGE = 3;
const FILTER_PAETH = 4;

const SINGLE_BIT_DEPTH = 1;
const TWO_BIT_DEPTH = 2;
const NIBBLE_BIT_DEPTH = 4;
const BYTE_BIT_DEPTH = 8;
const WORD_BIT_DEPTH = 16;

const SCALE_FACTOR_1BIT = 255;
const SCALE_FACTOR_2BIT = 85;
const SCALE_FACTOR_4BIT = 17;
const PALETTE_ENTRY_BYTES = 3;
const TRNS_GRAY_BYTES = 2;
const TRNS_RGB_BYTES = 6;
const RGBA_WORD_ALPHA_OFFSET = 6;

export interface DecodedPngRgba {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

export interface PngPixelHashes {
  readonly width: number;
  readonly height: number;
  readonly fileSha256: string;
  readonly rgbaSha256: string;
  readonly flipXSha256: string;
  readonly flipYSha256: string;
  readonly flipXYSha256: string;
  readonly opaquePixelCount: number;
}

interface ParsedPngChunks {
  readonly width: number;
  readonly height: number;
  readonly bitDepth: number;
  readonly colorType: number;
  readonly palette: Uint8Array | null;
  readonly trns: Uint8Array | null;
  readonly idatChunks: readonly Uint8Array[];
}

function assertPngSignature(bytes: Uint8Array, label: string): void {
  if (bytes.byteLength < PNG_SIGNATURE.length + CHUNK_OVERHEAD_BYTES + IHDR_DATA_BYTES) {
    throw new Error(`[pngPixelHasher] Truncated PNG "${label}" (${bytes.byteLength} bytes).`);
  }
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) {
      throw new Error(`[pngPixelHasher] Invalid PNG signature in "${label}".`);
    }
  }
}

function getSamplesPerPixel(colorType: number, label: string): number {
  switch (colorType) {
    case COLOR_TYPE_GRAY:
    case COLOR_TYPE_INDEXED:
      return 1;
    case COLOR_TYPE_GRAY_ALPHA:
      return 2;
    case COLOR_TYPE_RGB:
      return 3;
    case COLOR_TYPE_RGBA:
      return 4;
    default:
      throw new Error(`[pngPixelHasher] Unsupported PNG color type ${colorType} in "${label}".`);
  }
}

function parsePngChunks(bytes: Uint8Array, label: string): ParsedPngChunks {
  assertPngSignature(bytes, label);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let hasIhdr = false;
  let palette: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idatChunks: Uint8Array[] = [];

  let offset = PNG_SIGNATURE.length;
  while (offset + CHUNK_OVERHEAD_BYTES <= bytes.byteLength) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      bytes[offset + 4] ?? 0,
      bytes[offset + 5] ?? 0,
      bytes[offset + 6] ?? 0,
      bytes[offset + 7] ?? 0
    );
    const dataStart = offset + CHUNK_HEADER_BYTES;
    const dataEnd = dataStart + length;
    if (dataEnd + CHUNK_CRC_BYTES > bytes.byteLength) {
      throw new Error(`[pngPixelHasher] Truncated chunk "${type}" in "${label}".`);
    }

    if (type === 'IHDR') {
      if (length !== IHDR_DATA_BYTES) {
        throw new Error(`[pngPixelHasher] Invalid IHDR length (${length}) in "${label}".`);
      }
      width = view.getUint32(dataStart, false);
      height = view.getUint32(dataStart + 4, false);
      bitDepth = bytes[dataStart + 8] ?? 0;
      colorType = bytes[dataStart + 9] ?? -1;
      const compression = bytes[dataStart + 10] ?? 0;
      const filterMethod = bytes[dataStart + 11] ?? 0;
      const interlace = bytes[dataStart + 12] ?? 0;
      if (compression !== 0 || filterMethod !== 0) {
        throw new Error(
          `[pngPixelHasher] Unsupported PNG compression/filter method in "${label}".`
        );
      }
      if (interlace !== 0) {
        throw new Error(`[pngPixelHasher] Interlaced PNGs are not supported ("${label}").`);
      }
      hasIhdr = true;
    } else if (type === 'PLTE') {
      palette = bytes.subarray(dataStart, dataEnd);
    } else if (type === 'tRNS') {
      trns = bytes.subarray(dataStart, dataEnd);
    } else if (type === 'IDAT') {
      idatChunks.push(bytes.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }

    offset = dataEnd + CHUNK_CRC_BYTES;
  }

  if (!hasIhdr || width === 0 || height === 0) {
    throw new Error(`[pngPixelHasher] Missing or invalid IHDR in "${label}".`);
  }
  if (idatChunks.length === 0) {
    throw new Error(`[pngPixelHasher] Missing IDAT chunk in "${label}".`);
  }

  return { width, height, bitDepth, colorType, palette, trns, idatChunks };
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function unfilterScanlines(
  inflated: Uint8Array,
  height: number,
  stride: number,
  bpp: number,
  label: string
): Uint8Array {
  const expectedLength = height * (stride + 1);
  if (inflated.byteLength < expectedLength) {
    throw new Error(
      `[pngPixelHasher] Inflated IDAT shorter than expected (${inflated.byteLength} < ${expectedLength}) in "${label}".`
    );
  }

  const raw = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const srcRowStart = y * (stride + 1);
    const filterType = inflated[srcRowStart] ?? 0;
    const dstRowStart = y * stride;
    const prevRowStart = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const filtByte = inflated[srcRowStart + 1 + x] ?? 0;
      const left = x >= bpp ? (raw[dstRowStart + x - bpp] ?? 0) : 0;
      const up = y > 0 ? (raw[prevRowStart + x] ?? 0) : 0;
      const upLeft = y > 0 && x >= bpp ? (raw[prevRowStart + x - bpp] ?? 0) : 0;

      let recon: number;
      if (filterType === FILTER_NONE) {
        recon = filtByte;
      } else if (filterType === FILTER_SUB) {
        recon = (filtByte + left) & BYTE_MASK;
      } else if (filterType === FILTER_UP) {
        recon = (filtByte + up) & BYTE_MASK;
      } else if (filterType === FILTER_AVERAGE) {
        recon = (filtByte + ((left + up) >> 1)) & BYTE_MASK;
      } else if (filterType === FILTER_PAETH) {
        recon = (filtByte + paethPredictor(left, up, upLeft)) & BYTE_MASK;
      } else {
        throw new Error(`[pngPixelHasher] Invalid PNG filter type ${filterType} in "${label}".`);
      }
      raw[dstRowStart + x] = recon;
    }
  }
  return raw;
}

function scaleSampleToByte(sample: number, bitDepth: number): number {
  switch (bitDepth) {
    case BYTE_BIT_DEPTH:
      return sample;
    case WORD_BIT_DEPTH:
      return sample >> BITS_PER_BYTE;
    case NIBBLE_BIT_DEPTH:
      return sample * SCALE_FACTOR_4BIT;
    case TWO_BIT_DEPTH:
      return sample * SCALE_FACTOR_2BIT;
    case SINGLE_BIT_DEPTH:
      return sample * SCALE_FACTOR_1BIT;
    default:
      return sample;
  }
}

function readSubByteSample(row: Uint8Array, index: number, bitDepth: number): number {
  const samplesPerByte = BITS_PER_BYTE / bitDepth;
  const byteIdx = Math.floor(index / samplesPerByte);
  const shift = BITS_PER_BYTE - bitDepth * ((index % samplesPerByte) + 1);
  const mask = (1 << bitDepth) - 1;
  return ((row[byteIdx] ?? 0) >> shift) & mask;
}

function readUint16BE(buf: Uint8Array, offset: number): number {
  return ((buf[offset] ?? 0) << BITS_PER_BYTE) | (buf[offset + 1] ?? 0);
}

function decodeGrayRow(
  row: Uint8Array,
  rgba: Uint8Array,
  rowOutOffset: number,
  width: number,
  bitDepth: number,
  trns: Uint8Array | null
): void {
  const trnsGray = trns && trns.byteLength >= TRNS_GRAY_BYTES ? readUint16BE(trns, 0) : -1;
  for (let x = 0; x < width; x++) {
    let rawSample: number;
    if (bitDepth < BYTE_BIT_DEPTH) {
      rawSample = readSubByteSample(row, x, bitDepth);
    } else if (bitDepth === BYTE_BIT_DEPTH) {
      rawSample = row[x] ?? 0;
    } else {
      rawSample = readUint16BE(row, x * 2);
    }
    const g = scaleSampleToByte(rawSample, bitDepth);
    const dst = rowOutOffset + x * BYTES_PER_RGBA_PIXEL;
    rgba[dst] = g;
    rgba[dst + 1] = g;
    rgba[dst + 2] = g;
    rgba[dst + 3] = rawSample === trnsGray ? 0 : OPAQUE_ALPHA;
  }
}

function decodeIndexedRow(
  row: Uint8Array,
  rgba: Uint8Array,
  rowOutOffset: number,
  width: number,
  bitDepth: number,
  palette: Uint8Array,
  trns: Uint8Array | null
): void {
  for (let x = 0; x < width; x++) {
    const idx = bitDepth < BYTE_BIT_DEPTH ? readSubByteSample(row, x, bitDepth) : (row[x] ?? 0);
    const pOff = idx * PALETTE_ENTRY_BYTES;
    const dst = rowOutOffset + x * BYTES_PER_RGBA_PIXEL;
    rgba[dst] = palette[pOff] ?? 0;
    rgba[dst + 1] = palette[pOff + 1] ?? 0;
    rgba[dst + 2] = palette[pOff + 2] ?? 0;
    rgba[dst + 3] = trns && idx < trns.byteLength ? (trns[idx] ?? OPAQUE_ALPHA) : OPAQUE_ALPHA;
  }
}

function decodeRgbRow(
  row: Uint8Array,
  rgba: Uint8Array,
  rowOutOffset: number,
  width: number,
  bitDepth: number,
  trns: Uint8Array | null
): void {
  const hasTrns = trns !== null && trns.byteLength >= TRNS_RGB_BYTES;
  const trnsR = hasTrns ? readUint16BE(trns, 0) : -1;
  const trnsG = hasTrns ? readUint16BE(trns, 2) : -1;
  const trnsB = hasTrns ? readUint16BE(trns, 4) : -1;
  const sampleBytes = bitDepth === WORD_BIT_DEPTH ? 2 : 1;

  for (let x = 0; x < width; x++) {
    const src = x * 3 * sampleBytes;
    const rRaw = sampleBytes === 2 ? readUint16BE(row, src) : (row[src] ?? 0);
    const gRaw = sampleBytes === 2 ? readUint16BE(row, src + 2) : (row[src + 1] ?? 0);
    const bRaw = sampleBytes === 2 ? readUint16BE(row, src + 4) : (row[src + 2] ?? 0);
    const dst = rowOutOffset + x * BYTES_PER_RGBA_PIXEL;
    rgba[dst] = scaleSampleToByte(rRaw, bitDepth);
    rgba[dst + 1] = scaleSampleToByte(gRaw, bitDepth);
    rgba[dst + 2] = scaleSampleToByte(bRaw, bitDepth);
    rgba[dst + 3] =
      hasTrns && rRaw === trnsR && gRaw === trnsG && bRaw === trnsB ? 0 : OPAQUE_ALPHA;
  }
}

function decodeGrayAlphaOrRgbaRow(
  row: Uint8Array,
  rgba: Uint8Array,
  rowOutOffset: number,
  width: number,
  bitDepth: number,
  colorType: number
): void {
  const sampleBytes = bitDepth === WORD_BIT_DEPTH ? 2 : 1;
  if (colorType === COLOR_TYPE_GRAY_ALPHA) {
    for (let x = 0; x < width; x++) {
      const src = x * 2 * sampleBytes;
      const gRaw = sampleBytes === 2 ? readUint16BE(row, src) : (row[src] ?? 0);
      const aRaw = sampleBytes === 2 ? readUint16BE(row, src + 2) : (row[src + 1] ?? 0);
      const g = scaleSampleToByte(gRaw, bitDepth);
      const dst = rowOutOffset + x * BYTES_PER_RGBA_PIXEL;
      rgba[dst] = g;
      rgba[dst + 1] = g;
      rgba[dst + 2] = g;
      rgba[dst + 3] = scaleSampleToByte(aRaw, bitDepth);
    }
    return;
  }

  for (let x = 0; x < width; x++) {
    const src = x * BYTES_PER_RGBA_PIXEL * sampleBytes;
    const dst = rowOutOffset + x * BYTES_PER_RGBA_PIXEL;
    if (sampleBytes === 1) {
      rgba[dst] = row[src] ?? 0;
      rgba[dst + 1] = row[src + 1] ?? 0;
      rgba[dst + 2] = row[src + 2] ?? 0;
      rgba[dst + 3] = row[src + 3] ?? 0;
    } else {
      rgba[dst] = scaleSampleToByte(readUint16BE(row, src), bitDepth);
      rgba[dst + 1] = scaleSampleToByte(readUint16BE(row, src + 2), bitDepth);
      rgba[dst + 2] = scaleSampleToByte(readUint16BE(row, src + 4), bitDepth);
      rgba[dst + 3] = scaleSampleToByte(readUint16BE(row, src + RGBA_WORD_ALPHA_OFFSET), bitDepth);
    }
  }
}

/**
 * Decodes a PNG binary buffer into a flat 8-bit RGBA pixel buffer using pure Node.js (`node:zlib`).
 */
export function decodePngToRgba(bytes: Uint8Array, label = 'buffer.png'): DecodedPngRgba {
  const parsed = parsePngChunks(bytes, label);
  const samplesPerPixel = getSamplesPerPixel(parsed.colorType, label);
  const bitsPerPixel = samplesPerPixel * parsed.bitDepth;
  const bpp = Math.max(1, Math.ceil(bitsPerPixel / BITS_PER_BYTE));
  const stride = Math.ceil((parsed.width * bitsPerPixel) / BITS_PER_BYTE);

  if (parsed.colorType === COLOR_TYPE_INDEXED && !parsed.palette) {
    throw new Error(`[pngPixelHasher] Indexed PNG missing PLTE chunk in "${label}".`);
  }

  const compressed = Buffer.concat(parsed.idatChunks);
  const inflated = zlib.inflateSync(compressed);
  const unfiltered = unfilterScanlines(inflated, parsed.height, stride, bpp, label);

  const rgba = new Uint8Array(parsed.width * parsed.height * BYTES_PER_RGBA_PIXEL);
  for (let y = 0; y < parsed.height; y++) {
    const row = unfiltered.subarray(y * stride, (y + 1) * stride);
    const rowOutOffset = y * parsed.width * BYTES_PER_RGBA_PIXEL;
    if (parsed.colorType === COLOR_TYPE_GRAY) {
      decodeGrayRow(row, rgba, rowOutOffset, parsed.width, parsed.bitDepth, parsed.trns);
    } else if (parsed.colorType === COLOR_TYPE_INDEXED) {
      decodeIndexedRow(
        row,
        rgba,
        rowOutOffset,
        parsed.width,
        parsed.bitDepth,
        parsed.palette!,
        parsed.trns
      );
    } else if (parsed.colorType === COLOR_TYPE_RGB) {
      decodeRgbRow(row, rgba, rowOutOffset, parsed.width, parsed.bitDepth, parsed.trns);
    } else {
      decodeGrayAlphaOrRgbaRow(
        row,
        rgba,
        rowOutOffset,
        parsed.width,
        parsed.bitDepth,
        parsed.colorType
      );
    }
  }

  return { width: parsed.width, height: parsed.height, rgba };
}

function hashRgbaPixels(width: number, height: number, rgba: Uint8Array): string {
  return crypto.createHash('sha256').update(`${width}x${height}:`).update(rgba).digest('hex');
}

function flipRgbaPixels(
  rgba: Uint8Array,
  width: number,
  height: number,
  flags: AssetFlipFlags
): Uint8Array {
  const flipped = new Uint8Array(rgba.byteLength);
  for (let y = 0; y < height; y++) {
    const dstY = flags.flipY ? height - 1 - y : y;
    for (let x = 0; x < width; x++) {
      const dstX = flags.flipX ? width - 1 - x : x;
      const srcOffset = (y * width + x) * BYTES_PER_RGBA_PIXEL;
      const dstOffset = (dstY * width + dstX) * BYTES_PER_RGBA_PIXEL;
      flipped[dstOffset] = rgba[srcOffset] ?? 0;
      flipped[dstOffset + 1] = rgba[srcOffset + 1] ?? 0;
      flipped[dstOffset + 2] = rgba[srcOffset + 2] ?? 0;
      flipped[dstOffset + 3] = rgba[srcOffset + 3] ?? 0;
    }
  }
  return flipped;
}

/**
 * Computes raw file SHA-256, decoded RGBA pixel SHA-256, mirror hashes (flipX, flipY, flipXY),
 * and opaque pixel count (alpha > 0) for a PNG buffer without any native addons.
 */
export function computePngPixelHashes(bytes: Uint8Array, label = 'buffer.png'): PngPixelHashes {
  const fileSha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  const { width, height, rgba } = decodePngToRgba(bytes, label);

  let opaquePixelCount = 0;
  for (let i = ALPHA_CHANNEL_OFFSET; i < rgba.byteLength; i += BYTES_PER_RGBA_PIXEL) {
    if ((rgba[i] ?? 0) > 0) {
      opaquePixelCount++;
    }
  }

  return {
    width,
    height,
    fileSha256,
    rgbaSha256: hashRgbaPixels(width, height, rgba),
    flipXSha256: hashRgbaPixels(
      width,
      height,
      flipRgbaPixels(rgba, width, height, { flipX: true, flipY: false })
    ),
    flipYSha256: hashRgbaPixels(
      width,
      height,
      flipRgbaPixels(rgba, width, height, { flipX: false, flipY: true })
    ),
    flipXYSha256: hashRgbaPixels(
      width,
      height,
      flipRgbaPixels(rgba, width, height, { flipX: true, flipY: true })
    ),
    opaquePixelCount
  };
}
