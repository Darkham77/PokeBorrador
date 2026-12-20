/**
 * test_aventura/data/map/officialKantoTileSemantics.ts
 *
 * Canonical Domain-Type-First tile semantic table and binary grid encoding contract
 * for the official FireRed Kanto overworld map
 * (`test_aventura/assets/raw/kanto_full_official.png`, 6560x6400 px = 410x400 16x16 tiles).
 *
 * Pure data & browser-safe decoding constants (zero Node.js dependencies).
 * Any tile hash not explicitly listed in `OFFICIAL_KANTO_TILE_SEMANTICS` fails safe to `'solid'`.
 */

export const OFFICIAL_KANTO_GRID_WIDTH = 410 as const;
export const OFFICIAL_KANTO_GRID_HEIGHT = 400 as const;
export const OFFICIAL_KANTO_TILE_SIZE_PX = 16 as const;
export const OFFICIAL_KANTO_TOTAL_TILES = 164000 as const;

export const OFFICIAL_TILE_SEMANTIC_KINDS = [
  'solid',
  'walkable',
  'road',
  'tall_grass',
  'water',
  'bridge',
  'ledge_south',
  'ledge_east',
  'ledge_west',
  'gate_portal',
  'deep_water'
] as const;

export type OfficialTileSemanticKind = (typeof OFFICIAL_TILE_SEMANTIC_KINDS)[number];

/**
 * Compact 1-byte unsigned integer codes stored in
 * `test_aventura/data/map/official_kanto/kanto_official_grid.bin`
 * (flat row-major Uint8Array of length `410 * 400 = 164,000` bytes).
 * Index: `y * OFFICIAL_KANTO_GRID_WIDTH + x`.
 */
export const OFFICIAL_TILE_SEMANTIC_CODES: Readonly<Record<OfficialTileSemanticKind, number>> = {
  solid: 0,
  walkable: 1,
  road: 2,
  tall_grass: 3,
  water: 4,
  bridge: 5,
  ledge_south: 6,
  ledge_east: 7,
  ledge_west: 8,
  gate_portal: 9,
  deep_water: 10
};

export function decodeOfficialTileCode(code: number): OfficialTileSemanticKind {
  return OFFICIAL_TILE_SEMANTIC_KINDS[code] ?? 'solid';
}

/**
 * FNV-1a 64-bit RGB tile hash -> semantic kind mapping.
 * Visually verified against `scratch/kanto_official_tiles_sheet.png` (sheets 1–3)
 * and `scratch/kanto_official_collision_debug.png`.
 * Any unlisted hash strictly defaults to `'solid'`.
 */
