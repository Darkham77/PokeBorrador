-- Migration: 20261227000000_permanent_fishing_rods_and_mounts.sqlite.sql
-- Description: SQLite companion migrating consumable fishing rods to permanent kantoProgress.keyItems,
--              backfilling equippedLandMount and equippedFishingRod, removing fishingRodSecs/fishingRodType,
--              and cleaning retired fishingrod* entries in market_listings, trade_offers, and claim_queue.

UPDATE game_saves
SET save_data = json_set(
  json_remove(save_data, '$.fishingRodSecs', '$.fishingRodType', '$.inventory.fishingrod', '$.inventory.fishingrodgood', '$.inventory.fishingrodsuper'),
  '$.kantoProgress',
  json_set(
    CASE
      WHEN json_type(game_saves.save_data, '$.kantoProgress') = 'object' THEN json(json_extract(game_saves.save_data, '$.kantoProgress'))
      ELSE json('{"hms":[],"keyItems":[],"storyFlags":[],"completedQuests":[],"activeQuests":[]}')
    END,
    '$.keyItems',
    json((
      SELECT json_group_array(val) FROM (
        SELECT value AS val FROM json_each(
          CASE
            WHEN json_type(game_saves.save_data, '$.kantoProgress.keyItems') = 'array'
              THEN json_extract(game_saves.save_data, '$.kantoProgress.keyItems')
            ELSE '[]'
          END
        )
        UNION
        SELECT 'fishing_rod' WHERE COALESCE(json_extract(game_saves.save_data, '$.inventory.fishingrod'), 0) > 0
        UNION
        SELECT 'good_rod' WHERE COALESCE(json_extract(game_saves.save_data, '$.inventory.fishingrodgood'), 0) > 0
        UNION
        SELECT 'super_rod' WHERE COALESCE(json_extract(game_saves.save_data, '$.inventory.fishingrodsuper'), 0) > 0
      )
    ))
  ),
  '$.equippedLandMount',
  CASE
    WHEN json_extract(save_data, '$.equippedLandMount') IN ('walk', 'bike') THEN json_extract(save_data, '$.equippedLandMount')
    WHEN COALESCE(json_extract(save_data, '$.inventory.bicycle'), 0) > 0 THEN 'bike'
    WHEN EXISTS (
      SELECT 1 FROM json_each(
        CASE
          WHEN json_type(game_saves.save_data, '$.kantoProgress.hms') = 'array'
            THEN json_extract(game_saves.save_data, '$.kantoProgress.hms')
          ELSE '[]'
        END
      )
      WHERE value = 'bicycle'
    ) THEN 'bike'
    ELSE 'walk'
  END,
  '$.equippedFishingRod',
  CASE
    WHEN json_extract(save_data, '$.equippedFishingRod') IN ('old', 'good', 'super') THEN json_extract(save_data, '$.equippedFishingRod')
    WHEN COALESCE(json_extract(save_data, '$.inventory.fishingrodsuper'), 0) > 0 THEN 'super'
    WHEN EXISTS (
      SELECT 1 FROM json_each(
        CASE
          WHEN json_type(game_saves.save_data, '$.kantoProgress.keyItems') = 'array'
            THEN json_extract(game_saves.save_data, '$.kantoProgress.keyItems')
          ELSE '[]'
        END
      )
      WHERE value = 'super_rod'
    ) THEN 'super'
    WHEN COALESCE(json_extract(save_data, '$.inventory.fishingrodgood'), 0) > 0 THEN 'good'
    WHEN EXISTS (
      SELECT 1 FROM json_each(
        CASE
          WHEN json_type(game_saves.save_data, '$.kantoProgress.keyItems') = 'array'
            THEN json_extract(game_saves.save_data, '$.kantoProgress.keyItems')
          ELSE '[]'
        END
      )
      WHERE value = 'good_rod'
    ) THEN 'good'
    WHEN COALESCE(json_extract(save_data, '$.inventory.fishingrod'), 0) > 0 THEN 'old'
    WHEN EXISTS (
      SELECT 1 FROM json_each(
        CASE
          WHEN json_type(game_saves.save_data, '$.kantoProgress.keyItems') = 'array'
            THEN json_extract(game_saves.save_data, '$.kantoProgress.keyItems')
          ELSE '[]'
        END
      )
      WHERE value = 'fishing_rod'
    ) THEN 'old'
    ELSE NULL
  END
),
updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
last_save_id = lower(hex(randomblob(16)))
WHERE save_data IS NOT NULL AND json_valid(save_data) AND json_type(save_data) = 'object';

DELETE FROM market_listings
WHERE listing_type = 'item'
  AND json_valid(data)
  AND (json_extract(data, '$.itemId') IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
       OR json_extract(data, '$.id') IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
       OR json_extract(data, '$.name') IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper'));

DELETE FROM trade_offers
WHERE (COALESCE(offer_items, '') GLOB '*fishingrod*' OR COALESCE(request_items, '') GLOB '*fishingrod*')
  AND json(json_remove(
    CASE WHEN json_valid(offer_items) AND json_type(offer_items) = 'object' THEN offer_items ELSE '{}' END,
    '$.fishingrod', '$.fishingrodgood', '$.fishingrodsuper'
  )) = '{}'
  AND json(json_remove(
    CASE WHEN json_valid(request_items) AND json_type(request_items) = 'object' THEN request_items ELSE '{}' END,
    '$.fishingrod', '$.fishingrodgood', '$.fishingrodsuper'
  )) = '{}'
  AND offer_pokemon IS NULL
  AND request_pokemon IS NULL
  AND COALESCE(offer_money, 0) = 0
  AND COALESCE(request_money, 0) = 0;

UPDATE trade_offers
SET offer_items = json_remove(
      CASE WHEN json_valid(offer_items) AND json_type(offer_items) = 'object' THEN offer_items ELSE '{}' END,
      '$.fishingrod', '$.fishingrodgood', '$.fishingrodsuper'
    ),
    request_items = json_remove(
      CASE WHEN json_valid(request_items) AND json_type(request_items) = 'object' THEN request_items ELSE '{}' END,
      '$.fishingrod', '$.fishingrodgood', '$.fishingrodsuper'
    ),
    updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
WHERE COALESCE(offer_items, '') GLOB '*fishingrod*' OR COALESCE(request_items, '') GLOB '*fishingrod*';

DELETE FROM claim_queue
WHERE json_valid(asset_data)
  AND (json_extract(asset_data, '$.itemId') IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
       OR json_extract(asset_data, '$.id') IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
       OR json_extract(asset_data, '$.name') IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
       OR json_extract(asset_data, '$.data.itemId') IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
       OR json_extract(asset_data, '$.data.id') IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper')
       OR json_extract(asset_data, '$.data.name') IN ('fishingrod', 'fishingrodgood', 'fishingrodsuper'));

INSERT OR REPLACE INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261227000000', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));
