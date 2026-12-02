-- SQLite companion for 20261201220300_unwrap_stringified_save_arrays
-- Unwrap double-serialized JSON array strings in game_saves.save_data (team, box, eggs, daycareWarehouse)
-- produced by legacy coalesce(subquery) under modern SQLite JSON subtype rules (Node.js 26+ node:sqlite).

UPDATE game_saves
SET save_data = json_set(save_data, '$.team', json(json_extract(save_data, '$.team')))
WHERE save_data IS NOT NULL
  AND json_valid(save_data)
  AND json_type(save_data, '$.team') = 'text'
  AND json_valid(json_extract(save_data, '$.team'))
  AND json_type(json_extract(save_data, '$.team')) = 'array';

UPDATE game_saves
SET save_data = json_set(save_data, '$.box', json(json_extract(save_data, '$.box')))
WHERE save_data IS NOT NULL
  AND json_valid(save_data)
  AND json_type(save_data, '$.box') = 'text'
  AND json_valid(json_extract(save_data, '$.box'))
  AND json_type(json_extract(save_data, '$.box')) = 'array';

UPDATE game_saves
SET save_data = json_set(save_data, '$.eggs', json(json_extract(save_data, '$.eggs')))
WHERE save_data IS NOT NULL
  AND json_valid(save_data)
  AND json_type(save_data, '$.eggs') = 'text'
  AND json_valid(json_extract(save_data, '$.eggs'))
  AND json_type(json_extract(save_data, '$.eggs')) = 'array';

UPDATE game_saves
SET save_data = json_set(save_data, '$.daycareWarehouse', json(json_extract(save_data, '$.daycareWarehouse')))
WHERE save_data IS NOT NULL
  AND json_valid(save_data)
  AND json_type(save_data, '$.daycareWarehouse') = 'text'
  AND json_valid(json_extract(save_data, '$.daycareWarehouse'))
  AND json_type(json_extract(save_data, '$.daycareWarehouse')) = 'array';

INSERT INTO system_config (key, value, updated_at)
VALUES ('db_version', '20261201220300', strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;