const OFFICIAL_KANTO_TILE_SEMANTICS = {
  // === WATER (Open ocean, ponds, rivers, surfable shorelines — sea rocks remain solid) ===
  '595c69630c86dc85': 'water', // #0 deep ocean
  c129538ccf371b1d: 'water', // #6 ocean wave
  '82c96a9f67796915': 'water', // #18 north shoreline water
  '734523789210590d': 'water', // #19 west shoreline water
  '2e72c212c5799a1d': 'water', // #24 east shoreline water
  '937bd66fa08e7f25': 'water', // #33 shallow pond/coastal water
  '3d6c45f62d240735': 'water', // #70 east pond shore water
  '7a38314ef5c0e22d': 'water', // #71 west pond shore water
  '8b030ab7bf4f7f05': 'water', // #97 shaded harbor water
  '9f80d681bf91d155': 'water', // #107 shoreline corner water
  a92363ae4b87de95: 'water', // #111 water bank
  d1eb6df4fc42596d: 'water', // #122 shoreline corner water
  '3571fa7ad5210bfd': 'water', // #123 north pond shore water
  '30b3e5d3e71c92dd': 'water', // #154 coastal water corner
  b04d7f6952ec7a55: 'water', // #157 coastal water corner
  '96171d582bee25fd': 'water', // #162 pier north water edge
  a7c71f90cc6c15ed: 'water', // #170 shoreline corner water
  f9ddbd64a2ec6ebd: 'water', // #173 shoreline corner water
  fb0a3cfeb004811d: 'water', // #179 pier corner water
  '0abc6e4379e2ab4d': 'water', // #180 pier edge water
  '9e4efb81e4777d05': 'water', // #224 Celadon/pond water
  '026912a796afae65': 'water', // #231 deep harbor water
  d0c88dbc320bfd75: 'water', // #264 water inner corner
  '82882b7e6b46dc6d': 'water', // #265 water inner corner
  '1358d836b6af187d': 'water', // #310 shoreline edge water
  '8b9c466eba91c9b5': 'water', // #317 pond NW corner water
  acc3a04283c004fd: 'water', // #321 shoreline corner water
  '6e65dd0dc3c4aa6d': 'water', // #330 pond NE corner water
  '6b56761c8f414d9d': 'water', // #336 east rock shore water
  '05c6bdb6656db36d': 'water', // #346 Vermilion dock south water
  '86fe6655bbfbeb5d': 'water', // #351 harbor water
  f728ecd5ec915945: 'water', // #352 harbor water
  '44a9300688e71845': 'water', // #356 water corner
  da793a05a1111e7d: 'water', // #426 pier edge water
  ac1be1da88f425ad: 'water', // #472 harbor pier water edge
  fc5811f5dfa11785: 'water', // #511 harbor water
  '935b2bbcfd34ab55': 'water', // #516 water edge
  '62fd13ef3dfa31ad': 'water', // #551 shoreline corner water
  '389c4e9961235025': 'water', // #561 water edge
  cef1f513723169dd: 'water', // #564 harbor water
  '340df2a548dbfe9d': 'water', // #565 harbor shore water
  '2b20b467441c1125': 'water', // #570 harbor water
  '0c577c178de02025': 'water', // #652 harbor water
  '7cdadc3f4966fc45': 'water', // #653 harbor water
  a87552282ba8a77d: 'water', // #770 harbor water edge
  '452b008dcd409dd5': 'water', // #771 harbor water
  d1468bdfff7b9e85: 'water', // #799 water edge
  a265361df22cdc45: 'water', // #804 water
  '98fba2bf2a96ff5d': 'water', // #902 pond corner water
  d4414e230dc49dad: 'water', // #903 pond corner water
  dad1f88d7d21556d: 'water', // #914 harbor water edge
  '7c43261fb5b03f95': 'water', // #917 harbor water
  '542dd3dd86951f45': 'water', // #918 harbor water
  '9443509f8330a645': 'water', // Route 23 water badge arch top L
  '666327632b93d93d': 'water', // Route 23 water badge arch top C
  '10391c12979b344d': 'water', // Route 23 water badge arch top R
  ad4bae5e69799edd: 'water', // Route 23 water badge arch mid L
  '79f264c884d40f25': 'water', // Route 23 water badge arch mid C
  '77c8e1e8018f00c5': 'water', // Route 23 water badge arch mid R
  '96e33e23cd11321d': 'water', // Route 23 water badge arch bot L
  '6b3c89478a62ef9d': 'water', // Route 23 water badge arch bot C
  be664a20a00b3cad: 'water', // Route 23 water badge arch bot R

  // === TALL GRASS (Wild encounter patches) ===
  '370190bc7459e3a5': 'tall_grass', // #9 standard tall grass
  '38ea4ded9e4c30ed': 'tall_grass', // #399 tall grass (shaded variant A)
  '7402ed9c3007fc4d': 'tall_grass', // #427 tall grass (shaded variant B)

  // === WALKABLE GROUND (Grass meadows, flowers, city lawns, shadowed grass) ===
  ea687d8f98345955: 'walkable', // #7 meadow grass A
  b33683cdb242fa05: 'walkable', // #8 meadow grass B
  e53988470375b6a5: 'walkable', // #10 meadow grass C
  ea45120d598ff425: 'walkable', // #12 meadow grass D
  '98e4ad111bc558e5': 'walkable', // #21 meadow grass E
  '94793dba820c80c5': 'walkable', // #46 red flowers on grass
  '72a3a5412fb77a35': 'walkable', // #52 grass with shadow
  ce7509c922074295: 'walkable', // #54 grass with diagonal shadow
  '2187c3d4387a05c5': 'walkable', // #76 mint city grass A
  ce397ede4c016ba5: 'walkable', // #80 light meadow grass
  '210e8a5ddd1db285': 'walkable', // #81 mint city grass B
  '01f7dcc75a56c325': 'walkable', // #100 mint city grass C
  '1f2ad918a505baa5': 'walkable', // #103 mint city grass right shadow
  '888bbbfa6d282485': 'walkable', // #106 Pallet Town grass
  '2319d435fd2696a5': 'walkable', // #113 mint city grass left shadow
  d9094cf8ca35341d: 'walkable', // #188 Pallet Town grass top edge
  '238ef92e48a5710d': 'walkable', // #190 mint grass corner NW
  ca554d6138231e6d: 'walkable', // #191 mint grass corner SW
  '02aba93bc1bf959d': 'walkable', // #199 mint grass corner SE
  '6f6ed2840bc5953d': 'walkable', // #209 Cycling Road side grass
  '6f6870bb6938faa5': 'walkable', // #211 Pallet Town grass edge
  c661145e258887bd: 'walkable', // #215 mint grass corner NE
  a4717cc7baf63845: 'walkable', // #230 Pallet Town grass shadow
  '30c307a06db95f85': 'walkable', // #242 meadow grass with shadow
  d4f0542ea739b1dd: 'walkable', // #261 Pallet Town grass left edge
  '64e6981fb09b5f25': 'walkable', // #262 Fuchsia/Route 19 grass
  '615175a63d9ef51d': 'walkable', // #392 mint grass
  '52a341507c11cbbd': 'walkable', // #393 mint grass
  cf7a2230c530aa05: 'walkable', // #398 shadowed meadow grass
  '671e97116acfefc5': 'walkable', // #430 Pallet Town grass edge
  '56e1ce98e2e555ad': 'walkable', // #493 mint grass
  c426a1df71ddfbd5: 'walkable', // #512 Pallet Town grass
  '53e54747c9981c05': 'walkable', // #518 grass corner
  c6fc7709710f544d: 'walkable', // #530 mint grass
  '04d2f3cfb2a617d5': 'walkable', // #569 Pallet Town grass
  e0a4ede5573fb3ad: 'walkable', // #654 Pallet Town grass corner
  '11005dc3b9ad4f0d': 'walkable', // #769 Pallet Town grass corner
  b18912b0a38d3f05: 'walkable', // Pallet Town north exit L
  '063f81520a22ccbd': 'walkable', // Pallet Town north exit R
  d8e55a6298bcf67d: 'walkable', // Pallet Town north exit border R
  '1bfa69a86673d625': 'walkable', // Pallet Town north grass apron L
  '26d97c4b8594d49d': 'walkable', // Pallet Town north grass apron R

  // === ROADS, STREETS, DIRT PATHS, BEACHES, CITY PLAZAS, STAIRS & CYCLING ROAD ===
  '520a8a24417bf205': 'road', // #11 yellow dirt/sand path
  '59bbb54e473cce05': 'road', // #15 tan dirt path
  '64988012dc34c075': 'road', // #22 grass-to-sand north edge
  '34676953adc9f775': 'road', // #25 sand-to-grass south edge
  c527389f3c24bb55: 'road', // #37 grass-to-sand west edge
  ba865f6026221b15: 'road', // #38 sand-to-grass east edge
  '283a6429290f0c25': 'road', // #39 city stone brick pavement
  a837ed3d888dd5d5: 'road', // #47 Cycling Road left lane
  d32ebc92dac59e25: 'road', // #48 Cycling Road center lane
  '71674c113dc357c5': 'road', // #49 Cycling Road right lane
  a1d78f6de9fe38e5: 'road', // #53 pale city plaza
  bfa04e2bac6f1295: 'road', // #55 diagonal stone plaza
  '42bca78fe37818a5': 'road', // #62 Route 23/Indigo stone path
  '9bcf6e14b9b8fd25': 'road', // #65 Indigo Plateau main plaza
  c54466515a1c86cd: 'road', // #66 shaded dirt path
  e06d559e72d32f4d: 'road', // #69 dirt-to-grass transition
  '42b0ba83e3c0a5e5': 'road', // #73 city plaza north shadow
  '2562ec6e594f2565': 'road', // #75 city plaza speckled
  '67d013a654774135': 'road', // #92 white diagonal stone plaza
  ee0b0a2b2ff89a85: 'road', // #98 diagonal stone plaza north
  '54d6e5bf7ffc748d': 'road', // #110 dirt-to-grass east edge
  '30a8124d49368a5d': 'road', // #114 Saffron brick street
  adc98ed972547305: 'road', // #116 Celadon pale plaza
  '80503456e8c515c5': 'road', // #117 Celadon plaza left edge
  f44f4d45ce154f2d: 'road', // #121 dirt-to-grass west edge
  '221607f10c9ee475': 'road', // #132 beach sand north edge
  '510bfd298130bddd': 'road', // #133 Saffron paved street
  '850596d1d443b605': 'road', // #135 sand corner NE
  '36fcbf48bb7aa405': 'road', // #138 sand corner SE
  c425694c82a2e595: 'road', // #140 sand corner NW
  b9aeb741a622d21d: 'road', // #141 Route 23/Indigo brick edge
  '4a3becd5a888fef5': 'road', // #145 sand corner SW
  '23a84236f1876405': 'road', // #153 Pewter plaza west edge
  '23a6706300ace7d5': 'road', // #155 Pewter plaza east edge
  '8c725328d141cf25': 'road', // #160 Indigo brick left
  eb8ce86e07d578a5: 'road', // #161 Indigo brick right
  '286c81ff748eb095': 'road', // #169 Indigo brick corner
  ccaeee1679412525: 'road', // #171 Saffron plaza curb
  '91df7dc3fc477a75': 'road', // #178 beach sand east edge
  '466dbee706a4eeed': 'road', // #193 dirt path variant
  '4ee5f6f1c23b8875': 'road', // #194 beach sand south edge
  '52d08d8fd31164d5': 'road', // #195 dirt path corner
  '806363183f16f37d': 'road', // #196 dirt path corner
  b3b11373a0c0f315: 'road', // #197 beach sand west edge
  dfc38aa3e92b574d: 'road', // #216 dirt path variant
  '821b6ca7a9903b7d': 'road', // #218 dirt path corner
  acd8c61900166c2d: 'road', // #219 dirt path corner
  '144f841e9f9414a5': 'road', // #220 Vermilion stone path
  '1638b505df209425': 'road', // #232 Indigo plaza west border
  f97a6f1230ad5225: 'road', // #233 Indigo plaza east border
  '268775c0167c9fc5': 'road', // #236 beach sand corner
  '922adaaa3cb043c5': 'road', // #249 dirt path edge
  c2a2993b8c806325: 'road', // #251 beach sand corner
  '7b09941e19fd8745': 'road', // #253 beach sand corner
  cc22be9fbd46eb45: 'road', // #254 beach sand corner
  b2a0e64bff9609a5: 'road', // #270 Saffron street edge
  bc3c8d84395ffae5: 'road', // #273 route sand path
  '39bc2e9471b36235': 'road', // #275 dirt path corner
  '1ba2e32d58140bbd': 'road', // #276 dirt path corner
  '160386d978765d95': 'road', // #293 Vermilion diagonal stone
  '1fc75aef0152565d': 'road', // #297 dirt path corner
  c440e060c9a0ccb5: 'road', // #309 dirt path corner
  '013d9e821ab04e95': 'road', // #328 Vermilion stone path
  fcaba5eccce61ae5: 'road', // #329 Vermilion diagonal stone
  '485281591760ab85': 'road', // #334 Indigo stone path corner
  '3090766f4ca982ad': 'road', // #335 Indigo stone path corner
  '37dc9c587d3ebeb5': 'road', // #339 dirt path corner
  '5115610044bc85a5': 'road', // #340 Route 23 sand west edge
  a9149892c46a105d: 'road', // #357 Indigo stone path edge
  '629c4eacc572e025': 'road', // #378 sand path variant
  '20b30510fe37eb85': 'road', // #387 Indigo stone path corner
  dc21e69f4df6f245: 'road', // #396 Saffron street corner
  '6c1ef202d6140515': 'road', // #397 Celadon plaza edge
  '8b1daabb63b49935': 'road', // #413 beach sand
  ec7b0b48b7020f65: 'road', // #414 Route 23 sand east edge
  de73317d0f521e65: 'road', // #416 Saffron street corner
  '9a69a9bdbe9c86b5': 'road', // #419 Celadon plaza corner
  '252afc8ff454a525': 'road', // #421 Celadon plaza corner
  dce531d880f5a075: 'road', // #422 Celadon plaza corner
  c6a5d37c1c627e25: 'road', // #454 beach sand
  '5e49b6ef3c975fa5': 'road', // #456 gatehouse approach sand
  '3d6c76554fbc7cd5': 'road', // #457 gatehouse approach sand
  '6bdb02dc054f1e35': 'road', // #462 Celadon plaza corner
  '0fc1c5834d4cade5': 'road', // #471 Vermilion pier pavement
  b3b236eec7073455: 'road', // #509 Celadon plaza corner
  a42aa91309852bb5: 'road', // #514 beach sand
  '74f24512ee2cc305': 'road', // #515 beach sand
  da00f032c546188d: 'road', // #526 Pewter plaza corner
  fb4eca00aa4e193d: 'road', // #527 Pewter plaza corner
  e6a838ada618e965: 'road', // #537 Saffron street tile
  '7a556470d903301d': 'road', // #538 Saffron street tile
  ccad4381b91b5b65: 'road', // #539 Saffron street tile
  d8861a099f1adf45: 'road', // #544 Celadon plaza corner
  '41602f242e8ee805': 'road', // #545 Celadon plaza corner
  '24f19866328d2855': 'road', // #546 Celadon plaza corner
  '118212a5fcfc3d45': 'road', // #550 Celadon plaza corner
  '5c3e3e47d6cb706d': 'road', // #557 Saffron south street
  '504ec3cdb62d0f7d': 'road', // #580 Cinnabar/route dirt
  '284d6cdc53d951dd': 'road', // #618 Pewter plaza corner
  c813db087565a11d: 'road', // #619 Pewter plaza corner
  a0c8a729823740e5: 'road', // #637 Cycling Road north ramp L
  e2efb5de0d972e35: 'road', // #638 Cycling Road north ramp C
  '6ad829e8a9eac055': 'road', // #639 Cycling Road north ramp R
  acb201c630354e55: 'road', // #643 Cycling Road south ramp L
  '7c77aa03a2e3f3a5': 'road', // #644 Cycling Road south ramp C
  '7a4876d50607bde5': 'road', // #645 Cycling Road south ramp R
  '69d0b721a147bf25': 'road', // #667 Indigo Plateau steps top
  '7bc8a63c82bf8b25': 'road', // #668 Indigo Plateau steps mid
  ff6bf4e717fd2cad: 'road', // #689 Pewter plaza corner
  f9668435ac553ccd: 'road', // #690 Pewter plaza corner
  '857b73ed4b9cb0d5': 'road', // #713 gatehouse approach corner
  a526c0d8e0eca865: 'road', // #714 gatehouse approach corner
  '5b3d49b28f949de5': 'road', // #718 gatehouse approach corner
  '7a405be21f793615': 'road', // #719 gatehouse approach corner
  ec7aad96b3358a85: 'road', // #724 Saffron north street
  '2b0a17d2653ad925': 'road', // #741 Saffron west street
  '92affcb91a1a7245': 'road', // #746 Saffron street
  e62a9d4456b6ca8d: 'road', // #831 Pewter plaza corner
  a8b7f2de6558087d: 'road', // #832 Pewter plaza corner
  d7f143fefc83f26d: 'road', // #846 Route 23 sand corner
  '1d1e8a7a55c7476d': 'road', // #899 Indigo stone path
  '089e8ddfcb4b7415': 'road', // #945 Indigo Plateau stairs
  b851aee9c0d9e3ed: 'road', // #946 Indigo Plateau stairs
  '37360bbf833fdce5': 'road', // #956 Indigo stone path
  // Lavender / Bill's House / Route 22 stone tile paving (walkable terraces)
  '76e14367faa248f5': 'road', // #83 paved terrace tile S
  '89c781f29f9dd235': 'road', // #84 paved terrace tile N
  '00b5af6824e6e4e5': 'road', // #118 paved terrace tile mid
  '51d0d1bbcfb69595': 'road', // #386 paved terrace NW
  d7c4220fae8dc7fd: 'road', // #402 paved terrace NE
  '5459e513871e84a5': 'road', // #431 paved terrace SW
  aca072dd6727c9dd: 'road', // #432 paved terrace SE
  '543dca08a752e7e5': 'road', // #798 paved terrace edge
  '5e237627ee56f0e5': 'road', // #936 paved terrace edge
  // Indigo Plateau stair archway & Route 23 land badge archways + Reception Gate apron
  '4ce3974a484f0a65': 'road', // Indigo Plateau stairs top arch L
  '2249f80c5469723d': 'road', // Indigo Plateau stairs top arch R
  a49eb2164ab5bfe5: 'road', // Indigo Plateau stairs mid arch L
  f05c8a7fcc4dee6d: 'road', // Indigo Plateau stairs mid arch R
  '6d252ba204e2ddbd': 'road', // #833 Route 23 badge arch top L
  '5e81705e27d19615': 'road', // #834 Route 23 badge arch top C
  '72e22d1c27608f6d': 'road', // #835 Route 23 badge arch top R
  '63a8963e80eb790d': 'road', // Route 23 badge arch (y=148) top L
  '740a0fafbac3c845': 'road', // Route 23 badge arch (y=148) top C
  a34e3694a7c1264d: 'road', // Route 23 badge arch (y=148) top R
  '63fecc07ab95312d': 'road', // #697 Route 23 badge arch mid L
  '68e8b72490299ef5': 'road', // #698 Route 23 badge arch mid C
  e511d5daffdd088d: 'road', // #699 Route 23 badge arch mid R
  '9ed2fc982def4085': 'road', // #701 Route 23 badge arch bot L
  '2e68093d2c66b325': 'road', // #702 Route 23 badge arch bot C
  bef3c20c91633225: 'road', // #703 Route 23 badge arch bot R
  '921a2a8329cc0eed': 'road', // Route 23 Reception Gate north road L
  '63d199db0ddf7c45': 'road', // Route 23 Reception Gate north road C
  '74df0692af6d6fc5': 'road', // Route 23 Reception Gate north road R
  '9c73d5875b2e6f65': 'road', // #760 Route 23 Reception Gate plaza border
  e96617db3c66b1c5: 'road', // #901 Route 23 Reception Gate plaza center
  '3cc76af57ea109ed': 'road', // Route 23 Reception Gate south doorstep L
  '15c7f048c90ed2a5': 'road', // Route 23 Reception Gate south doorstep C
  '42262806bcf31b2d': 'road', // Route 23 Reception Gate south doorstep R
  '0b8baf6c309ab3e5': 'road', // Indigo Plateau Pokémon League front doormat (11,17)
  '2cf03043f6559a75': 'road', // Indigo Plateau League front apron (11,18)
  '6c11015486165afd': 'road', // Pewter Museum front entrance doorstep (65,67)

  // === BRIDGES & WOODEN DOCKS (Nugget Bridge, Silence Bridge, Vermilion Pier) ===
  // Nugget Bridge (Route 24)
  '513fb59b5bf4c5cd': 'bridge', // Nugget Bridge north ramp L
  '2e7bf6d519ca23a5': 'bridge', // Nugget Bridge north ramp C
  '2310a9b3e75db61d': 'bridge', // Nugget Bridge north ramp R
  '50231307bc8ee665': 'bridge', // #212 Nugget Bridge left deck
  '18e524fafa38b125': 'bridge', // #213 Nugget Bridge center deck
  '8bc19a0a69e6a925': 'bridge', // #214 Nugget Bridge right deck
  e67a7e258b9661c5: 'bridge', // Nugget Bridge south ramp L
  '927b77a400e6a3a5': 'bridge', // #964 Nugget Bridge south ramp C/R
  // Vermilion Harbor & S.S. Anne Pier
  '99f2a767745eda9d': 'bridge', // Vermilion dock top ramp L
  a6a9dab7d5451ea5: 'bridge', // Vermilion dock/pier ramp C
  '90962c5914b304ed': 'bridge', // Vermilion dock top ramp R
  ec4341cdbeea93ed: 'bridge', // #911 Vermilion pier seam L
  '9cce3ab476e78d65': 'bridge', // #912 Vermilion pier seam C
  ae82f4b4c8c02bdd: 'bridge', // #913 Vermilion pier seam R
  a491c5ad88417475: 'bridge', // Vermilion pier apron L
  '7d5297b29ff286c5': 'bridge', // Vermilion pier apron R
  a9c571505cf2ba45: 'bridge', // Vermilion pier entry L
  '614cd36feb3301d5': 'bridge', // Vermilion pier entry C
  '990eba724904ec05': 'bridge', // Vermilion pier entry R
  '32e73ec5ba325555': 'bridge', // Vermilion pier north threshold C
  e4dc6311c24a6d9d: 'bridge', // Vermilion pier mid seam L
  '0a84615e44596f5d': 'bridge', // Vermilion pier mid seam R
  '65f6b92e9579de9d': 'bridge', // Vermilion pier mid apron L
  '3d0dfa490c053d15': 'bridge', // Vermilion pier mid apron R
  '8e8118946317db75': 'bridge', // #172 Vermilion dock deck
  f2f2d0b91039f155: 'bridge', // #345 Vermilion pier deck
  c7820cfdc843de6d: 'bridge', // #469 Vermilion pier right deck
  '764bebdc87ca0355': 'bridge', // #510 Vermilion pier left deck
  // Silence Bridge (Route 12 -> Route 13) wooden boardwalk & fishing platforms
  '02d9b6704373bd0d': 'bridge', // Silence Bridge north entry L
  '56d292d6f3befd35': 'bridge', // Silence Bridge north entry R
  '5a14eecd0f108d35': 'bridge', // #101 Silence Bridge vertical boardwalk L
  '3b5626dc6525eb35': 'bridge', // #74 Silence Bridge vertical boardwalk R
  c5d64b9ec824c8f5: 'bridge', // #126 Silence Bridge vertical boardwalk edge
  b44d002fff71cc35: 'bridge', // #468 Silence Bridge vertical boardwalk mid
  '01e089b97f2de4b5': 'bridge', // #650 Silence Bridge vertical boardwalk west
  '62d54d2e7bb4aec5': 'bridge', // #105 Silence Bridge horizontal boardwalk N
  '3642598173101ad5': 'bridge', // #85 Silence Bridge horizontal boardwalk S
  '7319162cf58a7695': 'bridge', // #260 Silence Bridge horizontal boardwalk shore N
  c851b956f928553d: 'bridge', // Silence Bridge horizontal boardwalk shore NE
  '6bd9c134568ac145': 'bridge', // Silence Bridge horizontal boardwalk shore NW
  b2e157b34270814d: 'bridge', // #759 Silence Bridge horizontal boardwalk end N
  '33e2de8c0b41096d': 'bridge', // #563 Silence Bridge horizontal boardwalk end S
  '8ac9bfe5cc273965': 'bridge', // Silence Bridge R11/R12 intersection L
  '13f7cd36b88e31a5': 'bridge', // Silence Bridge R11/R12 intersection R
  fa495577a533b485: 'bridge', // Silence Bridge gate north connector L
  f086e00c9d0e8e25: 'bridge', // Silence Bridge gate north connector C
  '7834c0e0e490a69d': 'bridge', // Silence Bridge gate north connector R
  '6a933fed0e909115': 'bridge', // Silence Bridge gate south connector L
  '0f5150354fadafe5': 'bridge', // Silence Bridge gate south connector C
  c0396c4a87fba3c5: 'bridge', // Silence Bridge gate south connector R
  '1a861b24f6f30225': 'bridge', // #558 Silence Bridge platform NW
  '07aebbc1652af635': 'bridge', // #559 Silence Bridge platform SW
  '2d371b0387f5099d': 'bridge', // #560 Silence Bridge platform SE
  cf5cc6039c2c879d: 'bridge', // #640 Silence Bridge platform NE
  f4f0094568096365: 'bridge', // #641 Silence Bridge platform S
  fbe4f50c3b7960e5: 'bridge', // #758 Silence Bridge platform N

  // === ONE-WAY JUMPABLE LEDGES ===
  '3f36ab477ab7d705': 'ledge_south', // #34 grass south ledge
  '9c089b74d663e465': 'ledge_south', // #87 grass south ledge left
  '08eb69bbeeb3aa6d': 'ledge_south', // #96 grass south ledge right
  '3eb4f06dc9daf8ad': 'ledge_south', // #109 dirt south ledge
  e6eeec635ea9dc6d: 'ledge_south', // #174 dirt/sand south ledge (R1/R2/R4/R8; R19 beach steps overridden in compiler)
  c19abf52b9835e05: 'ledge_south', // #523 dirt south ledge right
  '2e3df0b959145b65': 'ledge_south', // #581 dirt south ledge left
  '99e94b3969d5e3bd': 'ledge_south', // #582 dirt south ledge right
  '205426172b91a195': 'ledge_south', // #635 dirt south ledge left
  '8f6e3101d0f3a105': 'ledge_south', // #819 dirt south ledge
  c0a53da0e3a1bb65: 'ledge_south', // #904 grass south ledge
  '5c0aed30479a7805': 'ledge_south', // #931 dirt/sand south ledge right
  '8f514efb81de264d': 'ledge_east', // #256 Route 4 vertical east ledge
  e42ac90aed87e04d: 'ledge_east', // #519 Route 4 / Route 15 vertical east ledge corner
  a30e0908289c6045: 'ledge_east', // #871 Route 15 vertical east ledge
  '172a226cb2c582a5': 'ledge_east', // #797 Route 25 vertical dirt east ledge
  f63214c455ee7acd: 'ledge_west', // #217 Route 4 / Route 25 vertical west ledge
  '9846cb2b3324ea6d': 'ledge_west', // #477 Route 4 vertical west ledge corner

  // === GATEHOUSE PORTALS (Saffron N/S/E/W, Cycling Road R16/R18, R11/R12, R15, Viridian Forest, R23) ===
  cb6892c21a5d00a5: 'gate_portal', // #415 vertical gatehouse doorway bottom
  '124e1813cfcd7625': 'gate_portal', // #500 vertical gatehouse doorway top
  e56534b3584e4b8d: 'gate_portal', // #501 horizontal gatehouse west arch top
  aa2da38bb4085dfd: 'gate_portal', // #502 horizontal gatehouse east arch top
  '943039dc3ac553dd': 'gate_portal', // #505 horizontal gatehouse west arch mid
  '1c4c0ffa5740f42d': 'gate_portal', // #506 horizontal gatehouse east arch mid
  c61e1c5cc5f5d1a5: 'gate_portal', // #507 horizontal gatehouse west arch bottom
  '379c5779a54e8895': 'gate_portal', // #508 horizontal gatehouse east arch bottom
  '1c16e353f597d845': 'gate_portal', // Route 23 Reception Gate doorway upper arch
  '1ec09e56a940a9e5': 'gate_portal' // Route 23 Reception Gate doorway inner arch
} as const;

