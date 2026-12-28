-- Migration: 20261228160000_territory_eligible_maps_complete.sqlite.sql
-- Description: SQLite companion matching PostgreSQL 1:1 (all 35 Kanto war territory maps).

INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route1', 0);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route2', 1);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('forest', 2);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route22', 3);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route3', 4);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('mt_moon', 5);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route4', 6);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route24', 7);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route25', 8);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route5', 9);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route6', 10);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route11', 11);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('diglett_cave', 12);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route9', 13);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('rock_tunnel', 14);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route10', 15);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('power_plant', 16);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route8', 17);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('pokemon_tower', 18);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route12', 19);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route13', 20);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('seafoam_islands', 21);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('mansion', 22);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route23', 23);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('victory_road', 24);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('cerulean_cave', 25);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route7', 26);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route14', 27);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route15', 28);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route16', 29);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route17', 30);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route18', 31);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route19', 32);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route20', 33);
INSERT OR REPLACE INTO territory_eligible_maps (map_id, sort_order) VALUES ('route21', 34);

INSERT OR REPLACE INTO system_config (key, value)
VALUES ('db_version', '"20261228160000"');
