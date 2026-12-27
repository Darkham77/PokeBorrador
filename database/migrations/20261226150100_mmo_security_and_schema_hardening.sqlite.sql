-- Migration: 20261226150100_mmo_security_and_schema_hardening.sqlite.sql
-- Description: SQLite companion for Corte A1 — updated_at on market_listings/trade_offers,
--              guardian_captures PK (user_id, spawn_id), events_config guerra_facciones_mensual schedule,
--              and safe vigor normalization across game_saves team/box.

-- 1. Add updated_at columns to market_listings and trade_offers
ALTER TABLE market_listings ADD COLUMN updated_at TEXT;
ALTER TABLE trade_offers ADD COLUMN updated_at TEXT;

-- 2. Align guerra_facciones_mensual schedule & warPointsMult in SQLite (parity with PG)
UPDATE events_config
SET
  schedule = '{"type":"weekly","days":[4,5],"startHour":0,"endHour":23.99}',
  config = json_set(COALESCE(NULLIF(config, ''), '{}'), '$.warPointsMult', 2),
  updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE id = 'guerra_facciones_mensual';

-- 3. Recreate guardian_captures with PRIMARY KEY (user_id, spawn_id)
CREATE TABLE IF NOT EXISTS guardian_captures_new (
  capture_date TEXT,
  map_id TEXT,
  user_id TEXT,
  winner_faction TEXT,
  pts_awarded INTEGER DEFAULT 150,
  spawn_id TEXT NOT NULL,
  captured_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  PRIMARY KEY (user_id, spawn_id)
);

INSERT OR IGNORE INTO guardian_captures_new (
  capture_date, map_id, user_id, winner_faction, pts_awarded, spawn_id, captured_at
)
SELECT
  capture_date,
  map_id,
  user_id,
  winner_faction,
  pts_awarded,
  COALESCE(NULLIF(TRIM(spawn_id), ''), capture_date || '#' || map_id || '#' || rowid),
  captured_at
FROM guardian_captures;

DROP TABLE guardian_captures;
ALTER TABLE guardian_captures_new RENAME TO guardian_captures;