const OFFICIAL_KANTO_TILE_SEMANTICS_MAP: ReadonlyMap<string, OfficialTileSemanticKind> = new Map(
  Object.entries(OFFICIAL_KANTO_TILE_SEMANTICS)
);

export function resolveOfficialTileSemantic(hash: string): OfficialTileSemanticKind {
  return OFFICIAL_KANTO_TILE_SEMANTICS_MAP.get(hash) ?? 'solid';
}

/**
 * Visual material of each official tile, compiled from the tile's mean RGB into
 * `test_aventura/data/map/official_kanto/kanto_official_material.bin` (same 410x400 row-major layout).
 * Lets the organic filler keep mountains as mountains and forests as forests when it re-synthesizes
 * the non-walkable interior and continues the continent past the original frame.
 */
const OFFICIAL_TILE_MATERIAL_KINDS = ['other', 'mountain', 'forest', 'grass', 'water'] as const;

export type OfficialTileMaterialKind = (typeof OFFICIAL_TILE_MATERIAL_KINDS)[number];

export const OFFICIAL_TILE_MATERIAL_CODES: Readonly<Record<OfficialTileMaterialKind, number>> = {
  other: 0,
  mountain: 1,
  forest: 2,
  grass: 3,
  water: 4
};

/** Both compiled 410x400 layers of the official map; every consumer needs them together. */
export interface OfficialKantoRasterLayers {
  readonly gridBytes: Uint8Array;
  readonly materialBytes: Uint8Array;
  /** Unique 16x16 official tile id per cell (`kanto_official_tile_ids.bin`, little-endian). */
  readonly tileIds: Uint16Array;
}

