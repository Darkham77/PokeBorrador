export const RADIO_BROADCAST_KINDS = [
  'guardian',
  'swarm',
  'world_event',
  'faction',
  'roaming_bird',
  'postgame_anomaly'
] as const;
export type RadioBroadcastKind = (typeof RADIO_BROADCAST_KINDS)[number];

export type RadioBroadcastAccent = 'danger' | 'info' | 'warning' | 'gold';

export type RadioBroadcastPayload =
  | {
      readonly kind: 'guardian';
      readonly speciesName: string;
      readonly routeName: string;
    }
  | {
      readonly kind: 'swarm';
      readonly speciesName: string;
      readonly routeName: string;
    }
  | {
      readonly kind: 'world_event';
      readonly eventName: string;
      readonly summary?: string;
    }
  | {
      readonly kind: 'faction';
      readonly factionName: string;
      readonly routeName: string;
      readonly action: 'captured' | 'lost';
    }
  | {
      readonly kind: 'roaming_bird';
      readonly birdName: string;
      readonly hint: string;
    }
  | {
      readonly kind: 'postgame_anomaly';
    };

export interface RadioBroadcastMessage {
  readonly id: string;
  readonly kind: RadioBroadcastKind;
  readonly badge: string;
  readonly message: string;
  readonly accent: RadioBroadcastAccent;
  readonly durationSec: number;
}

const MIN_DURATION_SEC = 9;
const MAX_DURATION_SEC = 18;
const CHARS_PER_SEC = 11;

const GUARDIAN_TEMPLATES: readonly ((species: string, route: string) => string)[] = [
  (species, route) =>
    `Me acaban de avisar que un ${species} enorme que impone y aleja a los demás fue visto en ${route}. ¡Tengan cuidado!`,
  (species, route) =>
    `¡Atención, entrenadores! Reportan desde ${route} a un ${species} furioso marcando territorio. ¡Vayan bien preparados!`,
  (species, route) =>
    `Último momento en la región: un ${species} fuera de lo común tomó el control de ${route}. Solo para valientes.`
];

const SWARM_TEMPLATES: readonly ((species: string, route: string) => string)[] = [
  (species, route) =>
    `¡Aviso para viajeros! Varios entrenadores reportan una manada inusual de ${species} cruzando ${route}.`,
  (species, route) =>
    `Curioso fenómeno en ${route}: los guardabosques cuentan decenas de ${species} reuniéndose en la zona.`,
  (species, route) =>
    `Si están buscando un ${species}, este es el momento: acaban de avistar una gran bandada por ${route}.`
];

const WORLD_EVENT_TEMPLATES: readonly ((eventName: string, summary?: string) => string)[] = [
  (eventName, summary) =>
    summary
      ? `¡Transmisión especial! Acaba de comenzar ${eventName}. ${summary}`
      : `¡Transmisión especial! Acaba de comenzar ${eventName} en toda la región.`,
  (eventName, summary) =>
    summary
      ? `¡Atención, Kanto! Se activó el evento ${eventName}. ${summary}`
      : `¡Atención, Kanto! Se activó el evento ${eventName}. ¡A aprovecharlo!`,
  (eventName, summary) =>
    summary
      ? `Boletín de último momento: ya está en marcha ${eventName}. ${summary}`
      : `Boletín de último momento: ya está en marcha ${eventName}. ¡Salgan a explorar!`
];

const FACTION_CAPTURED_TEMPLATES: readonly ((faction: string, route: string) => string)[] = [
  (faction, route) => `¡Alerta de territorio! ${faction} acaba de tomar el control de ${route}.`,
  (faction, route) =>
    `Los vigías informan movimientos en ${route}: ahora la zona responde a ${faction}.`
];

const FACTION_LOST_TEMPLATES: readonly ((faction: string, route: string) => string)[] = [
  (faction, route) => `Cambio de bandera en ${route}: ${faction} perdió el dominio de la zona.`,
  (faction, route) => `Noticias del frente: ${faction} fue desplazado de ${route} hace instantes.`
];

