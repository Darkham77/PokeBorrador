import { describe, expect, it } from 'vite-plus/test';

import { MAP_ROUTE_MAPPING } from '@/data/world/map-assets';
import { getMapLocationById } from '@/data/world/maps';
import { isMapVisibleInWorld } from '@/logic/encounters/encounterHelpers';
import { isMapExtortable } from '@/logic/map/mapCardHelper';

describe('indigo_plateau map hub', () => {
  it('registers indigo_plateau with valid asset mapping and league hub flag', () => {
    expect(MAP_ROUTE_MAPPING.indigo_plateau).toBe('callevictoria');
    const loc = getMapLocationById('indigo_plateau');
    expect(loc.isLeagueHub).toBe(true);
    expect(loc.badges).toBe(8);
    expect(loc.wild).toBeUndefined();
    expect(isMapVisibleInWorld(loc)).toBe(true);
    expect(isMapExtortable(loc)).toBe(false);
  });
});
