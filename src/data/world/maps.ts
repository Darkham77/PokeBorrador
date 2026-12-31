import type { MapLocation } from '@/types/pokemon/encounters';

import { requireMapRouteId, type MapRouteId } from './map-assets.ts';
import { ROUTE_TRAINER_CHANCES } from './routeTrainerChances.ts';

const RAW_FIRE_RED_MAPS: MapLocation[] = [
  {
    id: 'route1',
    name: 'Ruta 1',
    icon: '🌾',
    badges: 0,
    desc: 'Pueblo Paleta - Ciudad Verde.',
    isPlains: true,
    wild: {
      morning: ['pidgey', 'rattata'],
      day: ['pidgey', 'rattata'],
      dusk: ['rattata', 'pidgey'],
      night: ['rattata', 'pidgey']
    },
    rates: {
      morning: [50, 50],
      day: [50, 50],
      dusk: [70, 30],
      night: [90, 10]
    },
    lv: [2, 5],
    weather: {
      coldwave: {
        visitors: {
          jynx: 50,
          cloyster: 50
        }
      },
      rain: {
        visitors: {
          slowpoke: 50,
          oddish: 50
        },
        exclusive: {
        }
      },
      sun: {
        visitors: {
          growlithe: 40,
          vulpix: 40
        }
      },
      snow: {
        visitors: {
          dewgong: 80
        }
      },
      fog: {
        visitors: {
          gastly: 100
        }
      },
      wind: {
        visitors: {
          pidgeotto: 80,
          butterfree: 20
        }
      },
      thunderstorm: {
        visitors: {
          pikachu: 100
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'route2',
    name: 'Ruta 2',
    icon: '🌿',
    badges: 0,
    desc: 'Ciudad Verde - Ciudad Plateada.',
    isForest: true,
    wild: {
      morning: ['pidgey', 'rattata', 'caterpie', 'weedle'],
      day: ['pidgey', 'rattata', 'caterpie', 'weedle'],
      dusk: ['rattata', 'zubat', 'nidoranf'],
      night: ['rattata', 'zubat', 'nidoranm']
    },
    rates: {
      morning: [40, 40, 10, 10],
      day: [40, 40, 10, 10],
      dusk: [40, 40, 20],
      night: [40, 40, 20]
    },
    lv: [3, 5],
    weather: {
      rain: {
        visitors: {
          slowpoke: 50,
          bellsprout: 50
        },
        exclusive: {
        }
      },
      sun: {
        visitors: {
        },
        exclusive: {
          bellsprout: 100
        }
      },
      fog: {
        visitors: {
          abra: 100
        }
      },
      mist: {
        visitors: {
          oddish: 50,
          bellsprout: 50
        }
      },
      wind: {
        visitors: {
          spearow: 100
        }
      },
      heatwave: {
        visitors: {
          exeggutor: 100
        }
      },
      heavy_rain: {
        visitors: {
          slowpoke: 50,
          slowbro: 50
        },
        exclusive: {
        }
      },
      thunderstorm: {
        visitors: {
          pikachu: 100
        },
        exclusive: {
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 60,
          tangela: 40
        }
      },
      strong_winds: {
        visitors: {
          pidgeotto: 50,
          fearow: 50
        }
      },
      storm: {
        visitors: {
          pikachu: 60,
          magnemite: 40
        },
        exclusive: {
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'forest',
    name: 'Bosque Viridian',
    icon: '🌲',
    badges: 0,
    desc: 'Hogar de bichos y el raro Pikachu.',
    isForest: true,
    wild: {
      morning: ['caterpie', 'metapod', 'weedle', 'kakuna', 'pikachu', 'nidoranf', 'nidoranm'],
      day: ['caterpie', 'metapod', 'weedle', 'kakuna', 'pikachu', 'nidoranf', 'nidoranm'],
      dusk: ['weedle', 'kakuna', 'pikachu', 'metapod'],
      night: ['zubat', 'pikachu', 'weedle', 'kakuna']
    },
    rates: {
      morning: [30, 10, 30, 10, 10, 5, 5],
      day: [30, 10, 30, 10, 10, 5, 5],
      dusk: [40, 30, 20, 10],
      night: [50, 20, 20, 10]
    },
    lv: [3, 6],
    weather: {
      rain: {
        visitors: {
          scyther: 20,
          paras: 80
        },
        exclusive: {
        }
      },
      storm: {
        visitors: {
          voltorb: 90
        },
        exclusive: {
          raichu: 10
        }
      },
      fog: {
        visitors: {
          venonat: 70,
          gastly: 30
        }
      },
      mist: {
        visitors: {
          pinsir: 10,
          venomoth: 90
        }
      },
      heavy_rain: {
        visitors: {
          scyther: 50,
          pinsir: 50
        },
        exclusive: {
        }
      },
      thunderstorm: {
        visitors: {
          electabuzz: 100
        },
        exclusive: {
        }
      },
      sun: {
        visitors: {
          growlithe: 50,
          vulpix: 50
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 60,
          tangela: 40
        }
      },
      heatwave: {
        visitors: {
          magmar: 50,
          rapidash: 50
        }
      },
      wind: {
        visitors: {
          pidgey: 50,
          spearow: 50
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        exclusive: {
        }
      },
      snow: {
        visitors: {
          jynx: 100
        }
      },
      hail: {
        visitors: {
          jynx: 100
        },
        exclusive: {
        }
      },
      blizzard: {
        visitors: {
          jynx: 70,
          lapras: 30
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'route22',
    name: 'Ruta 22',
    icon: '🌾',
    badges: 0,
    desc: 'Camino a la Liga Pokémon.',
    isMountain: true,
    isPlains: true,
    wild: {
      morning: ['rattata', 'spearow', 'mankey', 'nidoranm', 'nidoranf'],
      day: ['rattata', 'spearow', 'mankey', 'nidoranm', 'nidoranf'],
      dusk: ['rattata', 'mankey'],
      night: ['rattata', 'mankey']
    },
    rates: {
      morning: [30, 30, 10, 15, 15],
      day: [30, 30, 10, 15, 15],
      dusk: [50, 50],
      night: [70, 30]
    },
    lv: [3, 5],
    surf: {
      pool: ['psyduck', 'poliwag', 'slowpoke', 'poliwhirl', 'golduck'],
      rates: [30, 30, 20, 15, 5],
      lv: [15, 30]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['magikarp', 'goldeen', 'poliwag'], rates: [50, 30, 20], lv: [5, 15] },
      super: { pool: ['poliwag', 'goldeen', 'poliwhirl', 'seaking'], rates: [40, 30, 20, 10], lv: [33, 38] }
    },
    archaeology: {
      pool: ['kabuto', 'omanyte'],
      rates: [50, 50],
      lv: [3, 5]
    },
    weather: {
      storm: {
        visitors: {
          pikachu: 80,
          magnemite: 20
        },
        exclusive: {
        }
      },
      sun: {
        visitors: {
          ponyta: 100
        }
      },
      sandstorm: {
        visitors: {
          sandshrew: 100
        }
      },
      wind: {
        visitors: {
          fearow: 100
        }
      },
      dust_storm: {
        visitors: {
          sandslash: 100
        }
      },
      thunderstorm: {
        visitors: {
          raichu: 100
        },
        exclusive: {
        }
      },
      heatwave: {
        visitors: {
          ponyta: 80,
          rapidash: 20
        }
      },
      coldwave: {
        visitors: {
          jynx: 100
        },
        exclusive: {
        }
      },
      blizzard: {
        visitors: {
          jynx: 95
        },
        exclusive: {
          articuno: 5
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        },
        fishingVisitors: {
          magikarp: 100
        }
      },
      fog: {
        visitors: {
          gastly: 70,
          haunter: 30
        },
        fishingVisitors: {
          magikarp: 100
        }
      },
      rain: {
        visitors: {
          bellsprout: 50,
          oddish: 50
        },
        fishingVisitors: {
          poliwag: 70,
          psyduck: 30
        },
        exclusive: {
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 60,
          tangela: 40
        },
        fishingVisitors: {
          magikarp: 80,
          krabby: 20
        }
      },
      strong_winds: {
        visitors: {
          pidgeotto: 50,
          fearow: 50
        },
        fishingVisitors: {
          magikarp: 100
        }
      },
      heavy_rain: {
        visitors: {
          weepinbell: 50,
          gloom: 50
        },
        fishingVisitors: {
          poliwhirl: 70,
          golduck: 30
        },
        exclusive: {
        }
      },
      cold: {
        visitors: {
          jynx: 100
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        }
      },
      snow: {
        visitors: {
          jynx: 100
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        }
      },
      hail: {
        visitors: {
          jynx: 100
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'route3',
    name: 'Ruta 3',
    icon: '⛰️',
    badges: 1,
    desc: 'Hacia el Mt. Moon.',
    isMountain: true,
    wild: {
      morning: ['pidgey', 'spearow', 'jigglypuff', 'nidoranm', 'nidoranf', 'mankey'],
      day: ['pidgey', 'spearow', 'jigglypuff', 'nidoranm', 'nidoranf', 'mankey'],
      dusk: ['zubat', 'rattata', 'jigglypuff'],
      night: ['zubat', 'rattata', 'jigglypuff']
    },
    rates: {
      morning: [30, 25, 15, 15, 10, 5],
      day: [30, 25, 15, 15, 10, 5],
      dusk: [50, 30, 20],
      night: [50, 30, 20]
    },
    lv: [6, 12],
    archaeology: {
      pool: ['kabuto', 'omanyte'],
      rates: [50, 50],
      lv: [6, 12]
    },
    weather: {
      sandstorm: {
        visitors: {
          geodude: 80,
          onix: 20
        }
      },
      sun: {
        visitors: {
          growlithe: 100
        }
      },
      fog: {
        visitors: {
          drowzee: 100
        }
      },
      cold: {
        visitors: {
          jynx: 50,
          dewgong: 50
        }
      },
      dust_storm: {
        visitors: {
          graveler: 100
        }
      },
      heatwave: {
        visitors: {
          growlithe: 70,
          arcanine: 30
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        }
      },
      wind: {
        visitors: {
          butterfree: 100
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 60,
          tangela: 40
        }
      },
      strong_winds: {
        visitors: {
          pidgeotto: 50,
          fearow: 50
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        exclusive: {
        }
      },
      snow: {
        visitors: {
          jynx: 100
        }
      }
    }
  },
  {
    id: 'mt_moon',
    name: 'Mt. Moon',
    icon: '🌋',
    badges: 1,
    desc: 'Cueva de fósiles y Clefairy.',
    isCave: true,
    isMountain: true,
    wild: {
      morning: ['zubat', 'geodude', 'paras', 'clefairy'],
      day: ['zubat', 'geodude', 'paras', 'clefairy'],
      dusk: ['zubat', 'paras'],
      night: ['zubat', 'geodude', 'paras', 'clefairy']
    },
    rates: {
      morning: [60, 25, 10, 5],
      day: [60, 25, 10, 5],
      dusk: [70, 30],
      night: [50, 30, 15, 5]
    },
    lv: [8, 12],
    archaeology: {
      pool: ['kabuto', 'omanyte'],
      rates: [50, 50],
      lv: [8, 12]
    },
    weather: {
      sandstorm: {
        visitors: {
          rhyhorn: 95
        },
        exclusive: {
          aerodactyl: 5
        }
      },
      fog: {
        visitors: {
          gastly: 80,
          haunter: 20
        }
      },
      snow: {
        visitors: {
          jynx: 100
        }
      },
      coldwave: {
        visitors: {
          cloyster: 100
        },
        exclusive: {}
      },
      blizzard: {
        visitors: {
          jynx: 80,
          lapras: 20
        },
        exclusive: {}
      },
      dust_storm: {
        visitors: {
          rhydon: 100
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      }
    }
  },
  {
    id: 'route4',
    name: 'Ruta 4',
    icon: '🍃',
    badges: 1,
    desc: 'Salida de la cueva.',
    isMountain: true,
    wild: {
      morning: ['rattata', 'spearow', 'ekans', 'sandshrew', 'mankey'],
      day: ['rattata', 'spearow', 'ekans', 'sandshrew', 'mankey'],
      dusk: ['rattata', 'ekans', 'mankey'],
      night: ['rattata', 'sandshrew', 'ekans']
    },
    rates: {
      morning: [25, 25, 20, 20, 10],
      day: [25, 25, 20, 20, 10],
      dusk: [50, 30, 20],
      night: [50, 30, 20]
    },
    lv: [10, 14],
    surf: {
      pool: ['tentacool', 'psyduck', 'slowpoke', 'magikarp'],
      rates: [35, 30, 20, 15],
      lv: [15, 28]
    },
    archaeology: {
      pool: ['kabuto', 'omanyte'],
      rates: [50, 50],
      lv: [10, 14]
    },
    weather: {
      rain: {
        visitors: {
          slowpoke: 50,
          bellsprout: 50
        },
        exclusive: {
        }
      },
      sun: {
        visitors: {
          vulpix: 100
        }
      },
      sandstorm: {
        visitors: {
          diglett: 100
        }
      },
      wind: {
        visitors: {
          pidgeotto: 100
        }
      },
      dust_storm: {
        visitors: {
          sandslash: 100
        }
      },
      heavy_rain: {
        visitors: {
          slowbro: 100
        },
        exclusive: {
        }
      },
      heatwave: {
        visitors: {
          ninetales: 100
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 60,
          tangela: 40
        }
      },
      strong_winds: {
        visitors: {
          pidgeotto: 50,
          fearow: 50
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'route24',
    name: 'Ruta 24',
    icon: '🌉',
    badges: 2,
    desc: 'Puente Pepita.',
    isCoastal: true,
    wild: {
      morning: ['pidgey', 'oddish', 'bellsprout', 'abra', 'venonat'],
      day: ['pidgey', 'oddish', 'bellsprout', 'abra', 'venonat'],
      dusk: ['oddish', 'venonat', 'abra'],
      night: ['oddish', 'meowth', 'abra']
    },
    rates: {
      morning: [25, 25, 25, 15, 10],
      day: [25, 25, 25, 15, 10],
      dusk: [40, 40, 20],
      night: [40, 40, 20]
    },
    lv: [12, 16],
    surf: {
      pool: ['tentacool', 'psyduck', 'slowpoke', 'magikarp'],
      rates: [35, 30, 20, 15],
      lv: [15, 28]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['magikarp', 'psyduck', 'krabby', 'horsea'], rates: [40, 20, 20, 20], lv: [5, 15] },
      super: { pool: ['psyduck', 'krabby', 'horsea', 'kingler', 'gyarados'], rates: [30, 25, 20, 15, 10], lv: [28, 36] }
    },
    weather: {
      rain: {
        visitors: {
          slowpoke: 100
        },
        fishingVisitors: {
          poliwag: 100
        },
        exclusive: {
        }
      },
      storm: {
        visitors: {
          pikachu: 100
        },
        exclusive: {
        }
      },
      fog: {
        visitors: {
          venomoth: 100
        }
      },
      strong_winds: {
        visitors: {
          dragonair: 100
        }
      },
      heavy_rain: {
        visitors: {
          poliwrath: 100
        },
        exclusive: {
        }
      },
      thunderstorm: {
        visitors: {
          raichu: 85,
          dragonite: 10
        },
        exclusive: {
          zapdos: 5
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          gastly: 50
        },
        fishingVisitors: {
          magikarp: 100
        }
      },
      sun: {
        visitors: {
          growlithe: 50,
          vulpix: 50
        },
        fishingVisitors: {
          magikarp: 80,
          krabby: 20
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 60,
          tangela: 40
        },
        fishingVisitors: {
          magikarp: 80,
          krabby: 20
        }
      },
      heatwave: {
        visitors: {
          magmar: 50,
          rapidash: 50
        },
        fishingVisitors: {
          magikarp: 80,
          krabby: 20
        }
      },
      wind: {
        visitors: {
          spearow: 100
        },
        fishingVisitors: {
          magikarp: 100
        }
      },
      cold: {
        visitors: {
          jynx: 100
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'route25',
    name: 'Ruta 25',
    icon: '🏠',
    badges: 2,
    desc: 'Cerca de la casa de Bill.',
    isCoastal: true,
    wild: {
      morning: ['pidgey', 'oddish', 'bellsprout', 'abra', 'metapod', 'kakuna'],
      day: ['pidgey', 'oddish', 'bellsprout', 'abra', 'metapod', 'kakuna'],
      dusk: ['abra', 'venonat'],
      night: ['abra', 'meowth']
    },
    rates: {
      morning: [20, 20, 20, 10, 15, 15],
      day: [20, 20, 20, 10, 15, 15],
      dusk: [50, 50],
      night: [50, 50]
    },
    lv: [12, 16],
    surf: {
      pool: ['tentacool', 'psyduck', 'slowpoke', 'magikarp'],
      rates: [35, 30, 20, 15],
      lv: [15, 28]
    },
    weather: {
      rain: {
        visitors: {
          slowpoke: 50,
          starmie: 50
        },
        exclusive: {
        }
      },
      sun: {
        visitors: {
          vulpix: 100
        }
      },
      fog: {
        visitors: {
          kadabra: 100
        }
      },
      heavy_rain: {
        visitors: {
          slowbro: 100
        },
        exclusive: {
        }
      },
      heatwave: {
        visitors: {
          charmeleon: 50
        }
      },
      thunderstorm: {
        visitors: {
          electabuzz: 100
        },
        exclusive: {
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          gastly: 50
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 60,
          tangela: 40
        }
      },
      storm: {
        visitors: {
          pikachu: 60,
          magnemite: 40
        },
        exclusive: {
        }
      },
      wind: {
        visitors: {
          spearow: 100
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'route5',
    name: 'Ruta 5',
    icon: '🌾',
    badges: 2,
    desc: 'Hacia Ciudad Azafrán.',
    isPlains: true,
    wild: {
      morning: ['pidgey', 'meowth', 'oddish', 'bellsprout', 'abra', 'tangela', 'mrmime'],
      day: ['pidgey', 'meowth', 'oddish', 'bellsprout', 'abra', 'tangela', 'mrmime'],
      dusk: ['meowth', 'abra', 'tangela'],
      night: ['meowth', 'abra', 'mrmime']
    },
    rates: {
      morning: [25, 20, 15, 15, 15, 8, 2],
      day: [25, 20, 15, 15, 15, 8, 2],
      dusk: [50, 35, 15],
      night: [55, 35, 10]
    },
    lv: [13, 16],
    weather: {
      sun: {
        visitors: {
          growlithe: 50,
          vulpix: 50
        }
      },
      fog: {
        visitors: {
          drowzee: 80,
          hypno: 20
        }
      },
      rain: {
        visitors: {
          slowpoke: 100
        },
        exclusive: {
        }
      },
      wind: {
        visitors: {
          pidgeotto: 50,
          fearow: 50
        }
      },
      heatwave: {
        visitors: {
          ninetales: 100
        }
      },
      heavy_rain: {
        visitors: {
          slowbro: 100
        },
        exclusive: {
        }
      },
      strong_winds: {
        visitors: {
          pidgeot: 100
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 100
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        exclusive: {
        }
      },
      snow: {
        visitors: {
          jynx: 100
        }
      }
    }
  },
  {
    id: 'route6',
    name: 'Ruta 6',
    icon: '🌾',
    badges: 2,
    desc: 'Conecta Celeste con Carmín.',
    isPlains: true,
    isCoastal: true,
    wild: {
      morning: ['pidgey', 'meowth', 'oddish', 'bellsprout', 'psyduck', 'mankey', 'tangela'],
      day: ['pidgey', 'meowth', 'oddish', 'bellsprout', 'psyduck', 'mankey', 'tangela'],
      dusk: ['meowth', 'psyduck', 'tangela'],
      night: ['meowth', 'psyduck']
    },
    rates: {
      morning: [20, 18, 13, 13, 13, 13, 10],
      day: [20, 18, 13, 13, 13, 13, 10],
      dusk: [45, 40, 15],
      night: [60, 40]
    },
    lv: [13, 16],
    surf: {
      pool: ['psyduck', 'poliwag', 'slowpoke', 'poliwhirl', 'golduck'],
      rates: [30, 30, 20, 15, 5],
      lv: [18, 30]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['magikarp', 'poliwag', 'slowpoke', 'shellder'], rates: [40, 25, 20, 15], lv: [5, 15] },
      super: { pool: ['poliwag', 'slowpoke', 'shellder', 'poliwhirl', 'gyarados'], rates: [30, 25, 20, 15, 10], lv: [25, 35] }
    },
    weather: {
      rain: {
        visitors: {
          poliwrath: 100
        },
        fishingExclusive: {
          golduck: 100
        },
        exclusive: {
        }
      },
      storm: {
        visitors: {
          magnemite: 100
        },
        exclusive: {
        }
      },
      sun: {
        visitors: {
          ponyta: 100
        }
      },
      wind: {
        visitors: {
          pidgeotto: 100
        }
      },
      heavy_rain: {
        visitors: {
          poliwrath: 100
        },
        exclusive: {
        }
      },
      thunderstorm: {
        visitors: {
          raichu: 100
        },
        exclusive: {
        }
      },
      heatwave: {
        visitors: {
          rapidash: 100
        }
      },
      strong_winds: {
        visitors: {
          pidgeot: 100
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        },
        fishingVisitors: {
          magikarp: 100
        }
      },
      fog: {
        visitors: {
          gastly: 70,
          haunter: 30
        },
        fishingVisitors: {
          magikarp: 100
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 100
        },
        fishingVisitors: {
          magikarp: 80,
          krabby: 20
        }
      },
      cold: {
        visitors: {
          jynx: 100
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'route11',
    name: 'Ruta 11',
    icon: '🌾',
    badges: 3,
    desc: 'Al este de Carmín.',
    isCoastal: true,
    wild: {
      morning: ['spearow', 'ekans', 'sandshrew', 'drowzee'],
      day: ['spearow', 'ekans', 'sandshrew', 'drowzee'],
      dusk: ['drowzee', 'spearow'],
      night: ['drowzee', 'hypno']
    },
    rates: {
      morning: [25, 25, 25, 25],
      day: [25, 25, 25, 25],
      dusk: [70, 30],
      night: [90, 10]
    },
    lv: [15, 19],
    surf: {
      pool: ['tentacool', 'tentacruel'],
      rates: [90, 10],
      lv: [5, 40]
    },
    weather: {
      storm: {
        visitors: {
          voltorb: 80,
          electrode: 20
        },
        exclusive: {
        }
      },
      sandstorm: {
        visitors: {
          diglett: 70,
          dugtrio: 30
        }
      },
      fog: {
        visitors: {
          mrmime: 100
        }
      },
      thunderstorm: {
        visitors: {
          electrode: 100
        },
        exclusive: {
        }
      },
      dust_storm: {
        visitors: {
          dugtrio: 100
        }
      },
      mist: {
        visitors: {
          gastly: 50,
          venonat: 50
        }
      },
      rain: {
        visitors: {
          bellsprout: 50,
          oddish: 50
        },
        exclusive: {
        }
      },
      sun: {
        visitors: {
          growlithe: 50,
          vulpix: 50
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 60,
          tangela: 40
        }
      },
      heatwave: {
        visitors: {
          magmar: 50,
          rapidash: 50
        }
      },
      heavy_rain: {
        visitors: {
          weepinbell: 50,
          gloom: 50
        },
        exclusive: {
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'diglett_cave',
    name: 'Cueva Diglett',
    icon: '🕳️',
    badges: 2,
    desc: 'Atajo bajo tierra.',
    isCave: true,
    isMountain: true,
    wild: {
      morning: ['diglett', 'dugtrio'],
      day: ['diglett', 'dugtrio'],
      dusk: ['diglett'],
      night: ['diglett', 'dugtrio']
    },
    rates: {
      morning: [95, 5],
      day: [95, 5],
      dusk: [100],
      night: [98, 2]
    },
    lv: [15, 31],
    archaeology: {
      pool: ['kabuto', 'omanyte'],
      rates: [50, 50],
      lv: [15, 20]
    },
    weather: {
      sandstorm: {
        visitors: {
          onix: 50,
          geodude: 40
        },
        exclusive: {
          golem: 10
        }
      },
      fog: {
        visitors: {
          zubat: 80,
          golbat: 20
        }
      },
      dust_storm: {
        visitors: {
          rhydon: 100
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        }
      },
      heatwave: {
        visitors: {
          magmar: 50,
          rapidash: 50
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        exclusive: {}
      }
    }
  },
  {
    id: 'route9',
    name: 'Ruta 9',
    icon: '⛰️',
    badges: 3,
    desc: 'Hacia el Túnel Roca.',
    isMountain: true,
    wild: {
      morning: ['spearow', 'rattata', 'ekans', 'sandshrew', 'nidoranm', 'nidoranf'],
      day: ['spearow', 'rattata', 'ekans', 'sandshrew', 'nidoranm', 'nidoranf'],
      dusk: ['zubat', 'rattata'],
      night: ['zubat', 'rattata']
    },
    rates: {
      morning: [20, 20, 15, 15, 15, 15],
      day: [20, 20, 15, 15, 15, 15],
      dusk: [60, 40],
      night: [70, 30]
    },
    lv: [14, 18],
    archaeology: {
      pool: ['kabuto', 'omanyte'],
      rates: [50, 50],
      lv: [14, 18]
    },
    weather: {
      sandstorm: {
        visitors: {
          machop: 70,
          geodude: 30
        }
      },
      sun: {
        visitors: {
          primeape: 100
        }
      },
      fog: {
        visitors: {
          drowzee: 100
        }
      },
      dust_storm: {
        visitors: {
          machoke: 100
        }
      },
      heatwave: {
        visitors: {
          primeape: 100
        }
      },
      wind: {
        visitors: {
          pidgey: 100
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 60,
          tangela: 40
        }
      },
      strong_winds: {
        visitors: {
          pidgeotto: 50,
          fearow: 50
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'rock_tunnel',
    name: 'Túnel Roca',
    icon: '🔦',
    badges: 3,
    desc: 'Oscuridad total.',
    isCave: true,
    isMountain: true,
    wild: {
      morning: ['zubat', 'geodude', 'machop', 'onix'],
      day: ['zubat', 'geodude', 'machop', 'onix'],
      dusk: ['zubat', 'geodude'],
      night: ['zubat', 'geodude', 'machop', 'onix']
    },
    rates: {
      morning: [50, 40, 5, 5],
      day: [50, 40, 5, 5],
      dusk: [60, 40],
      night: [50, 35, 10, 5]
    },
    lv: [16, 21],
    archaeology: {
      pool: ['kabuto', 'omanyte', 'aerodactyl'],
      rates: [45, 45, 10],
      lv: [18, 24]
    },
    weather: {
      sandstorm: {
        visitors: {
          graveler: 80,
          rhyhorn: 20
        }
      },
      fog: {
        visitors: {
          gastly: 85,
          haunter: 10
        },
        exclusive: {
          gengar: 5
        }
      },
      snow: {
        visitors: {
          dewgong: 100
        }
      },
      cold: {
        visitors: {
          dewgong: 90,
          cloyster: 10
        }
      },
      coldwave: {
        visitors: {
          dewgong: 100
        },
        exclusive: {}
      },
      dust_storm: {
        visitors: {
          graveler: 100
        }
      },
      blizzard: {
        visitors: {
          cloyster: 100
        },
        exclusive: {}
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        }
      }
    }
  },
  {
    id: 'route10',
    name: 'Ruta 10',
    icon: '⚡',
    badges: 3,
    desc: 'Cerca de la Central Energía.',
    isMountain: true,
    isCoastal: true,
    wild: {
      morning: ['spearow', 'ekans', 'sandshrew', 'voltorb', 'magnemite'],
      day: ['spearow', 'ekans', 'sandshrew', 'voltorb', 'magnemite'],
      dusk: ['magnemite', 'voltorb'],
      night: ['magnemite', 'voltorb']
    },
    rates: {
      morning: [20, 20, 20, 20, 20],
      day: [20, 20, 20, 20, 20],
      dusk: [50, 50],
      night: [60, 40]
    },
    lv: [16, 20],
    surf: {
      pool: ['tentacool', 'psyduck', 'slowpoke', 'magikarp'],
      rates: [35, 30, 20, 15],
      lv: [18, 30]
    },
    archaeology: {
      pool: ['kabuto', 'omanyte'],
      rates: [50, 50],
      lv: [16, 20]
    },
    weather: {
      storm: {
        visitors: {
          pikachu: 80,
          electabuzz: 20
        },
        exclusive: {
        }
      },
      rain: {
        visitors: {
          slowpoke: 100
        },
        exclusive: {
        }
      },
      fog: {
        visitors: {
          abra: 100
        }
      },
      strong_winds: {
        visitors: {
          fearow: 100
        }
      },
      wind: {
        visitors: {
          pidgey: 100
        }
      },
      cold: {
        visitors: {
          cloyster: 100
        }
      },
      thunderstorm: {
        visitors: {
          electabuzz: 90,
          zapdos: 10
        },
        exclusive: {
        }
      },
      heavy_rain: {
        visitors: {
          slowbro: 100
        },
        exclusive: {
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        }
      },
      sun: {
        visitors: {
          growlithe: 50,
          vulpix: 50
        }
      },
      heatwave: {
        visitors: {
          magmar: 50,
          rapidash: 50
        }
      }
    }
  },
  {
    id: 'power_plant',
    name: 'Central Energía',
    icon: '⚡',
    badges: 5,
    desc: 'Hogar del legendario Zapdos.',
    isIndoors: true,
    isCoastal: true,
    wild: {
      morning: ['pikachu', 'magnemite', 'magneton', 'voltorb', 'electrode', 'electabuzz'],
      day: ['pikachu', 'magnemite', 'magneton', 'voltorb', 'electrode', 'electabuzz'],
      dusk: ['magnemite', 'voltorb'],
      night: ['magneton', 'electrode', 'electabuzz']
    },
    rates: {
      morning: [25, 25, 10, 20, 10, 10],
      day: [25, 25, 10, 20, 10, 10],
      dusk: [50, 50],
      night: [40, 40, 20]
    },
    lv: [30, 35],
    weather: {
      storm: {
        visitors: {
          raichu: 35
        },
        exclusive: {
          zapdos: 5
        }
      },
      fog: {
        visitors: {
          kadabra: 90,
          alakazam: 10
        }
      },
      heatwave: {
        visitors: {
          magmar: 100
        }
      },
      thunderstorm: {
        visitors: {
          raichu: 30
        },
        exclusive: {
          zapdos: 10
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      }
    }
  },
  {
    id: 'route8',
    name: 'Ruta 8',
    icon: '🌾',
    badges: 4,
    desc: 'Conecta Lavanda con Azafrán.',
    isPlains: true,
    wild: {
      morning: [
        'pidgey',
        'meowth',
        'ekans',
        'sandshrew',
        'growlithe',
        'vulpix',
        'abra',
        'tangela',
        'mrmime',
        'lickitung'
      ],
      day: [
        'pidgey',
        'meowth',
        'ekans',
        'sandshrew',
        'growlithe',
        'vulpix',
        'abra',
        'tangela',
        'mrmime',
        'lickitung'
      ],
      dusk: ['meowth', 'abra', 'kadabra', 'tangela'],
      night: ['meowth', 'abra', 'kadabra', 'lickitung']
    },
    rates: {
      morning: [18, 15, 13, 13, 10, 10, 10, 8, 2, 1],
      day: [18, 15, 13, 13, 10, 10, 10, 8, 2, 1],
      dusk: [38, 35, 20, 7],
      night: [40, 35, 20, 5]
    },
    lv: [18, 22],
    weather: {
      sun: {
        visitors: {
          arcanine: 50,
          ninetales: 50
        }
      },
      fog: {
        visitors: {
          haunter: 80,
          gastly: 20
        }
      },
      heatwave: {
        visitors: {
          magmar: 100
        }
      },
      intense_sun: {
        visitors: {
          exeggutor: 100
        }
      },
      rain: {
        visitors: {
          slowpoke: 100
        },
        exclusive: {
        }
      },
      wind: {
        visitors: {
          pidgeotto: 100
        }
      },
      strong_winds: {
        visitors: {
          fearow: 100
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      },
      heavy_rain: {
        visitors: {
          gyarados: 100
        },
        exclusive: {
        }
      },
      thunderstorm: {
        visitors: {
          electabuzz: 100
        },
        exclusive: {
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        exclusive: {
        }
      },
      snow: {
        visitors: {
          jynx: 100
        }
      }
    }
  },
  {
    id: 'pokemon_tower',
    name: 'Torre Pokémon',
    icon: '👻',
    badges: 4,
    desc: 'Descanso de los Pokémon.',
    isIndoors: true,
    isUrban: true,
    wild: {
      morning: ['gastly'],
      day: ['gastly'],
      dusk: ['gastly', 'haunter'],
      night: ['gastly', 'haunter', 'cubone']
    },
    rates: {
      morning: [100],
      day: [100],
      dusk: [80, 20],
      night: [70, 20, 10]
    },
    lv: [20, 25],
    weather: {
      fog: {
        visitors: {
          gengar: 80,
          alakazam: 20
        }
      },
      cold: {
        visitors: {
          marowak: 100
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        }
      }
    }
  },
  {
    id: 'route12',
    name: 'Ruta 12',
    icon: '🌊',
    badges: 4,
    desc: 'Vía marítima.',
    isCoastal: true,
    wild: {
      morning: [
        'pidgey',
        'oddish',
        'bellsprout',
        'venonat',
        'weepinbell',
        'gloom',
        'snorlax',
        'farfetchd'
      ],
      day: [
        'pidgey',
        'oddish',
        'bellsprout',
        'venonat',
        'weepinbell',
        'gloom',
        'snorlax',
        'farfetchd'
      ],
      dusk: ['venonat', 'zubat', 'farfetchd'],
      night: ['venonat', 'zubat', 'golbat']
    },
    rates: {
      morning: [18, 18, 18, 13, 10, 10, 5, 8],
      day: [18, 18, 18, 13, 10, 10, 5, 8],
      dusk: [55, 35, 10],
      night: [50, 40, 10]
    },
    lv: [22, 26],
    surf: {
      pool: ['tentacool', 'tentacruel'],
      rates: [90, 10],
      lv: [5, 40]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['magikarp', 'tentacool', 'krabby', 'horsea'], rates: [35, 25, 20, 20], lv: [10, 18] },
      super: { pool: ['tentacool', 'seel', 'staryu', 'tentacruel', 'gyarados'], rates: [30, 25, 20, 15, 10], lv: [30, 38] }
    },
    weather: {
      rain: {
        visitors: {
          slowbro: 100
        },
        fishingExclusive: {
          poliwhirl: 100
        },
        exclusive: {
        }
      },
      storm: {
        visitors: {
          dragonair: 100
        },
        exclusive: {
        }
      },
      sun: {
        visitors: {
          tangela: 100
        }
      },
      strong_winds: {
        visitors: {
          dragonite: 95
        },
        exclusive: {
          articuno: 5
        }
      },
      mist: {
        visitors: {
          tentacruel: 100
        }
      },
      wind: {
        visitors: {
          pidgeotto: 100
        }
      },
      heavy_rain: {
        visitors: {
          gyarados: 100
        },
        exclusive: {
        }
      },
      thunderstorm: {
        visitors: {
          dragonite: 100
        },
        exclusive: {
        }
      },
      heatwave: {
        visitors: {
          exeggutor: 100
        }
      },
      fog: {
        visitors: {
          gastly: 70,
          haunter: 30
        },
        fishingVisitors: {
          magikarp: 100
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 60,
          tangela: 40
        },
        fishingVisitors: {
          magikarp: 80,
          krabby: 20
        }
      },
      cold: {
        visitors: {
          jynx: 100
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'route13',
    name: 'Ruta 13',
    icon: '🌾',
    badges: 5,
    desc: 'Laberinto de vallas.',
    isCoastal: true,
    wild: {
      morning: ['pidgey', 'pidgeotto', 'oddish', 'bellsprout', 'venonat', 'ditto', 'farfetchd'],
      day: ['pidgey', 'pidgeotto', 'oddish', 'bellsprout', 'venonat', 'ditto', 'farfetchd'],
      dusk: ['venonat', 'ditto', 'farfetchd'],
      night: ['venonat', 'ditto']
    },
    rates: {
      morning: [18, 8, 18, 18, 18, 10, 10],
      day: [18, 8, 18, 18, 18, 10, 10],
      dusk: [50, 35, 15],
      night: [60, 40]
    },
    lv: [24, 28],
    surf: {
      pool: ['tentacool', 'tentacruel'],
      rates: [90, 10],
      lv: [5, 40]
    },
    weather: {
      sun: {
        visitors: {
          vileplume: 50,
          victreebel: 50
        }
      },
      fog: {
        visitors: {
          venomoth: 100
        }
      },
      mist: {
        visitors: {
          gloom: 50,
          weepinbell: 50
        }
      },
      heatwave: {
        visitors: {
          vileplume: 50,
          victreebel: 50
        }
      },
      heavy_rain: {
        visitors: {
          poliwrath: 100
        },
        exclusive: {
        }
      },
      thunderstorm: {
        visitors: {
          dragonair: 100
        },
        exclusive: {
        }
      },
      rain: {
        visitors: {
          slowpoke: 50,
          poliwag: 50
        },
        exclusive: {
        }
      },
      intense_sun: {
        visitors: {
          ponyta: 60,
          tangela: 40
        }
      },
      storm: {
        visitors: {
          pikachu: 60,
          magnemite: 40
        },
        exclusive: {
        }
      },
      wind: {
        visitors: {
          spearow: 100
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'safari_zone',
    name: 'Zona Safari',
    icon: '🦒',
    badges: 5,
    desc: 'Pokémon raros de todo el mundo.',
    isForest: true,
    isSwamp: true,
    wild: {
      morning: [
        'nidoranf',
        'nidoranm',
        'parasect',
        'venomoth',
        'scyther',
        'pinsir',
        'chansey',
        'tauros',
        'kangaskhan',
        'exeggcute',
        'rhyhorn',
        'slowpoke',
        'lickitung',
        'poliwag',
        'doduo',
        'dodrio'
      ],
      day: [
        'nidoranf',
        'nidoranm',
        'parasect',
        'venomoth',
        'scyther',
        'pinsir',
        'chansey',
        'tauros',
        'kangaskhan',
        'exeggcute',
        'rhyhorn',
        'slowpoke',
        'lickitung',
        'poliwag',
        'doduo',
        'dodrio'
      ],
      dusk: ['venomoth', 'parasect', 'slowpoke'],
      night: ['venomoth', 'parasect', 'slowpoke', 'chansey']
    },
    rates: {
      morning: [7, 7, 7, 7, 5, 5, 5, 5, 5, 12, 8, 7, 5, 5, 7, 3],
      day: [7, 7, 7, 7, 5, 5, 5, 5, 5, 12, 8, 7, 5, 5, 7, 3],
      dusk: [45, 40, 15],
      night: [30, 30, 20, 20]
    },
    lv: [25, 35],
    surf: {
      pool: ['psyduck', 'slowpoke'],
      rates: [60, 40],
      lv: [20, 35]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['magikarp', 'poliwag', 'goldeen'], rates: [40, 30, 30], lv: [5, 15] },
      super: { pool: ['seaking', 'dratini', 'dragonair', 'gyarados'], rates: [75, 13, 2, 10], lv: [33, 40] }
    },
    weather: {
      rain: {
        visitors: {
          weepinbell: 50,
          gloom: 50
        },
        fishingVisitors: {
          psyduck: 70,
          golduck: 30
        },
        exclusive: {
        }
      },
      sun: {
        visitors: {
          exeggutor: 60,
          tangela: 40
        }
      },
      sandstorm: {
        visitors: {
          rhydon: 100
        }
      },
      fog: {
        visitors: {
          venonat: 100
        }
      },
      wind: {
        visitors: {
          pidgeotto: 100
        }
      },
      heatwave: {
        visitors: {
          magmar: 100
        }
      },
      intense_sun: {
        visitors: {
          tangela: 100
        }
      },
      dust_storm: {
        visitors: {
          rhydon: 100
        }
      },
      strong_winds: {
        visitors: {
          dragonite: 100
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        },
        fishingVisitors: {
          magikarp: 100
        }
      },
      heavy_rain: {
        visitors: {
          weepinbell: 50,
          gloom: 50
        },
        fishingVisitors: {
          poliwhirl: 70,
          golduck: 30
        },
        exclusive: {
        }
      },
      storm: {
        visitors: {
          pikachu: 60,
          magnemite: 40
        },
        fishingVisitors: {
          tentacool: 60,
          horsea: 40
        },
        exclusive: {
        }
      },
      thunderstorm: {
        visitors: {
          raichu: 50,
          magneton: 50
        },
        fishingVisitors: {
          tentacruel: 60,
          seadra: 40
        },
        exclusive: {
        }
      },
      cold: {
        visitors: {
          jynx: 100
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        },
        exclusive: {
        }
      },
      snow: {
        visitors: {
          jynx: 100
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        }
      },
      hail: {
        visitors: {
          jynx: 100
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        },
        exclusive: {
        }
      },
      blizzard: {
        visitors: {
          jynx: 70,
          lapras: 30
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'seafoam_islands',
    name: 'Islas Espuma',
    icon: '❄️',
    badges: 6,
    desc: 'Cueva de hielo y Articuno.',
    isCave: true,
    isArctic: true,
    wild: {
      morning: ['seel', 'dewgong', 'shellder', 'horsea', 'krabby', 'golduck', 'slowbro', 'jynx'],
      day: ['seel', 'dewgong', 'shellder', 'horsea', 'krabby', 'golduck', 'slowbro', 'jynx'],
      dusk: ['seel', 'shellder'],
      night: ['seel', 'dewgong', 'staryu']
    },
    rates: {
      morning: [20, 10, 15, 15, 15, 10, 10, 5],
      day: [20, 10, 15, 15, 15, 10, 10, 5],
      dusk: [60, 40],
      night: [50, 30, 20]
    },
    lv: [30, 40],
    surf: {
      pool: ['seel', 'dewgong', 'psyduck', 'slowpoke', 'horsea', 'tentacool'],
      rates: [25, 10, 20, 20, 15, 10],
      lv: [25, 38]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['shellder', 'krabby', 'horsea', 'tentacool'], rates: [35, 25, 20, 20], lv: [10, 20] },
      super: { pool: ['shellder', 'dewgong', 'tentacruel', 'kingler', 'gyarados'], rates: [30, 20, 20, 15, 15], lv: [34, 42] }
    },
    archaeology: {
      pool: ['kabuto', 'omanyte', 'aerodactyl'],
      rates: [45, 45, 10],
      lv: [30, 40]
    },
    weather: {
      cold: {
        visitors: {
          cloyster: 90,
          lapras: 10
        }
      },
      coldwave: {
        visitors: {
          cloyster: 85,
          lapras: 10
        },
        exclusive: {
          articuno: 5
        }
      },
      rain: {
        visitors: {
          starmie: 100
        },
        fishingExclusive: {
          kingler: 100
        },
        exclusive: {}
      },
      heavy_rain: {
        visitors: {
          cloyster: 100
        },
        exclusive: {}
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        },
        fishingVisitors: {
          magikarp: 100
        }
      },
      fog: {
        visitors: {
          gastly: 70,
          haunter: 30
        },
        fishingVisitors: {
          magikarp: 100
        }
      }
    }
  },
  {
    id: 'mansion',
    name: 'Mansión Pokémon',
    icon: '🏚️',
    badges: 7,
    desc: 'Laboratorio quemado.',
    isCave: true,
    isIndoors: true,
    isVolcanic: true,
    wild: {
      morning: [
        'koffing',
        'weezing',
        'grimer',
        'muk',
        'ponyta',
        'rapidash',
        'magmar',
        'vulpix',
        'growlithe'
      ],
      day: [
        'koffing',
        'weezing',
        'grimer',
        'muk',
        'ponyta',
        'rapidash',
        'magmar',
        'vulpix',
        'growlithe'
      ],
      dusk: ['koffing', 'grimer', 'magmar'],
      night: ['weezing', 'muk', 'magmar']
    },
    rates: {
      morning: [15, 10, 15, 10, 15, 10, 5, 10, 10],
      day: [15, 10, 15, 10, 15, 10, 5, 10, 10],
      dusk: [40, 40, 20],
      night: [40, 40, 20]
    },
    lv: [32, 38],
    archaeology: {
      pool: ['aerodactyl'],
      rates: [100],
      lv: [32, 38]
    },
    weather: {
      sun: {
        visitors: {
          arcanine: 100
        }
      },
      heatwave: {
        exclusive: {
          moltres: 5
        },
        visitors: {}
      },
      fog: {
        visitors: {
          haunter: 100
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        exclusive: {}
      }
    }
  },
  {
    id: 'route23',
    name: 'Ruta 23',
    icon: '⛰️',
    badges: 8,
    desc: 'Acceso a Calle Victoria.',
    isMountain: true,
    wild: {
      morning: [
        'spearow',
        'fearow',
        'ekans',
        'arbok',
        'sandshrew',
        'sandslash',
        'mankey',
        'primeape'
      ],
      day: ['spearow', 'fearow', 'ekans', 'arbok', 'sandshrew', 'sandslash', 'mankey', 'primeape'],
      dusk: ['fearow', 'arbok'],
      night: ['sandslash', 'primeape']
    },
    rates: {
      morning: [15, 10, 15, 10, 15, 10, 15, 10],
      day: [15, 10, 15, 10, 15, 10, 15, 10],
      dusk: [50, 50],
      night: [50, 50]
    },
    lv: [40, 45],
    surf: {
      pool: ['psyduck', 'poliwag', 'slowpoke', 'poliwhirl', 'golduck'],
      rates: [25, 25, 20, 20, 10],
      lv: [25, 40]
    },
    archaeology: {
      pool: ['kabuto', 'omanyte', 'aerodactyl'],
      rates: [40, 40, 20],
      lv: [40, 45]
    },
    weather: {
      sandstorm: {
        visitors: {
          rhydon: 70,
          marowak: 30
        }
      },
      storm: {
        visitors: {
          magneton: 100
        },
        exclusive: {
        }
      },
      wind: {
        visitors: {
          pidgeot: 100
        }
      },
      strong_winds: {
        visitors: {
          dragonite: 100
        }
      },
      dust_storm: {
        visitors: {
          rhydon: 70,
          golem: 30
        }
      },
      thunderstorm: {
        visitors: {
          dragonite: 100
        },
        exclusive: {
        }
      },
      heatwave: {
        visitors: {
          moltres: 100
        }
      },
      cold: {
        visitors: {
          jynx: 100
        }
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        }
      },
      fog: {
        visitors: {
          gastly: 70,
          haunter: 30
        }
      },
      sun: {
        visitors: {
          growlithe: 50,
          vulpix: 50
        }
      },
      snow: {
        visitors: {
          jynx: 100
        }
      },
      hail: {
        visitors: {
          jynx: 100
        },
        exclusive: {
        }
      },
      blizzard: {
        visitors: {
          jynx: 70,
          lapras: 30
        },
        exclusive: {
        }
      }
    }
  },
  {
    id: 'victory_road',
    name: 'Calle Victoria',
    icon: '⛰️',
    badges: 8,
    desc: 'El desafío final.',
    isCave: true,
    isMountain: true,
    wild: {
      morning: [
        'machop',
        'machoke',
        'geodude',
        'graveler',
        'onix',
        'marowak',
        'hitmonlee',
        'hitmonchan'
      ],
      day: [
        'machop',
        'machoke',
        'geodude',
        'graveler',
        'onix',
        'marowak',
        'hitmonlee',
        'hitmonchan'
      ],
      dusk: ['machoke', 'graveler', 'onix'],
      night: [
        'machop',
        'machoke',
        'geodude',
        'graveler',
        'onix',
        'marowak',
        'hitmonlee',
        'hitmonchan'
      ]
    },
    rates: {
      morning: [15, 15, 15, 15, 10, 10, 10, 10],
      day: [15, 15, 15, 15, 10, 10, 10, 10],
      dusk: [40, 30, 30],
      night: [15, 15, 15, 15, 10, 10, 10, 10]
    },
    lv: [42, 50],
    archaeology: {
      pool: ['kabuto', 'omanyte', 'aerodactyl'],
      rates: [30, 30, 40],
      lv: [40, 50]
    },
    weather: {
      sandstorm: {
        visitors: {
          machamp: 80,
          golem: 20
        }
      },
      fog: {
        visitors: {
          haunter: 80,
          kadabra: 20
        }
      },
      cold: {
        visitors: {
          cloyster: 70,
          dewgong: 30
        }
      },
      dust_storm: {
        visitors: {
          machamp: 100
        }
      },
      coldwave: {
        visitors: {
          jynx: 90,
          lapras: 10
        },
        exclusive: {}
      },
      mist: {
        visitors: {
          drowzee: 50,
          venonat: 50
        }
      }
    }
  },
  {
    id: 'indigo_plateau',
    name: 'Meseta Añil',
    icon: '🏆',
    badges: 8,
    desc: 'Sede del Alto Mando y el Campeón de Kanto.',
    isIndoors: true,
    isLeagueHub: true,
    weatherEnabled: false,
    allowedWeathers: ['clear', 'hail', 'sandstorm', 'fog', 'rain', 'sun'],
    supportedCycles: ['day'],
    fixedCycle: 'day',
    lv: [55, 75]
  },
  {
    id: 'cerulean_cave',
    name: 'Cueva Celeste',
    icon: '✨',
    badges: 8,
    desc: 'Lugar de descanso de Mewtwo.',
    isCrystalCave: true,
    isCave: true,
    isCoastal: true,
    wild: {
      morning: ['golbat', 'kadabra', 'rhydon', 'golduck', 'magneton', 'parasect', 'venomoth'],
      day: ['golbat', 'kadabra', 'rhydon', 'golduck', 'magneton', 'parasect', 'venomoth'],
      dusk: ['golbat', 'kadabra', 'magneton'],
      night: ['golbat', 'kadabra', 'magneton', 'venomoth']
    },
    rates: {
      morning: [20, 15, 15, 15, 15, 10, 10],
      day: [20, 15, 15, 15, 15, 10, 10],
      dusk: [34, 33, 33],
      night: [35, 25, 25, 15]
    },
    lv: [50, 65],
    surf: {
      pool: ['psyduck', 'golduck', 'slowpoke', 'slowbro'],
      rates: [30, 20, 30, 20],
      lv: [35, 55]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 10] },
      good: { pool: ['poliwag', 'goldeen', 'slowpoke', 'psyduck'], rates: [30, 30, 20, 20], lv: [20, 30] },
      super: { pool: ['golduck', 'poliwhirl', 'seaking', 'slowbro', 'gyarados'], rates: [30, 25, 20, 15, 10], lv: [37, 50] }
    },
    archaeology: {
      pool: ['kabuto', 'omanyte', 'aerodactyl'],
      rates: [35, 35, 30],
      lv: [50, 65]
    },
    weather: {
      fog: {
        visitors: {
          alakazam: 90,
          gengar: 9
        },
        exclusive: {
          mewtwo: 1
        }
      },
      mist: {
        visitors: {
          ditto: 100
        }
      },
      cold: {
        visitors: {
          jynx: 100
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        }
      },
      coldwave: {
        visitors: {
          cloyster: 50,
          jynx: 50
        },
        fishingVisitors: {
          shellder: 60,
          seel: 40
        },
        exclusive: {}
      }
    }
  },
  {
    id: 'stadium',
    name: 'Estadio Pokémon',
    icon: '🏟️',
    desc: 'Estadio oficial para combates de gimnasio, torneos y enfrentamientos PvP.',
    isIndoors: true,
    visibleInWorldMap: false,
    weatherEnabled: false,
    allowedWeathers: ['clear', 'hail', 'sandstorm', 'fog', 'rain', 'sun'],
    supportedCycles: ['day'],
    fixedCycle: 'day',
    lv: [1, 100]
  },
  {
    id: 'route7',
    name: 'Ruta 7',
    icon: '🌿',
    badges: 3,
    desc: 'Ciudad Azulona - Ciudad Azafrán.',
    isPlains: true,
    visibleInWorldMap: false,
    wild: {
      morning: ['meowth', 'pidgey', 'growlithe', 'vulpix', 'oddish', 'bellsprout'],
      day: ['meowth', 'pidgey', 'growlithe', 'vulpix', 'oddish', 'bellsprout'],
      dusk: ['meowth', 'vulpix', 'growlithe', 'pidgey', 'oddish', 'bellsprout'],
      night: ['meowth', 'vulpix', 'growlithe', 'pidgey', 'oddish', 'bellsprout']
    },
    rates: {
      morning: [35, 25, 10, 10, 10, 10],
      day: [35, 25, 10, 10, 10, 10],
      dusk: [40, 15, 15, 10, 10, 10],
      night: [40, 15, 15, 10, 10, 10]
    },
    lv: [17, 20],
    weather: {
      sun: { visitors: { vulpix: 50, growlithe: 50 } },
      fog: { visitors: { gastly: 60, abra: 40 } },
      rain: { visitors: { oddish: 50, bellsprout: 50 } }
    }
  },
  {
    id: 'route14',
    name: 'Ruta 14',
    icon: '🌿',
    badges: 4,
    desc: 'Ruta 13 - Ruta 15.',
    isPlains: true,
    visibleInWorldMap: false,
    wild: {
      morning: ['oddish', 'gloom', 'bellsprout', 'weepinbell', 'venonat', 'pidgey', 'pidgeotto', 'ditto'],
      day: ['oddish', 'gloom', 'bellsprout', 'weepinbell', 'venonat', 'pidgey', 'pidgeotto', 'ditto'],
      dusk: ['venonat', 'venomoth', 'gloom', 'weepinbell', 'ditto'],
      night: ['venonat', 'venomoth', 'gloom', 'weepinbell', 'ditto']
    },
    rates: {
      morning: [18, 8, 18, 8, 23, 10, 5, 10],
      day: [18, 8, 18, 8, 23, 10, 5, 10],
      dusk: [35, 15, 20, 20, 10],
      night: [35, 15, 20, 20, 10]
    },
    lv: [23, 30],
    weather: {
      rain: { visitors: { slowpoke: 100 } },
      fog: { visitors: { haunter: 100 } },
      wind: { visitors: { pidgeotto: 70, scyther: 30 } }
    }
  },
  {
    id: 'route15',
    name: 'Ruta 15',
    icon: '🌿',
    badges: 4,
    desc: 'Ruta 14 - Ciudad Fucsia.',
    isPlains: true,
    visibleInWorldMap: false,
    wild: {
      morning: ['oddish', 'gloom', 'bellsprout', 'weepinbell', 'venonat', 'pidgey', 'pidgeotto', 'ditto'],
      day: ['oddish', 'gloom', 'bellsprout', 'weepinbell', 'venonat', 'pidgey', 'pidgeotto', 'ditto'],
      dusk: ['venonat', 'venomoth', 'gloom', 'weepinbell', 'ditto'],
      night: ['venonat', 'venomoth', 'gloom', 'weepinbell', 'ditto']
    },
    rates: {
      morning: [18, 8, 18, 8, 23, 10, 5, 10],
      day: [18, 8, 18, 8, 23, 10, 5, 10],
      dusk: [35, 15, 20, 20, 10],
      night: [35, 15, 20, 20, 10]
    },
    lv: [22, 30],
    weather: {
      rain: { visitors: { gloom: 100 } },
      sun: { visitors: { tangela: 60, pinsir: 40 } }
    }
  },
  {
    id: 'route16',
    name: 'Ruta 16',
    icon: '🚴',
    badges: 4,
    desc: 'Ciudad Azulona - Camino de Bicis.',
    isPlains: true,
    visibleInWorldMap: false,
    wild: {
      morning: ['spearow', 'rattata', 'raticate', 'doduo'],
      day: ['spearow', 'rattata', 'raticate', 'doduo'],
      dusk: ['raticate', 'rattata', 'spearow', 'doduo'],
      night: ['raticate', 'rattata', 'spearow', 'doduo']
    },
    rates: {
      morning: [30, 30, 5, 35],
      day: [30, 30, 5, 35],
      dusk: [25, 35, 25, 15],
      night: [25, 35, 25, 15]
    },
    lv: [18, 22],
    weather: {
      wind: { visitors: { dodrio: 50, fearow: 50 } },
      fog: { visitors: { koffing: 60, gastly: 40 } }
    }
  },
  {
    id: 'route17',
    name: 'Ruta 17',
    icon: '🚴',
    badges: 4,
    desc: 'Camino de Bicis.',
    isPlains: true,
    visibleInWorldMap: false,
    wild: {
      morning: ['doduo', 'dodrio', 'spearow', 'fearow', 'rattata', 'raticate'],
      day: ['doduo', 'dodrio', 'spearow', 'fearow', 'rattata', 'raticate'],
      dusk: ['raticate', 'fearow', 'doduo', 'spearow'],
      night: ['raticate', 'fearow', 'doduo', 'spearow']
    },
    rates: {
      morning: [35, 5, 25, 5, 10, 20],
      day: [35, 5, 25, 5, 10, 20],
      dusk: [35, 20, 25, 20],
      night: [35, 20, 25, 20]
    },
    lv: [20, 29],
    weather: {
      wind: { visitors: { fearow: 50, dodrio: 50 } },
      fog: { visitors: { weezing: 100 } }
    }
  },
  {
    id: 'route18',
    name: 'Ruta 18',
    icon: '🚴',
    badges: 4,
    desc: 'Camino de Bicis - Ciudad Fucsia.',
    isPlains: true,
    visibleInWorldMap: false,
    wild: {
      morning: ['spearow', 'fearow', 'doduo', 'rattata', 'raticate'],
      day: ['spearow', 'fearow', 'doduo', 'rattata', 'raticate'],
      dusk: ['raticate', 'fearow', 'rattata', 'spearow'],
      night: ['raticate', 'fearow', 'rattata', 'spearow']
    },
    rates: {
      morning: [25, 15, 35, 15, 10],
      day: [25, 15, 35, 15, 10],
      dusk: [30, 25, 25, 20],
      night: [30, 25, 25, 20]
    },
    lv: [20, 27],
    surf: {
      pool: ['tentacool', 'tentacruel'],
      rates: [90, 10],
      lv: [5, 35]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['magikarp', 'krabby', 'horsea'], rates: [40, 35, 25], lv: [10, 18] },
      super: { pool: ['krabby', 'horsea', 'kingler', 'seadra', 'gyarados'], rates: [30, 25, 20, 15, 10], lv: [32, 40] }
    },
    weather: {
      wind: { visitors: { dodrio: 100 } },
      rain: { visitors: { slowpoke: 100 } }
    }
  },
  {
    id: 'route19',
    name: 'Ruta 19',
    icon: '🌊',
    badges: 5,
    desc: 'Ciudad Fucsia - Islas Espuma.',
    isCoastal: true,
    visibleInWorldMap: false,
    lv: [5, 40],
    surf: {
      pool: ['tentacool', 'tentacruel'],
      rates: [90, 10],
      lv: [5, 40]
    },
    fishing: {
      old: { pool: ['magikarp', 'tentacool'], rates: [80, 20], lv: [5, 8] },
      good: { pool: ['horsea', 'krabby', 'staryu', 'shellder'], rates: [35, 30, 20, 15], lv: [10, 20] },
      super: { pool: ['horsea', 'krabby', 'staryu', 'shellder', 'seadra', 'gyarados'], rates: [25, 20, 15, 15, 15, 10], lv: [32, 40] }
    },
    weather: {
      thunderstorm: { fishingVisitors: { gyarados: 60, starmie: 40 } },
      coldwave: { fishingVisitors: { seel: 50, shellder: 50 } }
    }
  },
  {
    id: 'route20',
    name: 'Ruta 20',
    icon: '🌊',
    badges: 6,
    desc: 'Islas Espuma - Isla Canela.',
    isCoastal: true,
    visibleInWorldMap: false,
    lv: [5, 40],
    surf: {
      pool: ['tentacool', 'tentacruel'],
      rates: [90, 10],
      lv: [5, 40]
    },
    fishing: {
      old: { pool: ['magikarp', 'tentacool'], rates: [80, 20], lv: [5, 8] },
      good: { pool: ['horsea', 'krabby', 'staryu', 'shellder'], rates: [30, 30, 20, 20], lv: [10, 20] },
      super: { pool: ['horsea', 'krabby', 'staryu', 'shellder', 'seadra', 'gyarados'], rates: [25, 20, 15, 15, 15, 10], lv: [32, 40] }
    },
    weather: {
      coldwave: { fishingVisitors: { seel: 40, dewgong: 40, lapras: 20 } }
    }
  },
  {
    id: 'route21',
    name: 'Ruta 21',
    icon: '🌊',
    badges: 7,
    desc: 'Isla Canela - Pueblo Paleta.',
    isCoastal: true,
    visibleInWorldMap: false,
    wild: {
      morning: ['tangela'],
      day: ['tangela'],
      dusk: ['tangela'],
      night: ['tangela']
    },
    rates: {
      morning: [100],
      day: [100],
      dusk: [100],
      night: [100]
    },
    lv: [17, 40],
    surf: {
      pool: ['tentacool', 'tentacruel'],
      rates: [90, 10],
      lv: [5, 40]
    },
    fishing: {
      old: { pool: ['magikarp', 'tentacool'], rates: [80, 20], lv: [5, 8] },
      good: { pool: ['horsea', 'krabby', 'staryu', 'shellder'], rates: [30, 30, 20, 20], lv: [10, 20] },
      super: { pool: ['horsea', 'krabby', 'staryu', 'shellder', 'seadra', 'gyarados'], rates: [25, 20, 15, 15, 15, 10], lv: [32, 40] }
    },
    weather: {
      sun: { visitors: { exeggutor: 100 } },
      thunderstorm: { fishingVisitors: { gyarados: 60, starmie: 40 } }
    }
  },
  {
    id: 'pallet_town',
    name: 'Pueblo Paleta',
    icon: '🏘️',
    badges: 0,
    desc: 'Orilla sur de Pueblo Paleta.',
    isCoastal: true,
    isUrban: true,
    visibleInWorldMap: false,
    lv: [5, 35],
    surf: {
      pool: ['tentacool'],
      rates: [100],
      lv: [5, 40]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['magikarp', 'poliwag', 'goldeen', 'krabby'], rates: [40, 25, 20, 15], lv: [5, 15] },
      super: { pool: ['poliwag', 'goldeen', 'krabby', 'horsea', 'shellder', 'gyarados'], rates: [25, 20, 20, 15, 10, 10], lv: [20, 35] }
    }
  },
  {
    id: 'viridian_city',
    name: 'Ciudad Verde',
    icon: '🏙️',
    badges: 0,
    desc: 'Estanque de Ciudad Verde.',
    isUrban: true,
    visibleInWorldMap: false,
    lv: [5, 35],
    surf: {
      pool: ['psyduck', 'golduck'],
      rates: [85, 15],
      lv: [20, 40]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['magikarp', 'poliwag', 'goldeen'], rates: [50, 25, 25], lv: [5, 15] },
      super: { pool: ['poliwag', 'goldeen', 'poliwhirl', 'gyarados'], rates: [40, 30, 20, 10], lv: [25, 35] }
    }
  },
  {
    id: 'pewter_city',
    name: 'Ciudad Plateada',
    icon: '🪨',
    badges: 0,
    desc: 'Ciudad de piedra al pie del Mt. Moon.',
    isUrban: true,
    visibleInWorldMap: false,
    lv: [1, 1]
  },
  {
    id: 'cerulean_city',
    name: 'Ciudad Celeste',
    icon: '🏙️',
    badges: 1,
    desc: 'Canales de Ciudad Celeste.',
    isUrban: true,
    visibleInWorldMap: false,
    lv: [5, 35],
    surf: {
      pool: ['psyduck', 'golduck'],
      rates: [85, 15],
      lv: [20, 40]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['magikarp', 'poliwag', 'goldeen', 'krabby'], rates: [40, 25, 20, 15], lv: [5, 15] },
      super: { pool: ['poliwag', 'goldeen', 'krabby', 'horsea', 'seaking', 'gyarados'], rates: [25, 20, 15, 15, 15, 10], lv: [33, 40] }
    }
  },
  {
    id: 'vermilion_city',
    name: 'Ciudad Carmín',
    icon: '⚓',
    badges: 2,
    desc: 'Muelle de Ciudad Carmín.',
    isCoastal: true,
    isUrban: true,
    visibleInWorldMap: false,
    lv: [5, 35],
    surf: {
      pool: ['tentacool', 'tentacruel'],
      rates: [90, 10],
      lv: [5, 40]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['magikarp', 'krabby', 'shellder', 'horsea'], rates: [35, 25, 20, 20], lv: [5, 15] },
      super: { pool: ['krabby', 'shellder', 'horsea', 'staryu', 'gyarados'], rates: [25, 25, 20, 18, 12], lv: [20, 35] }
    }
  },
  {
    id: 'lavender_town',
    name: 'Pueblo Lavanda',
    icon: '👻',
    badges: 2,
    desc: 'Pueblo tranquilo donde se alza la Torre Pokémon.',
    isUrban: true,
    visibleInWorldMap: false,
    lv: [1, 1]
  },
  {
    id: 'celadon_city',
    name: 'Ciudad Azulona',
    icon: '🏙️',
    badges: 3,
    desc: 'Estanque de Ciudad Azulona.',
    isUrban: true,
    visibleInWorldMap: false,
    lv: [5, 40],
    surf: {
      pool: ['psyduck', 'grimer', 'muk'],
      rates: [50, 40, 10],
      lv: [15, 40]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['magikarp', 'poliwag', 'goldeen', 'slowpoke'], rates: [40, 25, 20, 15], lv: [5, 15] },
      super: { pool: ['poliwag', 'grimer', 'slowpoke', 'poliwhirl', 'muk'], rates: [30, 25, 20, 15, 10], lv: [38, 44] }
    }
  },
  {
    id: 'saffron_city',
    name: 'Ciudad Azafrán',
    icon: '🏙️',
    badges: 3,
    desc: 'Metrópolis central de Kanto.',
    isUrban: true,
    visibleInWorldMap: false,
    lv: [1, 1]
  },
  {
    id: 'fuchsia_city',
    name: 'Ciudad Fucsia',
    icon: '🏙️',
    badges: 4,
    desc: 'Estanque de Ciudad Fucsia.',
    isUrban: true,
    visibleInWorldMap: false,
    lv: [5, 35],
    surf: {
      pool: ['magikarp'],
      rates: [100],
      lv: [5, 25]
    },
    fishing: {
      old: { pool: ['magikarp'], rates: [100], lv: [5, 5] },
      good: { pool: ['magikarp', 'poliwag', 'goldeen'], rates: [40, 30, 30], lv: [5, 15] },
      super: { pool: ['poliwag', 'goldeen', 'seaking', 'gyarados'], rates: [35, 30, 20, 15], lv: [33, 40] }
    }
  },
  {
    id: 'cinnabar_island',
    name: 'Isla Canela',
    icon: '🌋',
    badges: 6,
    desc: 'Costa de Isla Canela.',
    isCoastal: true,
    isUrban: true,
    visibleInWorldMap: false,
    lv: [5, 40],
    surf: {
      pool: ['tentacool', 'tentacruel'],
      rates: [90, 10],
      lv: [5, 40]
    },
    fishing: {
      old: { pool: ['magikarp', 'tentacool'], rates: [80, 20], lv: [5, 8] },
      good: { pool: ['horsea', 'krabby', 'staryu', 'shellder'], rates: [30, 30, 20, 20], lv: [10, 20] },
      super: { pool: ['horsea', 'krabby', 'staryu', 'shellder', 'seadra', 'gyarados'], rates: [25, 20, 15, 15, 15, 10], lv: [32, 40] }
    }
  }
];

export const FIRE_RED_MAPS: MapLocation[] = RAW_FIRE_RED_MAPS.map((m) => ({
  ...m,
  trainerChances: m.trainerChances ?? ROUTE_TRAINER_CHANCES[m.id]
}));

export const MAPS_BY_ROUTE_ID: Record<MapRouteId, MapLocation> = Object.freeze(
  Object.fromEntries(FIRE_RED_MAPS.map((m) => [m.id, m])) as Record<MapRouteId, MapLocation>
);

export const VISIBLE_WORLD_MAPS: readonly MapLocation[] = Object.freeze(
  FIRE_RED_MAPS.filter((m) => m.visibleInWorldMap !== false)
);

export function getMapLocationById(routeId: MapRouteId): MapLocation {
  const cleanId = requireMapRouteId(routeId);
  const resolvedId: MapRouteId = cleanId === 'gym' ? 'stadium' : cleanId;
  const loc = MAPS_BY_ROUTE_ID[resolvedId];
  if (!loc) throw new Error(`[maps] Mapa no encontrado: "${routeId}"`);
  return loc;
}