const ROAMING_BIRD_TEMPLATES: readonly ((birdName: string, hint: string) => string)[] = [
  (birdName, hint) =>
    `¡Avistamiento en el cielo de Kanto! Radar atmosférico detecta a ${birdName} sobrevolando ${hint}.`,
  (birdName, hint) =>
    `Boletín aéreo: una silueta legendaria de ${birdName} fue divisada cerca de ${hint}. ¡Sigan las pistas!`
];

const POSTGAME_ANOMALY_TEMPLATES: readonly (() => string)[] = [
  () =>
    '¡Interferencias psíquicas en Ciudad Celeste! Se detectó una energía colosal en la entrada de Cueva Celeste.'
];

let sequenceCounter = 0;

function pickTemplate<T>(list: readonly T[], index?: number): T {
  const safeIndex =
    index !== undefined && Number.isFinite(index)
      ? Math.abs(Math.floor(index)) % list.length
      : Math.floor(Math.random() * list.length);
  return list[safeIndex]!;
}

function estimateBroadcastDurationSec(message: string): number {
  const raw = Math.ceil(message.length / CHARS_PER_SEC) + 2;
  return Math.max(MIN_DURATION_SEC, Math.min(MAX_DURATION_SEC, raw));
}

export function formatRadioBroadcast(
  payload: RadioBroadcastPayload,
  templateIndex?: number
): RadioBroadcastMessage {
  sequenceCounter += 1;
  const id = `radio-${sequenceCounter}`;

  if (payload.kind === 'guardian') {
    const message = pickTemplate(GUARDIAN_TEMPLATES, templateIndex)(
      payload.speciesName,
      payload.routeName
    );
    return {
      id,
      kind: 'guardian',
      badge: 'ALERTA',
      message,
      accent: 'danger',
      durationSec: estimateBroadcastDurationSec(message)
    };
  }

  if (payload.kind === 'swarm') {
    const message = pickTemplate(SWARM_TEMPLATES, templateIndex)(
      payload.speciesName,
      payload.routeName
    );
    return {
      id,
      kind: 'swarm',
      badge: 'MANADA',
      message,
      accent: 'info',
      durationSec: estimateBroadcastDurationSec(message)
    };
  }

  if (payload.kind === 'world_event') {
    const message = pickTemplate(WORLD_EVENT_TEMPLATES, templateIndex)(
      payload.eventName,
      payload.summary
    );
    return {
      id,
      kind: 'world_event',
      badge: 'EVENTO',
      message,
      accent: 'gold',
      durationSec: estimateBroadcastDurationSec(message)
    };
  }

  if (payload.kind === 'roaming_bird') {
    const message = pickTemplate(ROAMING_BIRD_TEMPLATES, templateIndex)(
      payload.birdName,
      payload.hint
    );
    return {
      id,
      kind: 'roaming_bird',
      badge: 'AVE ERRANTE',
      message,
      accent: 'info',
      durationSec: estimateBroadcastDurationSec(message)
    };
  }

  if (payload.kind === 'postgame_anomaly') {
    const message = pickTemplate(POSTGAME_ANOMALY_TEMPLATES, templateIndex)();
    return {
      id,
      kind: 'postgame_anomaly',
      badge: 'ANOMALÍA',
      message,
      accent: 'danger',
      durationSec: estimateBroadcastDurationSec(message)
    };
  }

  const list = payload.action === 'captured' ? FACTION_CAPTURED_TEMPLATES : FACTION_LOST_TEMPLATES;
  const message = pickTemplate(list, templateIndex)(payload.factionName, payload.routeName);
  return {
    id,
    kind: 'faction',
    badge: 'TERRITORIO',
    message,
    accent: 'warning',
    durationSec: estimateBroadcastDurationSec(message)
  };
}
