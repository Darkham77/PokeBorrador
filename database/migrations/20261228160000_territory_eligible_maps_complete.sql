-- Migration: 20261228160000_territory_eligible_maps_complete.sql
-- Description: Include all 35 encounter POIs in Kanto war dominance (25 routes, 8 caves/forest/power plant,
--   pokemon_tower, and mansion), excluding safari_zone, indigo_plateau, stadium, and urban cities.

INSERT INTO public.territory_eligible_maps (map_id, sort_order) VALUES
  ('route1', 0),
  ('route2', 1),
  ('forest', 2),
  ('route22', 3),
  ('route3', 4),
  ('mt_moon', 5),
  ('route4', 6),
  ('route24', 7),
  ('route25', 8),
  ('route5', 9),
  ('route6', 10),
  ('route11', 11),
  ('diglett_cave', 12),
  ('route9', 13),
  ('rock_tunnel', 14),
  ('route10', 15),
  ('power_plant', 16),
  ('route8', 17),
  ('pokemon_tower', 18),
  ('route12', 19),
  ('route13', 20),
  ('seafoam_islands', 21),
  ('mansion', 22),
  ('route23', 23),
  ('victory_road', 24),
  ('cerulean_cave', 25),
  ('route7', 26),
  ('route14', 27),
  ('route15', 28),
  ('route16', 29),
  ('route17', 30),
  ('route18', 31),
  ('route19', 32),
  ('route20', 33),
  ('route21', 34)
ON CONFLICT (map_id) DO UPDATE SET sort_order = EXCLUDED.sort_order;

INSERT INTO public.system_config (key, value)
VALUES ('db_version', '20261228160000'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();
