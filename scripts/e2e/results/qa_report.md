# QA Multiplayer Bot Report

- **App URL:** http://localhost:5173
- **Supabase Local URL:** http://localhost:8020
- **Total Duration:** 225.0s
- **Steps:** 54 PASS / 0 FAIL (54 total)
- **Unique Findings:** 3

## Steps

| Bot     | Step                   | Status | Duration | Detail                                                            |
| :------ | :--------------------- | :----: | -------: | :---------------------------------------------------------------- |
| `poder` | `login`                |  PASS  |  12606ms | Logged in as rodri@gmail.com (broken imgs: 0)                     |
| `union` | `login`                |  PASS  |  12719ms | Logged in as cacacaca@hotmail.com (broken imgs: 0)                |
| `union` | `menu:bag`             |  PASS  |   4988ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:bag`             |  PASS  |   5435ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:team`            |  PASS  |   4928ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:team`            |  PASS  |   5095ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:box`             |  PASS  |   4769ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:box`             |  PASS  |   4785ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:pokedex`         |  PASS  |   5337ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:pokedex`         |  PASS  |   4858ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:daycare`         |  PASS  |   4807ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:daycare`         |  PASS  |   4822ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:shop`            |  PASS  |   5059ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:shop`            |  PASS  |   5043ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:market`          |  PASS  |   5186ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:market`          |  PASS  |   5832ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:gyms`            |  PASS  |   4837ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:gyms`            |  PASS  |   4743ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:social`          |  PASS  |   4745ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:social`          |  PASS  |   4775ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:arena`           |  PASS  |   4805ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:arena`           |  PASS  |   4799ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:war`             |  PASS  |   4733ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:war`             |  PASS  |   4721ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:library`         |  PASS  |   4768ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:library`         |  PASS  |   4783ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:profile`         |  PASS  |   4776ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:profile`         |  PASS  |   4791ms | Opened cleanly, 0 broken images                                   |
| `union` | `menu:settings`        |  PASS  |   4713ms | Opened cleanly, 0 broken images                                   |
| `poder` | `menu:settings`        |  PASS  |   4704ms | Opened cleanly, 0 broken images                                   |
| `union` | `deep:library_economy` |  PASS  |   7105ms | Visited 18/18 Library tabs (broken imgs: 0)                       |
| `poder` | `deep:library_economy` |  PASS  |   7149ms | Visited 18/18 Library tabs (broken imgs: 0)                       |
| `union` | `deep:market_all_tabs` |  PASS  |   8267ms | Visited 3/3 Market/GTS tabs (broken imgs: 0)                      |
| `poder` | `deep:market_all_tabs` |  PASS  |   7744ms | Visited 3/3 Market/GTS tabs (broken imgs: 0)                      |
| `poder` | `deep:bag_key_items`   |  PASS  |   7569ms | Bag materials & key items tabs verified                           |
| `union` | `deep:bag_key_items`   |  PASS  |   8094ms | Bag materials & key items tabs verified                           |
| `poder` | `deep:arena_all_tabs`  |  PASS  |   8025ms | Visited 4/4 Arena tabs (broken imgs: 0)                           |
| `union` | `deep:arena_all_tabs`  |  PASS  |   8054ms | Visited 4/4 Arena tabs (broken imgs: 0)                           |
| `poder` | `deep:war_overview`    |  PASS  |   7056ms | War modal overview verified                                       |
| `union` | `deep:war_overview`    |  PASS  |   7075ms | War modal overview verified                                       |
| `poder` | `deep:daycare_tabs`    |  PASS  |   6882ms | Daycare missions tab verified                                     |
| `union` | `deep:daycare_tabs`    |  PASS  |   6909ms | Daycare missions tab verified                                     |
| `poder` | `deep:quests_hud`      |  PASS  |   3234ms | Story HUD: ok, Daily HUD: ok, Modal: no (broken imgs: 0)          |
| `union` | `deep:quests_hud`      |  PASS  |   3254ms | Story HUD: ok, Daily HUD: ok, Modal: no (broken imgs: 0)          |
| `poder` | `deep:route_spawns`    |  PASS  |   8977ms | Route env & spawns verified (rod tabs visited: 0, broken imgs: 0) |
| `poder` | `play:city_gym_check`  |  PASS  |      6ms | No gym building at current node (skipped cleanly)                 |
| `union` | `deep:route_spawns`    |  PASS  |   8939ms | Route env & spawns verified (rod tabs visited: 0, broken imgs: 0) |
| `union` | `play:city_gym_check`  |  PASS  |   3484ms | Gym modal inspected from map (broken imgs: 0)                     |
| `union` | `play:gym_challenge`   |  PASS  |  36704ms | Gyms: 1/1 won, last=WIN, 3 turn(s) (broken imgs: 0)               |
| `poder` | `play:gym_challenge`   |  PASS  |  44849ms | Gyms: 0/1 won, last=LOSS, 10 turn(s) (broken imgs: 0)             |
| `union` | `play:wild_battle`     |  PASS  |  22482ms | Wild battle ENDED in 1 turn(s) (broken imgs: 0)                   |
| `union` | `mobile_viewport`      |  PASS  |    239ms | Captured 390x844 mobile HUD                                       |
| `poder` | `play:wild_battle`     |  PASS  |  41246ms | Wild battle ENDED in 15 turn(s) (broken imgs: 0)                  |
| `poder` | `mobile_viewport`      |  PASS  |    238ms | Captured 390x844 mobile HUD                                       |

## Findings (Deduplicated)

- **[console_error]** (`poder` @ `login`, ×2): Failed to load resource: net::ERR_NAME_NOT_RESOLVED
- **[http_error]** (`poder` @ `login`, ×2): 403 http://localhost:8020/rest/v1/
- **[console_error]** (`poder` @ `login`, ×2): Failed to load resource: the server responded with a status of 403 (Forbidden)

## Screenshots

- `poder` (desktop) — **map_home**: `poder_desktop_map_home.png`
- `union` (desktop) — **map_home**: `union_desktop_map_home.png`
- `poder` (desktop) — **bag**: `poder_desktop_bag.png`
- `union` (desktop) — **bag**: `union_desktop_bag.png`
- `union` (desktop) — **team**: `union_desktop_team.png`
- `poder` (desktop) — **team**: `poder_desktop_team.png`
- `union` (desktop) — **box**: `union_desktop_box.png`
- `poder` (desktop) — **box**: `poder_desktop_box.png`
- `union` (desktop) — **pokedex**: `union_desktop_pokedex.png`
- `poder` (desktop) — **pokedex**: `poder_desktop_pokedex.png`
- `union` (desktop) — **daycare**: `union_desktop_daycare.png`
- `poder` (desktop) — **daycare**: `poder_desktop_daycare.png`
- `union` (desktop) — **shop**: `union_desktop_shop.png`
- `poder` (desktop) — **shop**: `poder_desktop_shop.png`
- `union` (desktop) — **market**: `union_desktop_market.png`
- `poder` (desktop) — **market**: `poder_desktop_market.png`
- `union` (desktop) — **gyms**: `union_desktop_gyms.png`
- `poder` (desktop) — **gyms**: `poder_desktop_gyms.png`
- `union` (desktop) — **social**: `union_desktop_social.png`
- `poder` (desktop) — **social**: `poder_desktop_social.png`
- `union` (desktop) — **arena**: `union_desktop_arena.png`
- `poder` (desktop) — **arena**: `poder_desktop_arena.png`
- `union` (desktop) — **war**: `union_desktop_war.png`
- `poder` (desktop) — **war**: `poder_desktop_war.png`
- `union` (desktop) — **library**: `union_desktop_library.png`
- `poder` (desktop) — **library**: `poder_desktop_library.png`
- `union` (desktop) — **profile**: `union_desktop_profile.png`
- `poder` (desktop) — **profile**: `poder_desktop_profile.png`
- `union` (desktop) — **settings**: `union_desktop_settings.png`
- `poder` (desktop) — **settings**: `poder_desktop_settings.png`
- `union` (desktop) — **library_economy**: `union_desktop_library_economy.png`
- `poder` (desktop) — **library_economy**: `poder_desktop_library_economy.png`
- `union` (desktop) — **market_tabs**: `union_desktop_market_tabs.png`
- `poder` (desktop) — **market_tabs**: `poder_desktop_market_tabs.png`
- `poder` (desktop) — **bag_key_items**: `poder_desktop_bag_key_items.png`
- `union` (desktop) — **bag_key_items**: `union_desktop_bag_key_items.png`
- `poder` (desktop) — **arena_casual**: `poder_desktop_arena_casual.png`
- `union` (desktop) — **arena_casual**: `union_desktop_arena_casual.png`
- `poder` (desktop) — **arena_defense**: `poder_desktop_arena_defense.png`
- `union` (desktop) — **arena_defense**: `union_desktop_arena_defense.png`
- `poder` (desktop) — **war_overview**: `poder_desktop_war_overview.png`
- `union` (desktop) — **war_overview**: `union_desktop_war_overview.png`
- `poder` (desktop) — **daycare_missions**: `poder_desktop_daycare_missions.png`
- `union` (desktop) — **daycare_missions**: `union_desktop_daycare_missions.png`
- `poder` (desktop) — **quest_log**: `poder_desktop_quest_log.png`
- `poder` (desktop) — **daily_quests**: `poder_desktop_daily_quests.png`
- `union` (desktop) — **quest_log**: `union_desktop_quest_log.png`
- `poder` (desktop) — **route_env_dropdown**: `poder_desktop_route_env_dropdown.png`
- `union` (desktop) — **daily_quests**: `union_desktop_daily_quests.png`
- `union` (desktop) — **route_env_dropdown**: `union_desktop_route_env_dropdown.png`
- `poder` (desktop) — **route_spawns**: `poder_desktop_route_spawns.png`
- `union` (desktop) — **route_spawns**: `union_desktop_route_spawns.png`
- `union` (desktop) — **city_gym_modal**: `union_desktop_city_gym_modal.png`
- `poder` (desktop) — **gym_battle_turn1**: `poder_desktop_gym_battle_turn1.png`
- `union` (desktop) — **gym_battle_turn1**: `union_desktop_gym_battle_turn1.png`
- `union` (desktop) — **gym_battle_end**: `union_desktop_gym_battle_end.png`
- `poder` (desktop) — **gym_battle_end**: `poder_desktop_gym_battle_end.png`
- `union` (desktop) — **battle_turn1**: `union_desktop_battle_turn1.png`
- `poder` (desktop) — **battle_turn1**: `poder_desktop_battle_turn1.png`
- `union` (mobile) — **map_mobile**: `union_mobile_map_mobile.png`
- `poder` (mobile) — **map_mobile**: `poder_mobile_map_mobile.png`