export type OfficialTileMeanRgb = readonly [number, number, number];

const MATERIAL_WATER_BLUE_OVER_RED = 40;
const MATERIAL_WATER_BLUE_OVER_GREEN = 10;
const MATERIAL_MOUNTAIN_RED_OVER_GREEN = 8;
const MATERIAL_VEGETATION_GREEN_OVER_RED = 40;
const MATERIAL_VEGETATION_GREEN_OVER_BLUE = 30;
const MATERIAL_FOREST_MAX_LUMA_SUM = 330;
const MATERIAL_FOREST_MAX_GREEN = 185;

/**
 * Classifies one official tile by semantic kind and mean color. Walkable tiles are grass, other
 * gameplay tiles (roads, ledges, gates, bridges) are `other`; only solid / deep tiles are split into
 * water, brown mountain, dark-green forest canopy or light-green grass by color.
 */
export function classifyOfficialTileMaterial(
  semantic: OfficialTileSemanticKind,
  [r, g, b]: OfficialTileMeanRgb
): OfficialTileMaterialKind {
  if (b > r + MATERIAL_WATER_BLUE_OVER_RED && b > g + MATERIAL_WATER_BLUE_OVER_GREEN) {
    return 'water';
  }
  if (semantic === 'walkable' || semantic === 'tall_grass') return 'grass';
  if (semantic !== 'solid' && semantic !== 'deep_water') return 'other';
  if (r > g + MATERIAL_MOUNTAIN_RED_OVER_GREEN && r > b) return 'mountain';
  if (g > r + MATERIAL_VEGETATION_GREEN_OVER_RED && g > b + MATERIAL_VEGETATION_GREEN_OVER_BLUE) {
    return r + g + b < MATERIAL_FOREST_MAX_LUMA_SUM || g < MATERIAL_FOREST_MAX_GREEN
      ? 'forest'
      : 'grass';
  }
  return 'other';
}

/**
 * Cache-key prefix of one tile cut from the official FireRed raster: `<prefix><tile index>`,
 * the index counted row-major over the 410x400 official grid. Lets the engine paint FireRed's own
 * pieces outside the raster (the backdrop margin) as ground decals.
 */
export const OFFICIAL_RASTER_TILE_KEY_PREFIX = 'official_raster_tile:';

/** Cache key of the official raster tile at `sourceIndex` (row-major over the official grid). */
export function encodeOfficialRasterTileKey(sourceIndex: number): string {
  return `${OFFICIAL_RASTER_TILE_KEY_PREFIX}${sourceIndex}`;
}