-- 4. Normalize vigor/maxVigor <= 6 in SQLite game_saves (flat json subtype-preserving UPDATE)
UPDATE game_saves
SET save_data = json_set(
  save_data,
  '$.team',
  json((
    SELECT COALESCE(json_group_array(
      CASE
        WHEN json_type(value) = 'object' AND json_extract(value, '$.id') IS NOT NULL THEN
          CASE
            WHEN EXISTS (SELECT 1 FROM non_breeding_species WHERE species_id = json_extract(value, '$.id')) THEN
              json_set(value, '$.maxVigor', 0, '$.vigor', 0)
            ELSE
              json_set(
                value,
                '$.maxVigor',
                CASE
                  WHEN json_type(value, '$.maxVigor') IN ('integer', 'real') AND CAST(json_extract(value, '$.maxVigor') AS INTEGER) > 0
                    THEN MIN(6, CAST(json_extract(value, '$.maxVigor') AS INTEGER))
                  WHEN json_extract(value, '$.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
                  ELSE 6
                END,
                '$.vigor',
                MIN(
                  CASE
                    WHEN json_type(value, '$.maxVigor') IN ('integer', 'real') AND CAST(json_extract(value, '$.maxVigor') AS INTEGER) > 0
                      THEN MIN(6, CAST(json_extract(value, '$.maxVigor') AS INTEGER))
                    WHEN json_extract(value, '$.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
                    ELSE 6
                  END,
                  MAX(0, COALESCE(CAST(json_extract(value, '$.vigor') AS INTEGER), 6))
                )
              )
          END
        ELSE value
      END
    ), '[]')
    FROM json_each(save_data, '$.team')
  ))
)
WHERE save_data IS NOT NULL AND json_valid(save_data) AND json_type(save_data, '$.team') = 'array';

UPDATE game_saves
SET save_data = json_set(
  save_data,
  '$.box',
  json((
    SELECT COALESCE(json_group_array(
      CASE
        WHEN json_type(value) = 'object' AND json_extract(value, '$.id') IS NOT NULL THEN
          CASE
            WHEN EXISTS (SELECT 1 FROM non_breeding_species WHERE species_id = json_extract(value, '$.id')) THEN
              json_set(value, '$.maxVigor', 0, '$.vigor', 0)
            ELSE
              json_set(
                value,
                '$.maxVigor',
                CASE
                  WHEN json_type(value, '$.maxVigor') IN ('integer', 'real') AND CAST(json_extract(value, '$.maxVigor') AS INTEGER) > 0
                    THEN MIN(6, CAST(json_extract(value, '$.maxVigor') AS INTEGER))
                  WHEN json_extract(value, '$.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
                  ELSE 6
                END,
                '$.vigor',
                MIN(
                  CASE
                    WHEN json_type(value, '$.maxVigor') IN ('integer', 'real') AND CAST(json_extract(value, '$.maxVigor') AS INTEGER) > 0
                      THEN MIN(6, CAST(json_extract(value, '$.maxVigor') AS INTEGER))
                    WHEN json_extract(value, '$.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
                    ELSE 6
                  END,
                  MAX(0, COALESCE(CAST(json_extract(value, '$.vigor') AS INTEGER), 6))
                )
              )
          END
        ELSE value
      END
    ), '[]')
    FROM json_each(save_data, '$.box')
  ))
)
WHERE save_data IS NOT NULL AND json_valid(save_data) AND json_type(save_data, '$.box') = 'array';

UPDATE game_saves
SET save_data = json_set(
  save_data,
  '$.daycareWarehouse',
  json((
    SELECT COALESCE(json_group_array(
      CASE
        WHEN json_type(value) = 'object' AND json_extract(value, '$.id') IS NOT NULL THEN
          CASE
            WHEN EXISTS (SELECT 1 FROM non_breeding_species WHERE species_id = json_extract(value, '$.id')) THEN
              json_set(value, '$.maxVigor', 0, '$.vigor', 0)
            ELSE
              json_set(
                value,
                '$.maxVigor',
                CASE
                  WHEN json_type(value, '$.maxVigor') IN ('integer', 'real') AND CAST(json_extract(value, '$.maxVigor') AS INTEGER) > 0
                    THEN MIN(6, CAST(json_extract(value, '$.maxVigor') AS INTEGER))
                  WHEN json_extract(value, '$.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
                  ELSE 6
                END,
                '$.vigor',
                MIN(
                  CASE
                    WHEN json_type(value, '$.maxVigor') IN ('integer', 'real') AND CAST(json_extract(value, '$.maxVigor') AS INTEGER) > 0
                      THEN MIN(6, CAST(json_extract(value, '$.maxVigor') AS INTEGER))
                    WHEN json_extract(value, '$.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
                    ELSE 6
                  END,
                  MAX(0, COALESCE(CAST(json_extract(value, '$.vigor') AS INTEGER), 6))
                )
              )
          END
        ELSE value
      END
    ), '[]')
    FROM json_each(save_data, '$.daycareWarehouse')
  ))
)
WHERE save_data IS NOT NULL AND json_valid(save_data) AND json_type(save_data, '$.daycareWarehouse') = 'array';

UPDATE claim_queue
SET asset_data = json_set(
  asset_data,
  '$.data',
  CASE
    WHEN EXISTS (SELECT 1 FROM non_breeding_species WHERE species_id = json_extract(asset_data, '$.data.id')) THEN
      json_set(json_extract(asset_data, '$.data'), '$.maxVigor', 0, '$.vigor', 0)
    ELSE
      json_set(
        json_extract(asset_data, '$.data'),
        '$.maxVigor',
        CASE
          WHEN json_type(asset_data, '$.data.maxVigor') IN ('integer', 'real') AND CAST(json_extract(asset_data, '$.data.maxVigor') AS INTEGER) > 0
            THEN MIN(6, CAST(json_extract(asset_data, '$.data.maxVigor') AS INTEGER))
          WHEN json_extract(asset_data, '$.data.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
          ELSE 6
        END,
        '$.vigor',
        MIN(
          CASE
            WHEN json_type(asset_data, '$.data.maxVigor') IN ('integer', 'real') AND CAST(json_extract(asset_data, '$.data.maxVigor') AS INTEGER) > 0
              THEN MIN(6, CAST(json_extract(asset_data, '$.data.maxVigor') AS INTEGER))
            WHEN json_extract(asset_data, '$.data.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
            ELSE 6
          END,
          MAX(0, COALESCE(CAST(json_extract(asset_data, '$.data.vigor') AS INTEGER), 6))
        )
      )
  END
)
WHERE asset_data IS NOT NULL AND json_valid(asset_data) AND json_extract(asset_data, '$.type') = 'pokemon' AND json_type(asset_data, '$.data') = 'object';

UPDATE market_listings
SET data = CASE
  WHEN EXISTS (SELECT 1 FROM non_breeding_species WHERE species_id = json_extract(data, '$.id')) THEN
    json_set(data, '$.maxVigor', 0, '$.vigor', 0)
  ELSE
    json_set(
      data,
      '$.maxVigor',
      CASE
        WHEN json_type(data, '$.maxVigor') IN ('integer', 'real') AND CAST(json_extract(data, '$.maxVigor') AS INTEGER) > 0
          THEN MIN(6, CAST(json_extract(data, '$.maxVigor') AS INTEGER))
        WHEN json_extract(data, '$.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
        ELSE 6
      END,
      '$.vigor',
      MIN(
        CASE
          WHEN json_type(data, '$.maxVigor') IN ('integer', 'real') AND CAST(json_extract(data, '$.maxVigor') AS INTEGER) > 0
            THEN MIN(6, CAST(json_extract(data, '$.maxVigor') AS INTEGER))
          WHEN json_extract(data, '$.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
          ELSE 6
        END,
        MAX(0, COALESCE(CAST(json_extract(data, '$.vigor') AS INTEGER), 6))
      )
    )
END
WHERE listing_type = 'pokemon' AND data IS NOT NULL AND json_valid(data) AND json_type(data) = 'object' AND json_extract(data, '$.id') IS NOT NULL;

UPDATE trade_offers
SET offer_pokemon = CASE
  WHEN EXISTS (SELECT 1 FROM non_breeding_species WHERE species_id = json_extract(offer_pokemon, '$.id')) THEN
    json_set(offer_pokemon, '$.maxVigor', 0, '$.vigor', 0)
  ELSE
    json_set(
      offer_pokemon,
      '$.maxVigor',
      CASE
        WHEN json_type(offer_pokemon, '$.maxVigor') IN ('integer', 'real') AND CAST(json_extract(offer_pokemon, '$.maxVigor') AS INTEGER) > 0
          THEN MIN(6, CAST(json_extract(offer_pokemon, '$.maxVigor') AS INTEGER))
        WHEN json_extract(offer_pokemon, '$.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
        ELSE 6
      END,
      '$.vigor',
      MIN(
        CASE
          WHEN json_type(offer_pokemon, '$.maxVigor') IN ('integer', 'real') AND CAST(json_extract(offer_pokemon, '$.maxVigor') AS INTEGER) > 0
            THEN MIN(6, CAST(json_extract(offer_pokemon, '$.maxVigor') AS INTEGER))
          WHEN json_extract(offer_pokemon, '$.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
          ELSE 6
        END,
        MAX(0, COALESCE(CAST(json_extract(offer_pokemon, '$.vigor') AS INTEGER), 6))
      )
    )
END
WHERE offer_pokemon IS NOT NULL AND json_valid(offer_pokemon) AND json_type(offer_pokemon) = 'object' AND json_extract(offer_pokemon, '$.id') IS NOT NULL;

UPDATE trade_offers
SET request_pokemon = CASE
  WHEN EXISTS (SELECT 1 FROM non_breeding_species WHERE species_id = json_extract(request_pokemon, '$.id')) THEN
    json_set(request_pokemon, '$.maxVigor', 0, '$.vigor', 0)
  ELSE
    json_set(
      request_pokemon,
      '$.maxVigor',
      CASE
        WHEN json_type(request_pokemon, '$.maxVigor') IN ('integer', 'real') AND CAST(json_extract(request_pokemon, '$.maxVigor') AS INTEGER) > 0
          THEN MIN(6, CAST(json_extract(request_pokemon, '$.maxVigor') AS INTEGER))
        WHEN json_extract(request_pokemon, '$.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
        ELSE 6
      END,
      '$.vigor',
      MIN(
        CASE
          WHEN json_type(request_pokemon, '$.maxVigor') IN ('integer', 'real') AND CAST(json_extract(request_pokemon, '$.maxVigor') AS INTEGER) > 0
            THEN MIN(6, CAST(json_extract(request_pokemon, '$.maxVigor') AS INTEGER))
          WHEN json_extract(request_pokemon, '$.obtainedMethod') IN ('egg', 'daycare', 'breeding') THEN 3
          ELSE 6
        END,
        MAX(0, COALESCE(CAST(json_extract(request_pokemon, '$.vigor') AS INTEGER), 6))
      )
    )
END
WHERE request_pokemon IS NOT NULL AND json_valid(request_pokemon) AND json_type(request_pokemon) = 'object' AND json_extract(request_pokemon, '$.id') IS NOT NULL;

-- 5. Bump monotonic DB version
INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261226150100', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
