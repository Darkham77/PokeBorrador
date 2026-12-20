import assert from 'node:assert/strict';

import { describe, it } from 'vite-plus/test';

import {
  computePoiLabelZoomScale,
  isCaveOrMountainNode
} from '../../logic/adventure/poiLabelScale.ts';

describe('computePoiLabelZoomScale', () => {
  it('returns 1 for detail zoom >= 1 and invalid zoom values', () => {
    assert.strictEqual(computePoiLabelZoomScale(1), 1);
    assert.strictEqual(computePoiLabelZoomScale(1.8), 1);
    assert.strictEqual(computePoiLabelZoomScale(0), 1);
    assert.strictEqual(computePoiLabelZoomScale(-0.5), 1);
    assert.strictEqual(computePoiLabelZoomScale(Number.NaN), 1);
  });

  it('keeps rendered screen scale legible across regional and continent zoom levels', () => {
    const zoomLevels = [0.8, 0.55, 0.35, 0.15, 0.08, 0.04];
    for (const z of zoomLevels) {
      const counterScale = computePoiLabelZoomScale(z);
      const renderedScreenScale = z * counterScale;
      assert.ok(
        renderedScreenScale >= 0.89 && renderedScreenScale <= 1.01,
        `Expected legible screen scale at zoom=${z}, got ${renderedScreenScale}`
      );
    }
  });

  it('monotonically increases counter-scale as zoom decreases', () => {
    const s1 = computePoiLabelZoomScale(0.9);
    const s2 = computePoiLabelZoomScale(0.5);
    const s3 = computePoiLabelZoomScale(0.2);
    const s4 = computePoiLabelZoomScale(0.05);
    assert.ok(s1 < s2 && s2 < s3 && s3 < s4);
  });

  it('respects minZoom floor and safety upper cap', () => {
    assert.strictEqual(computePoiLabelZoomScale(0.02, 0.05), computePoiLabelZoomScale(0.05));
    assert.strictEqual(computePoiLabelZoomScale(0.001), 60);
  });
});

describe('isCaveOrMountainNode', () => {
  it('returns true for unified cave massifs, cave roles, and cave entrances', () => {
    assert.strictEqual(
      isCaveOrMountainNode({ isUnifiedCaveMassif: true, role: 'landmark', type: 'water_landmark' }),
      true
    );
    assert.strictEqual(
      isCaveOrMountainNode({ isUnifiedCaveMassif: false, role: 'cave', type: 'route_junction' }),
      true
    );
    assert.strictEqual(isCaveOrMountainNode({ role: 'landmark', type: 'cave_entrance' }), true);
  });

  it('returns false for regular cities, routes, and nullish nodes', () => {
    assert.strictEqual(isCaveOrMountainNode(null), false);
    assert.strictEqual(isCaveOrMountainNode(undefined), false);
    assert.strictEqual(isCaveOrMountainNode({ role: 'settlement', type: 'city' }), false);
    assert.strictEqual(isCaveOrMountainNode({ role: 'route_stop', type: 'route_junction' }), false);
  });
});
