-- Migration: 20261227140000_economy_balance_and_day7_choices.sqlite.sql
-- Description: SQLite parity for economy balance pass (destinyknot in war_shop_catalog, Day 7 note).

INSERT OR REPLACE INTO war_shop_catalog (item_id, war_price, unlock_lv)
VALUES ('destinyknot', 250, 15);

INSERT OR REPLACE INTO system_config (key, value)
VALUES ('db_version', '"20261227140000"');
