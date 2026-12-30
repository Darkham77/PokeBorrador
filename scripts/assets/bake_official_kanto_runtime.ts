/**
 * scripts/assets/bake_official_kanto_runtime.ts
 *
 * Compiles the official 410x400 FireRed Kanto map into self-contained production
 * runtime artifacts under `public/assets/world/kanto/`.
 */

import { enableCompileCache } from 'node:module';

import { defineCommand, runMain } from 'citty';

import { bakeOfficialKantoRuntime } from './helpers/kantoRuntimeBaker.ts';

enableCompileCache();

const command = defineCommand({
  meta: {
    name: 'bake-official-kanto-runtime',
    description:
      'Compiles Official Kanto into public/assets/world/kanto/ runtime RegionPackage, ground WebP, and canon WebP sprites'
  },
  args: {},
  async run() {
    await bakeOfficialKantoRuntime(process.cwd());
  }
});

runMain(command);
