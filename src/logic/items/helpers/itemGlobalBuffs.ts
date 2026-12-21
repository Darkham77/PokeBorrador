import type { DisplayText } from '@francogp/auditor';

import {
  BUFF_DURATION_10_MIN_SEC,
  BUFF_DURATION_20_MIN_SEC,
  BUFF_DURATION_30_MIN_SEC,
  BUFF_DURATION_40_MIN_SEC,
  BUFF_DURATION_60_MIN_SEC
} from '@/logic/constants/items';
import { useBuffsStore } from '@/stores/battle/buffs';
import type { ItemEffectResult } from '@/types/inventory/items';
import type { GameState } from '@/types/system/game';

const stateEffect = (fn: (s: GameState) => ItemEffectResult) => (p: unknown) => fn(p as GameState);

export const GLOBAL_BUFF_EFFECTS: Record<DisplayText, (p: unknown) => ItemEffectResult> = {
  // open-record: Generic key-value data dictionary container
  fishingrod: stateEffect((_state) => {
    useBuffsStore().addBuff('fishing-rod', BUFF_DURATION_20_MIN_SEC, 'standard');
    return { success: true, message: 'activó una Caña de pescar (20 min)' };
  }),
  fishingrodgood: stateEffect((_state) => {
    useBuffsStore().addBuff('fishing-rod', BUFF_DURATION_40_MIN_SEC, 'good');
    return { success: true, message: 'activó una Caña Buena (40 min)' };
  }),
  fishingrodsuper: stateEffect((_state) => {
    useBuffsStore().addBuff('fishing-rod', BUFF_DURATION_60_MIN_SEC, 'super');
    return { success: true, message: 'activó la Supercaña (60 min)' };
  }),
  pickaxe: stateEffect((_state) => {
    useBuffsStore().addBuff('pickaxe', BUFF_DURATION_20_MIN_SEC, 'standard');
    return { success: true, message: 'activó un Pico de excavación (20 min)' };
  }),
  pickaxesilver: stateEffect((_state) => {
    useBuffsStore().addBuff('pickaxe', BUFF_DURATION_40_MIN_SEC, 'good');
    return { success: true, message: 'activó un Pico Bueno (40 min)' };
  }),
  pickaxegold: stateEffect((_state) => {
    useBuffsStore().addBuff('pickaxe', BUFF_DURATION_60_MIN_SEC, 'super');
    return { success: true, message: 'activó el Superpico (60 min)' };
  }),
  brush: stateEffect((_state) => {
    useBuffsStore().addBuff('brush', BUFF_DURATION_20_MIN_SEC, 'standard');
    return { success: true, message: 'activó un Pincel de excavación (20 min)' };
  }),
  brushgood: stateEffect((_state) => {
    useBuffsStore().addBuff('brush', BUFF_DURATION_40_MIN_SEC, 'good');
    return { success: true, message: 'activó un Pincel Bueno (40 min)' };
  }),
  brushsuper: stateEffect((_state) => {
    useBuffsStore().addBuff('brush', BUFF_DURATION_60_MIN_SEC, 'super');
    return { success: true, message: 'activó el Superpincel (60 min)' };
  }),
  repel: stateEffect((_state) => {
    useBuffsStore().addBuff('repel', BUFF_DURATION_10_MIN_SEC);
    return { success: true, message: 'activó un Repelente (10 min)' };
  }),
  superrepel: stateEffect((_state) => {
    useBuffsStore().addBuff('repel', BUFF_DURATION_20_MIN_SEC);
    return { success: true, message: 'activó un Superrepelente (20 min)' };
  }),
  maxrepel: stateEffect((_state) => {
    useBuffsStore().addBuff('repel', BUFF_DURATION_30_MIN_SEC);
    return { success: true, message: 'activó un Máximo Repelente (30 min)' };
  }),
  ticketshiny: stateEffect((_state) => {
    useBuffsStore().addBuff('shiny', BUFF_DURATION_60_MIN_SEC);
    return { success: true, message: 'activó el Ticket Shiny (60 min)' };
  }),
  amuletcoin: stateEffect((_state) => {
    useBuffsStore().addBuff('amulet', BUFF_DURATION_60_MIN_SEC);
    return { success: true, message: 'activó la Moneda Amuleto (60 min)' };
  }),
  luckyegg: stateEffect((_state) => {
    useBuffsStore().addBuff('lucky-egg', BUFF_DURATION_30_MIN_SEC);
    return { success: true, message: 'activó un Huevo Suerte (30 min)' };
  }),
  ticketsafari: stateEffect((_state) => {
    useBuffsStore().addBuff('safari', BUFF_DURATION_30_MIN_SEC);
    return { success: true, message: 'activó el Ticket Safari (30 min)' };
  }),
  ticketcerulean: stateEffect((_state) => {
    useBuffsStore().addBuff('cerulean', BUFF_DURATION_30_MIN_SEC);
    return { success: true, message: 'activó el Ticket Cueva Celeste (30 min)' };
  }),
  ticketarticuno: stateEffect((_state) => {
    useBuffsStore().addBuff('articuno', BUFF_DURATION_30_MIN_SEC);
    return { success: true, message: 'activó el Ticket Articuno (30 min)' };
  }),
  ticketmewtwo: stateEffect((_state) => {
    useBuffsStore().addBuff('mewtwo', BUFF_DURATION_30_MIN_SEC);
    return { success: true, message: 'activó el Ticket Mewtwo (30 min)' };
  }),
  ivscanner: stateEffect((_state) => {
    useBuffsStore().addBuff('iv-scanner', BUFF_DURATION_60_MIN_SEC);
    return { success: true, message: 'activó el Escáner de IVs (60 min)' };
  }),
  incensefire: stateEffect((_state) => {
    useBuffsStore().addBuff('incense', BUFF_DURATION_30_MIN_SEC, 'incensefire');
    return { success: true, message: 'activó el Incienso Fuego (30 min)' };
  }),
  incensewater: stateEffect((_state) => {
    useBuffsStore().addBuff('incense', BUFF_DURATION_30_MIN_SEC, 'incensewater');
    return { success: true, message: 'activó el Incienso Agua (30 min)' };
  }),
  incensegrass: stateEffect((_state) => {
    useBuffsStore().addBuff('incense', BUFF_DURATION_30_MIN_SEC, 'incensegrass');
    return { success: true, message: 'activó el Incienso Planta (30 min)' };
  }),
  incensenormal: stateEffect((_state) => {
    useBuffsStore().addBuff('incense', BUFF_DURATION_30_MIN_SEC, 'incensenormal');
    return { success: true, message: 'activó el Incienso Normal (30 min)' };
  }),
  incenseghost: stateEffect((_state) => {
    useBuffsStore().addBuff('incense', BUFF_DURATION_30_MIN_SEC, 'incenseghost');
    return { success: true, message: 'activó el Incienso Fantasma (30 min)' };
  }),
  incensepsychic: stateEffect((_state) => {
    useBuffsStore().addBuff('incense', BUFF_DURATION_30_MIN_SEC, 'incensepsychic');
    return { success: true, message: 'activó el Incienso Psíquico (30 min)' };
  })
};
