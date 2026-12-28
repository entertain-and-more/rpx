import type {
  AgentConfig,
  Character,
  ChatMessage,
  DayPhase,
  DiceRollResult,
  Mission,
  RoadDef,
  SessionState,
  StateAction,
  SubMap,
  TranscriptEntry,
  VehicleDef,
} from './types.ts';

export function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function formatDirectSpeech(
  rawText: string,
  locationKind?: string
): {
  text: string;
  directSpeechVerb?: string;
  directSpeechQuote?: string;
} {
  const trimmed = rawText.trim();
  const quoteMatch = trimmed.match(/^[„"](.+?)[“"]$/);
  if (!quoteMatch) {
    return { text: trimmed };
  }

  let quote = quoteMatch[1].trim();
  if (quote.length > 0) {
    quote = quote.charAt(0).toUpperCase() + quote.slice(1);
  }

  let verb = 'sagt';
  const lower = quote.toLowerCase();
  if (quote.endsWith('?')) {
    verb = 'fragt';
  } else if (quote.endsWith('!') || lower.includes('vorsicht') || lower.includes('halt')) {
    verb = 'ruft';
  } else if (
    lower.includes('angst') ||
    lower.includes('leise') ||
    lower.includes('psst') ||
    locationKind === 'ruin' ||
    locationKind === 'dungeon'
  ) {
    verb = 'flüstert';
  } else if (lower.includes('hmm') || lower.includes('vielleicht')) {
    verb = 'murmelt';
  }

  return {
    text: `${verb}: „${quote}“`,
    directSpeechVerb: verb,
    directSpeechQuote: quote,
  };
}

export function rollDice(
  expression: string,
  actor: string,
  options?: { threshold?: number; label?: string; rng?: () => number }
): DiceRollResult {
  const clean = expression.trim().toLowerCase().replace(/\s+/g, '');
  const match = clean.match(/^(\d{1,2})?[dw](\d{1,3})([+-]\d{1,3})?$/);
  const count = Math.max(1, Math.min(20, match?.[1] ? parseInt(match[1], 10) : 1));
  const sides = Math.max(2, Math.min(1000, match?.[2] ? parseInt(match[2], 10) : 20));
  const modifier = match?.[3] ? parseInt(match[3], 10) : 0;
  const rng = options?.rng ?? Math.random;

  const rolls: number[] = [];
  for (let i = 0; i < count; i++) {
    rolls.push(Math.floor(rng() * sides) + 1);
  }
  const total = rolls.reduce((sum, r) => sum + r, 0) + modifier;
  const threshold = options?.threshold;
  const success = typeof threshold === 'number' ? total >= threshold : undefined;

  return {
    id: createId('roll'),
    actor,
    expression: `${count}W${sides}${modifier === 0 ? '' : modifier > 0 ? `+${modifier}` : modifier}`,
    rolls,
    modifier,
    total,
    threshold,
    success,
    label: options?.label,
    timestamp: new Date().toISOString(),
  };
}

export function sortMissions(missions: Mission[]): Mission[] {
  const rank: Record<Mission['status'], number> = {
    active: 0,
    completed: 1,
    failed: 2,
  };
  return [...missions].sort((a, b) => rank[a.status] - rank[b.status]);
}

export function sanitizeWidgetContent(kind: 'html' | 'svg' | 'image', content: string): string {
  const trimmed = content.trim();
  if (kind === 'image') {
    if (
      trimmed.startsWith('/src/assets/') ||
      trimmed.startsWith('/assets/') ||
      trimmed.startsWith('/uploads/') ||
      trimmed.startsWith('data:image/') ||
      /^https?:\/\//i.test(trimmed)
    ) {
      return trimmed;
    }
    throw new Error('Ungültige Bild-URL für Widget.');
  }
  // Remove javascript: href/src attempts while allowing benign interactive SVG/HTML inside sandboxed iframe
  return trimmed.replace(/javascript\s*:/gi, 'blocked:');
}

export function isInterjectionAllowed(
  agents: AgentConfig,
  nowMs: number = Date.now()
): { allowed: boolean; reason?: string } {
  if (agents.interjectionMode === 'off') {
    return { allowed: false, reason: 'Einmischen der KI ist deaktiviert (nur Transkript & Chronist).' };
  }
  if (agents.lastInterjectionAt) {
    const elapsedSec = (nowMs - Date.parse(agents.lastInterjectionAt)) / 1000;
    const cooldown = Math.max(0, agents.interjectionCooldownSec ?? 12);
    if (Number.isFinite(elapsedSec) && elapsedSec >= 0 && elapsedSec < cooldown) {
      return {
        allowed: false,
        reason: `Pause aktiv (${Math.ceil(cooldown - elapsedSec)}s verbleibend, damit die KI nicht unterbricht).`,
      };
    }
  }
  return { allowed: true };
}

export function countUnanalyzedTranscript(transcript: TranscriptEntry[] | undefined): number {
  if (!Array.isArray(transcript)) return 0;
  return transcript.filter((t) => !t.analyzedByChronist).length;
}

export function parseInGameTime(
  timeStr: string,
  dayLengthHours = 24
): { day: number; hour: number; minute: number } {
  const safeDayLen = Math.max(4, Math.min(72, Math.round(dayLengthHours || 24)));
  const match = timeStr.match(/Tag\s*(\d+)\s*,\s*(\d{1,2}):(\d{2})/i);
  if (!match) {
    return { day: 1, hour: Math.min(12, safeDayLen - 1), minute: 0 };
  }
  const day = Math.max(1, parseInt(match[1], 10));
  const hour = Math.max(0, Math.min(safeDayLen - 1, parseInt(match[2], 10)));
  const minute = Math.max(0, Math.min(59, parseInt(match[3], 10)));
  return { day, hour, minute };
}

export function formatInGameTime(day: number, hour: number, minute: number): string {
  return `Tag ${day}, ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function computeDayPhase(
  hour: number,
  dayLengthHours = 24,
  daylightHours = 13
): DayPhase {
  const safeDayLen = Math.max(4, dayLengthHours || 24);
  const safeLight = Math.max(1, Math.min(safeDayLen - 1, daylightHours || 12));
  const nightHours = safeDayLen - safeLight;
  const sunrise = nightHours / 2;
  const sunset = sunrise + safeLight;

  if ((hour >= sunrise - 1 && hour < sunrise + 1) || (hour >= sunset - 1 && hour < sunset + 1)) {
    return 'dusk';
  }
  if (hour >= sunrise + 1 && hour < sunset - 1) {
    return 'day';
  }
  return 'night';
}

export interface TravelPlanResult {
  distanceKm: number;
  effectiveSpeedKmh: number;
  durationHours: number;
  durationMinutes: number;
  durationLabel: string;
  consumptionNote: string;
  wearNote: string;
}

export function calculateMapDistanceKm(
  locA: { x: number; y: number },
  locB: { x: number; y: number },
  mapScaleKmPerCm: number
): number {
  const cm = Math.hypot(locB.x - locA.x, locB.y - locA.y) * 0.25;
  const scale = Math.max(0.1, mapScaleKmPerCm || 1);
  return Math.max(0.5, Number((cm * scale).toFixed(1)));
}

export function calculateTravelPlan(params: {
  distanceKm: number;
  vehicle?: VehicleDef;
  road?: RoadDef;
  wearSimulation?: boolean;
  speedMode?: 'min' | 'avg' | 'max';
}): TravelPlanResult {
  const distanceKm = Math.max(0.1, Number(params.distanceKm) || 1);
  const mode = params.speedMode ?? 'avg';
  const baseSpeed = params.vehicle
    ? mode === 'min'
      ? params.vehicle.minSpeedKmh
      : mode === 'max'
        ? params.vehicle.maxSpeedKmh
        : params.vehicle.avgSpeedKmh
    : mode === 'min'
      ? 3
      : mode === 'max'
        ? 6
        : 4.5;

  const resistance = params.road ? Math.max(0.5, params.road.rollingResistance || 1) : 1;
  const wearFactor =
    params.wearSimulation && params.road ? 1 + Math.max(0, params.road.weatheringPerYear) * 0.025 : 1;

  const effectiveSpeedKmh = Math.max(1, Number((baseSpeed / (resistance * wearFactor)).toFixed(1)));
  const durationHours = Number((distanceKm / effectiveSpeedKmh).toFixed(2));
  const durationMinutes = Math.max(5, Math.round(durationHours * 60));
  const wholeHours = Math.floor(durationMinutes / 60);
  const remMins = durationMinutes % 60;
  const durationLabel = wholeHours > 0 ? `${wholeHours} Std ${remMins} Min` : `${remMins} Min`;

  const consumptionNote = params.vehicle
    ? `${params.vehicle.name} (${params.vehicle.fuelType}): ${params.vehicle.consumptionPerKm}`
    : 'Zu Fuß · Proviant & Wasser nach Marschdauer';

  const wearNote =
    params.wearSimulation && params.road
      ? `Verschleiß aktiv (${params.road.name}: Verwitterung ${params.road.weatheringPerYear}/Jahr, Rollwiderstand ${params.road.rollingResistance}×)`
      : params.road
        ? `Straße: ${params.road.name} (Rollwiderstand ${params.road.rollingResistance}×)`
        : 'Querfeldein / Freie Route';

  return {
    distanceKm: Number(distanceKm.toFixed(1)),
    effectiveSpeedKmh,
    durationHours,
    durationMinutes,
    durationLabel,
    consumptionNote,
    wearNote,
  };
}

export type StateViewer =
  | { role: 'gm' }
  | { role: 'stage' }
  | { role: 'player'; characterId: string };

export function isPrivateChatMessage(
  msg: Pick<ChatMessage, 'isPrivate' | 'role'>
): boolean {
  return Boolean(msg.isPrivate || msg.role === 'whisper');
}

function matchesViewerId(value: string | undefined, characterId: string): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed === characterId;
}

function resolveUniqueCharacterId(
  characters: Character[],
  explicitId: string | undefined,
  fallbackValue: string | undefined,
  allowLookup: boolean
): string | undefined {
  if (typeof explicitId === 'string') {
    const trimmed = explicitId.trim();
    if (trimmed) return trimmed;
  }
  if (!allowLookup || typeof fallbackValue !== 'string') {
    return undefined;
  }
  const trimmedFallback = fallbackValue.trim();
  if (!trimmedFallback) return undefined;
  const byId = characters.find((c) => c.id === trimmedFallback);
  if (byId) return byId.id;
  const normalized = trimmedFallback.toLowerCase();
  const byName = characters.filter((c) => c.name.trim().toLowerCase() === normalized);
  return byName.length === 1 ? byName[0].id : undefined;
}

export function isChatMessageVisibleToViewer(
  msg: ChatMessage,
  viewer: StateViewer,
  _characters?: Character[]
): boolean {
  if (viewer.role === 'gm') {
    return true;
  }
  if (!isPrivateChatMessage(msg)) {
    return true;
  }
  if (viewer.role !== 'player') {
    return false;
  }
  return (
    matchesViewerId(msg.senderCharacterId, viewer.characterId) ||
    matchesViewerId(msg.recipientCharacterId, viewer.characterId)
  );
}

/** Sub maps are always embedded, so showing one never makes a player's device load a foreign address. */
export function subMapImageSrc(map: SubMap): string {
  return `data:image/jpeg;base64,${encodeURI(map.image.slice(map.image.indexOf(',') + 1))}`;
}

function isUsableSubMap(map: SubMap): boolean {
  return (
    typeof map?.id === 'string' &&
    map.id !== '' &&
    typeof map.name === 'string' &&
    map.name !== '' &&
    typeof map.image === 'string' &&
    /^data:image\/(png|jpeg|webp|gif);base64,[\w+/=]+$/.test(map.image)
  );
}

/** Drops unusable sub maps and sends everything on a missing one back to the world map. */
export function repairSubMaps(state: SessionState): SessionState {
  const subMaps = Array.isArray(state.world.subMaps)
    ? state.world.subMaps.filter(isUsableSubMap)
    : undefined;
  const isKnown = (id?: string) => !id || !!subMaps?.some((m) => m.id === id);
  return {
    ...state,
    world: { ...state.world, subMaps },
    stage: isKnown(state.stage.activeMapId)
      ? state.stage
      : { ...state.stage, activeMapId: undefined },
    locations: state.locations.map((l) => (isKnown(l.mapId) ? l : { ...l, mapId: undefined })),
    characters: state.characters.map((c) =>
      isKnown(c.mapId) ? c : { ...c, mapId: undefined, mapX: undefined, mapY: undefined }
    ),
  };
}

export function filterStateForViewer(
  state: SessionState,
  viewer: StateViewer
): SessionState {
  if (viewer.role === 'gm') {
    return state;
  }
  const ownId = viewer.role === 'player' ? viewer.characterId : undefined;
  // Without a PIN anyone may pick the character on /play, so there is nothing to protect
  const openCharacterIds = new Set(
    state.characters.filter((c) => c.category === 'pc' && !c.hasPin).map((c) => c.id)
  );
  const shownWidget =
    state.stage.mode === 'widget'
      ? state.widgets.find((w) => w.id === state.stage.activeWidgetId) ?? state.widgets[0]
      : undefined;
  // Other sub maps and the places on them would give away what is still ahead
  const shownMapId = state.stage.mode === 'map' ? state.stage.activeMapId : undefined;
  const publicCharacters = state.characters.map((c) =>
    !c.mapId || c.mapId === shownMapId
      ? c
      : { ...c, mapId: undefined, mapX: undefined, mapY: undefined }
  );
  const shownItem =
    state.stage.mode === 'item'
      ? state.uniqueItems.find((i) => i.id === state.stage.activeItemId) ?? state.uniqueItems[0]
      : undefined;
  return {
    ...state,
    chat: state.chat.filter((msg) =>
      isChatMessageVisibleToViewer(msg, viewer, state.characters)
    ),
    // GM-only material: table transcript, plot notes, archive, AI instructions
    transcript: [],
    plotLog: [],
    snapshots: [],
    agents: {
      ...state.agents,
      impulses: [],
      systemPrompts: {
        gm: '',
        interactionModule: '',
        worldDesigner: '',
        biograph: '',
        soloRole1: '',
        soloRole2: '',
      },
    },
    // Prepared widgets and handouts stay hidden until the GM shows them
    widgets: shownWidget ? [shownWidget] : [],
    stage: { ...state.stage, activeMapId: shownMapId },
    world: {
      ...state.world,
      subMaps: state.world.subMaps?.filter((m) => m.id === shownMapId),
    },
    locations: state.locations
      .filter((l) => !l.mapId || l.mapId === shownMapId || l.id === state.stage.activeLocationId)
      .map((l) => ({
        ...l,
        // Not undefined: that would put the current place on the world map
        mapId: l.mapId && l.mapId !== shownMapId ? 'hidden' : l.mapId,
        handouts: [],
        triggers: {},
      })),
    typicalItems: [],
    uniqueItems: state.uniqueItems.filter(
      (item) =>
        item === shownItem ||
        (item.ownerType === 'character' &&
          (item.ownerId === ownId || openCharacterIds.has(item.ownerId)))
    ),
    characters: publicCharacters.map((c) =>
      c.id === ownId
        ? c
        : {
            ...c,
            dossier: {
              ...c.dossier,
              temperament: '',
              strengths: [],
              weaknesses: [],
              preferences: '',
              motivations: '',
              background: '',
              discoveredFacts: [],
            },
          }
    ),
    // A personal mission of a PIN-protected character is only for that player
    missions: state.missions.filter(
      (m) =>
        m.scope === 'group' ||
        m.assigneeId === ownId ||
        !state.characters.some((c) => c.id === m.assigneeId && c.hasPin)
    ),
  };
}

export function buildDeltaContext(
  state: SessionState,
  options?: { sinceIndex?: number; maxMessages?: number }
): {
  briefingText: string;
  structured: Record<string, unknown>;
  estimatedTokens: number;
  fullHistoryTokens: number;
  savedPercent: number;
} {
  const sinceIndex = options?.sinceIndex ?? Math.max(0, state.chat.length - (options?.maxMessages ?? 10));
  const deltaMessages = state.chat.slice(sinceIndex).filter((m) => !isPrivateChatMessage(m));
  const activeLoc = state.locations.find((l) => l.id === state.stage.activeLocationId);
  const activeChars = state.characters.filter((c) => c.active);
  const activeMissions = sortMissions(state.missions).filter((m) => m.status === 'active');
  const locItems = state.uniqueItems.filter(
    (i) => i.ownerType === 'location' && i.ownerId === activeLoc?.id
  );

  const structured = {
    world: {
      name: state.world.name,
      theme: state.world.genreTheme,
      time: state.world.inGameTime,
      dayPhase: state.stage.dayPhase,
      activeAdapters: {
        combat: state.rules.combatEnabled,
        survival: state.rules.survivalEnabled,
        travel: state.rules.travelEnabled,
        nations: state.rules.nationsEnabled,
      },
    },
    currentLocation: activeLoc
      ? {
          id: activeLoc.id,
          name: activeLoc.name,
          view: state.stage.viewLevel,
          summary: activeLoc.summary,
          uniqueItemsHere: locItems.map((i) => ({ id: i.id, name: i.name })),
        }
      : null,
    activeCharacters: activeChars.map((c) => ({
      id: c.id,
      name: c.name,
      controller: c.controller,
      hp: `${c.needs.hp}/${c.needs.maxHp}`,
      mood: c.needs.mood,
      location: c.dossier.currentLocation,
      status: c.dossier.statusNote,
      uniqueItems: state.uniqueItems
        .filter((i) => i.ownerType === 'character' && i.ownerId === c.id)
        .map((i) => i.name),
    })),
    activeMissions: activeMissions.map((m) => ({
      id: m.id,
      title: m.title,
      scope: m.scope,
      deadline: m.deadline,
    })),
    turn: state.turns.enabled
      ? {
          round: state.turns.round,
          activeCharacterId: state.turns.order[state.turns.currentIndex],
          actionsRemaining: state.turns.actionLimitEnabled
            ? Math.max(0, state.turns.actionLimit - state.turns.actionsUsed)
            : 'unlimited',
        }
      : { mode: 'free' },
    recentEvents: deltaMessages.map((m) => `[${m.speaker}] ${m.text}`),
    recentTranscript: (state.transcript ?? []).slice(-8).map((t) => t.text),
  };

  const recentTranscriptLines = (state.transcript ?? []).slice(-6);
  const briefingText = [
    `# DELTA-KONTEXT: ${state.world.name} (${state.world.inGameTime}, ${state.stage.dayPhase})`,
    activeLoc
      ? `Ort: ${activeLoc.name} (${state.stage.viewLevel === 'interior' ? 'Innenansicht' : 'Außenansicht'}) — ${activeLoc.summary}`
      : 'Ort: Weltkarte',
    `Aktive Figuren: ${activeChars
      .map((c) => `${c.name} (${c.needs.hp}/${c.needs.maxHp} ${state.rules.lifeUnitName}, ${c.needs.mood})`)
      .join(' | ')}`,
    `Aktive Missionen: ${activeMissions.map((m) => m.title).join(' | ') || 'Keine'}`,
    `Neue Ereignisse (${deltaMessages.length}):`,
    ...deltaMessages.map((m) => `- <${m.speaker}> ${m.text}`),
    ...(recentTranscriptLines.length > 0
      ? [
          `Aktuelles Tisch-Transkript (${recentTranscriptLines.length}):`,
          ...recentTranscriptLines.map((t) => `- [Tisch] ${t.text}`),
        ]
      : []),
  ].join('\n');

  const estimatedTokens = Math.ceil(briefingText.length / 4);
  const fullSerialized = JSON.stringify({
    world: state.world,
    locations: state.locations,
    characters: state.characters,
    uniqueItems: state.uniqueItems,
    missions: state.missions,
    chat: state.chat,
    rules: state.rules,
  });
  const fullHistoryTokens = Math.max(estimatedTokens + 1, Math.ceil(fullSerialized.length / 4));
  const savedPercent = Math.max(0, Math.round((1 - estimatedTokens / fullHistoryTokens) * 100));

  return {
    briefingText,
    structured,
    estimatedTokens,
    fullHistoryTokens,
    savedPercent,
  };
}

function appendSystemChat(chat: ChatMessage[], text: string): ChatMessage[] {
  return [
    ...chat,
    {
      id: createId('msg'),
      speaker: 'System',
      role: 'system',
      text,
      timestamp: new Date().toISOString(),
    },
  ];
}

export function applyStateAction(
  prevState: SessionState,
  action: StateAction,
  rng?: () => number
): SessionState {
  const now = new Date().toISOString();
  const base: SessionState = {
    ...prevState,
    version: prevState.version + 1,
    lastUpdated: now,
  };

  switch (action.type) {
    case 'session.start':
      return {
        ...base,
        started: true,
        chat: appendSystemChat(
          base.chat,
          `Spielsession in „${base.world.name}“ gestartet. Aktive Agenten initialisiert und Bühne synchronisiert.`
        ),
      };

    case 'world.setTheme':
      return {
        ...base,
        world: { ...base.world, genreTheme: action.theme },
      };

    case 'world.update':
      return {
        ...base,
        // Sub maps change through map.save and map.delete, which keep places and tokens in step
        world: { ...base.world, ...action.patch, subMaps: base.world.subMaps },
      };

    case 'map.save': {
      const map = {
        id: String(action.map?.id ?? '').trim(),
        name: String(action.map?.name ?? '').trim().slice(0, 80),
        image: String(action.map?.image ?? ''),
      };
      if (!isUsableSubMap(map)) return base;
      const subMaps = base.world.subMaps ?? [];
      return {
        ...base,
        world: {
          ...base.world,
          subMaps: subMaps.some((m) => m.id === map.id)
            ? subMaps.map((m) => (m.id === map.id ? map : m))
            : [...subMaps, map],
        },
      };
    }

    case 'map.delete':
      if (!base.world.subMaps?.some((m) => m.id === action.mapId)) return base;
      return {
        ...base,
        world: {
          ...base.world,
          subMaps: base.world.subMaps.filter((m) => m.id !== action.mapId),
        },
        // Places move to the world map so that no handout or trigger is lost
        locations: base.locations.map((l) =>
          l.mapId === action.mapId ? { ...l, mapId: undefined } : l
        ),
        characters: base.characters.map((c) =>
          c.mapId === action.mapId
            ? { ...c, mapId: undefined, mapX: undefined, mapY: undefined }
            : c
        ),
        stage:
          base.stage.activeMapId === action.mapId
            ? { ...base.stage, activeMapId: undefined }
            : base.stage,
      };

    case 'stage.showMap':
      return {
        ...base,
        stage: {
          ...base.stage,
          mode: 'map',
          activeMapId: base.world.subMaps?.some((m) => m.id === action.mapId)
            ? action.mapId
            : undefined,
        },
      };

    case 'stage.setMode':
      return {
        ...base,
        stage: { ...base.stage, mode: action.mode },
      };

    case 'stage.setDayPhase': {
      const labels: Record<string, string> = { day: 'Tag', dusk: 'Dämmerung', night: 'Nacht' };
      return {
        ...base,
        stage: { ...base.stage, dayPhase: action.dayPhase },
        chat: appendSystemChat(base.chat, `Tageszeit auf „${labels[action.dayPhase]}“ umgestellt.`),
      };
    }

    case 'stage.setLightEffect':
      return {
        ...base,
        stage: { ...base.stage, lightEffect: action.lightEffect },
      };

    case 'stage.showImage':
      return {
        ...base,
        stage: {
          ...base.stage,
          mode: 'scene',
          activeImageSrc: action.src,
          activeImageTitle: action.title,
          transitionNonce: base.stage.transitionNonce + 1,
        },
      };

    case 'stage.showWidget':
      return {
        ...base,
        stage: {
          ...base.stage,
          mode: 'widget',
          activeWidgetId: action.widgetId,
        },
      };

    case 'stage.showItem':
      return {
        ...base,
        stage: {
          ...base.stage,
          mode: 'item',
          activeItemId: action.itemId,
        },
      };

    case 'stage.setAmbient':
      return {
        ...base,
        stage: {
          ...base.stage,
          activeAmbientId: action.soundId,
        },
      };

    case 'stage.setSubtitle':
      return {
        ...base,
        stage: {
          ...base.stage,
          activeSubtitle: {
            speaker: action.speaker,
            text: action.text,
            timestamp: now,
          },
        },
      };

    case 'location.enter': {
      const loc = base.locations.find((l) => l.id === action.locationId);
      if (!loc) return base;

      let chat = [...base.chat];
      let actualView: 'exterior' | 'interior' = action.targetView;

      if (action.targetView === 'interior' && !loc.interiorImage) {
        actualView = 'exterior';
        chat = appendSystemChat(chat, `Ort „${loc.name}“ hat keine eigene Innenansicht — Außenansicht bleibt aktiv.`);
      } else {
        chat = appendSystemChat(
          chat,
          actualView === 'interior'
            ? `Gruppe betritt „${loc.name}“ (Innenansicht).`
            : `Gruppe erreicht „${loc.name}“ (Außenansicht).`
        );
      }

      let lightEffect = base.stage.lightEffect;
      const isFirst = !loc.visited;

      if (isFirst && loc.triggers.firstEnter) {
        if (loc.triggers.firstEnter.chatText) {
          chat = appendSystemChat(chat, `[Trigger · Erstes Betreten] ${loc.triggers.firstEnter.chatText}`);
        }
        if (loc.triggers.firstEnter.lightEffect) {
          lightEffect = loc.triggers.firstEnter.lightEffect;
        }
      }
      if (loc.triggers.everyEnter) {
        if (loc.triggers.everyEnter.chatText) {
          chat = appendSystemChat(chat, `[Trigger · Betreten] ${loc.triggers.everyEnter.chatText}`);
        }
        if (loc.triggers.everyEnter.lightEffect) {
          lightEffect = loc.triggers.everyEnter.lightEffect;
        }
      }

      const updatedLocations = base.locations.map((l) =>
        l.id === loc.id ? { ...l, visited: true } : l
      );

      return {
        ...base,
        locations: updatedLocations,
        chat,
        stage: {
          ...base.stage,
          mode: 'scene',
          activeLocationId: loc.id,
          activeMapId: loc.mapId,
          viewLevel: actualView,
          activeImageSrc: actualView === 'interior' ? loc.interiorImage : loc.exteriorImage,
          activeImageTitle: loc.name,
          activeAmbientId: loc.audio.ambientSoundId ?? base.stage.activeAmbientId,
          lightEffect,
          transitionNonce: base.stage.transitionNonce + 1,
        },
      };
    }

    case 'location.leave': {
      const loc = base.locations.find((l) => l.id === action.locationId);
      if (!loc) return base;
      let chat = appendSystemChat(base.chat, `Gruppe verlässt „${loc.name}“ zurück zur ${
        base.world.subMaps?.find((m) => m.id === loc.mapId)?.name ?? 'Weltkarte'
      }.`);
      if (!loc.leftOnce && loc.triggers.firstLeave?.chatText) {
        chat = appendSystemChat(chat, `[Trigger · Erstes Verlassen] ${loc.triggers.firstLeave.chatText}`);
      }
      if (loc.triggers.everyLeave?.chatText) {
        chat = appendSystemChat(chat, `[Trigger · Verlassen] ${loc.triggers.everyLeave.chatText}`);
      }
      const updatedLocations = base.locations.map((l) =>
        l.id === loc.id ? { ...l, leftOnce: true } : l
      );
      return {
        ...base,
        locations: updatedLocations,
        chat,
        stage: {
          ...base.stage,
          mode: 'map',
          activeMapId: loc.mapId,
          viewLevel: 'exterior',
          transitionNonce: base.stage.transitionNonce + 1,
        },
      };
    }

    case 'location.add':
      return repairSubMaps({
        ...base,
        locations: [...base.locations, action.location],
      });

    case 'location.update':
      return repairSubMaps({
        ...base,
        locations: base.locations.map((l) =>
          l.id === action.locationId ? { ...l, ...action.patch } : l
        ),
      });

    case 'character.patch':
      return {
        ...base,
        characters: base.characters.map((c) => {
          if (c.id !== action.characterId) return c;
          const nextNeeds = action.needsPatch ? { ...c.needs, ...action.needsPatch } : c.needs;
          if (nextNeeds.hp > nextNeeds.maxHp) nextNeeds.hp = nextNeeds.maxHp;
          if (nextNeeds.hp < 0) nextNeeds.hp = 0;
          return {
            ...c,
            ...action.patch,
            needs: nextNeeds,
            dossier: action.dossierPatch ? { ...c.dossier, ...action.dossierPatch } : c.dossier,
          };
        }),
      };

    case 'character.add':
      return repairSubMaps({
        ...base,
        characters: [...base.characters, action.character],
      });

    case 'character.delete':
      return {
        ...base,
        characters: base.characters.filter((c) => c.id !== action.characterId),
        turns: {
          ...base.turns,
          order: base.turns.order.filter((id) => id !== action.characterId),
        },
      };

    case 'character.moveOnMap':
      return {
        ...base,
        characters: base.characters.map((c) =>
          c.id === action.characterId
            ? {
                ...c,
                mapX: Math.max(2, Math.min(98, action.x)),
                mapY: Math.max(2, Math.min(98, action.y)),
                mapId:
                  action.mapId === undefined
                    ? c.mapId
                    : base.world.subMaps?.find((m) => m.id === action.mapId)?.id,
              }
            : c
        ),
      };

    case 'item.transferUnique': {
      const item = base.uniqueItems.find((i) => i.id === action.itemId);
      if (!item) return base;
      const targetName =
        action.ownerType === 'character'
          ? base.characters.find((c) => c.id === action.ownerId)?.name ?? action.ownerId
          : base.locations.find((l) => l.id === action.ownerId)?.name ?? action.ownerId;
      return {
        ...base,
        uniqueItems: base.uniqueItems.map((i) =>
          i.id === action.itemId
            ? { ...i, ownerType: action.ownerType, ownerId: action.ownerId }
            : i
        ),
        chat: appendSystemChat(
          base.chat,
          `Unikat „${item.name}“ wurde an ${action.ownerType === 'character' ? 'Charakter' : 'Ort'} „${targetName}“ übertragen.`
        ),
      };
    }

    case 'item.addUnique':
      return {
        ...base,
        uniqueItems: [...base.uniqueItems, action.item],
        chat: appendSystemChat(base.chat, `Neues Unikat-Item registriert: „${action.item.name}“.`),
      };

    case 'item.spawnTypical':
      return {
        ...base,
        typicalItems: [...base.typicalItems, action.entry],
      };

    case 'item.updateTypicalQty':
      return {
        ...base,
        typicalItems: base.typicalItems.map((item) =>
          item.id === action.itemId
            ? { ...item, quantity: Math.max(0, item.quantity + action.delta) }
            : item
        ),
      };

    case 'item.deleteTypical':
      return {
        ...base,
        typicalItems: base.typicalItems.filter((item) => item.id !== action.itemId),
      };

    case 'mission.add':
      return {
        ...base,
        missions: sortMissions([action.mission, ...base.missions]),
        chat: appendSystemChat(base.chat, `Neue Mission angelegt: „${action.mission.title}“.`),
      };

    case 'mission.setStatus':
      return {
        ...base,
        missions: sortMissions(
          base.missions.map((m) =>
            m.id === action.missionId ? { ...m, status: action.status } : m
          )
        ),
      };

    case 'mission.delete':
      return {
        ...base,
        missions: base.missions.filter((m) => m.id !== action.missionId),
      };

    case 'group.add':
      return {
        ...base,
        groups: [...base.groups, action.group],
      };

    case 'group.assign':
      return {
        ...base,
        characters: base.characters.map((c) =>
          c.id === action.characterId ? { ...c, groupId: action.groupId } : c
        ),
      };

    case 'poll.create': {
      const cleaned = action.options.map((o) => o.trim()).filter(Boolean);
      if (!action.question.trim() || cleaned.length < 2) return base;
      const newPoll = {
        id: createId('poll'),
        question: action.question.trim(),
        options: cleaned.map((label, idx) => ({ id: `opt_${idx + 1}`, label })),
        votes: {},
        anonymous: Boolean(action.anonymous),
        active: true,
        createdAt: now,
      };
      return {
        ...base,
        polls: [newPoll, ...base.polls.map((p) => ({ ...p, active: false }))],
        chat: appendSystemChat(base.chat, `Abstimmung gestartet: „${newPoll.question}“`),
      };
    }

    case 'poll.vote':
      return {
        ...base,
        polls: base.polls.map((p) => {
          if (p.id !== action.pollId || !p.active) return p;
          if (!p.options.some((o) => o.id === action.optionId)) return p;
          return {
            ...p,
            votes: { ...p.votes, [action.voterId]: action.optionId },
          };
        }),
      };

    case 'poll.close':
      return {
        ...base,
        polls: base.polls.map((p) => (p.id === action.pollId ? { ...p, active: false } : p)),
      };

    case 'dice.roll': {
      const result = rollDice(action.expression, action.actor, {
        threshold: action.threshold,
        label: action.label,
        rng,
      });
      const outcomeText =
        typeof result.threshold === 'number'
          ? ` (Schwelle ${result.threshold}: ${result.success ? 'Erfolg' : 'Fehlschlag'})`
          : '';
      return {
        ...base,
        stage: { ...base.stage, lastDiceRoll: result },
        chat: appendSystemChat(
          base.chat,
          `${result.actor} würfelt ${result.expression}${result.label ? ` [${result.label}]` : ''}: ${result.total} (${result.rolls.join(' + ')}${result.modifier ? ` ${result.modifier >= 0 ? '+' : ''}${result.modifier}` : ''})${outcomeText}`
        ),
      };
    }

    case 'chat.post': {
      const activeLoc = base.locations.find((l) => l.id === base.stage.activeLocationId);
      const formatted =
        action.role === 'player' || action.role === 'npc'
          ? formatDirectSpeech(action.text, activeLoc?.kind)
          : { text: action.text.trim() };
      const isPrivate = Boolean(action.isPrivate || action.role === 'whisper');
      const senderCharacterId = resolveUniqueCharacterId(
        base.characters,
        action.senderCharacterId,
        action.speaker,
        action.role === 'player' || action.role === 'whisper'
      );
      const recipientCharacterId = resolveUniqueCharacterId(
        base.characters,
        action.recipientCharacterId,
        action.targetRecipient,
        isPrivate
      );

      const msg: ChatMessage = {
        id: createId('msg'),
        speaker: action.speaker,
        role: action.role,
        text: formatted.text,
        directSpeechVerb: formatted.directSpeechVerb,
        directSpeechQuote: formatted.directSpeechQuote,
        ...(senderCharacterId ? { senderCharacterId } : {}),
        ...(recipientCharacterId ? { recipientCharacterId } : {}),
        targetRecipient: action.targetRecipient,
        isPrivate,
        timestamp: now,
      };

      let nextTurns = base.turns;
      if (base.turns.enabled && action.role === 'player' && !isPrivate) {
        nextTurns = { ...base.turns, actionsUsed: base.turns.actionsUsed + 1 };
      }

      return {
        ...base,
        chat: [...base.chat, msg],
        turns: nextTurns,
      };
    }

    case 'plot.add':
      return {
        ...base,
        plotLog: [
          {
            id: createId('plot'),
            title: action.title,
            category: action.category,
            summary: action.summary,
            timestamp: now,
          },
          ...base.plotLog,
        ],
      };

    case 'turn.toggle': {
      const order =
        base.turns.order.length > 0
          ? base.turns.order
          : base.characters.filter((c) => c.active && c.category === 'pc').map((c) => c.id);
      const firstChar = base.characters.find((c) => c.id === order[0]);
      return {
        ...base,
        turns: {
          ...base.turns,
          enabled: action.enabled,
          order,
          currentIndex: 0,
          actionsUsed: 0,
        },
        chat: action.enabled && firstChar
          ? appendSystemChat(base.chat, `Rundenmodus aktiviert. Du bist dran: ${firstChar.name}.`)
          : appendSystemChat(base.chat, 'Freier Spielmodus aktiviert.'),
      };
    }

    case 'turn.next': {
      if (!base.turns.enabled || base.turns.order.length === 0) return base;
      const nextIdx = (base.turns.currentIndex + 1) % base.turns.order.length;
      const nextRound = nextIdx === 0 ? base.turns.round + 1 : base.turns.round;
      const nextChar = base.characters.find((c) => c.id === base.turns.order[nextIdx]);
      return {
        ...base,
        turns: {
          ...base.turns,
          currentIndex: nextIdx,
          round: nextRound,
          actionsUsed: 0,
        },
        chat: nextChar
          ? appendSystemChat(
              base.chat,
              `Runde ${nextRound} — Du bist dran: ${nextChar.name}${nextChar.playerName ? ` (${nextChar.playerName})` : ''}.`
            )
          : base.chat,
      };
    }

    case 'turn.config':
      return {
        ...base,
        turns: {
          ...base.turns,
          actionLimitEnabled: action.actionLimitEnabled,
          actionLimit: Math.max(1, action.actionLimit),
          order: action.order ?? base.turns.order,
        },
      };

    case 'widget.push': {
      const safeContent = sanitizeWidgetContent(action.widget.kind, action.widget.content);
      const widget = { ...action.widget, content: safeContent };
      const existingIdx = base.widgets.findIndex((w) => w.id === widget.id);
      const nextWidgets =
        existingIdx >= 0
          ? base.widgets.map((w, i) => (i === existingIdx ? widget : w))
          : [widget, ...base.widgets];
      return {
        ...base,
        widgets: nextWidgets,
        stage: action.activate
          ? { ...base.stage, mode: 'widget', activeWidgetId: widget.id }
          : base.stage,
        chat: appendSystemChat(
          base.chat,
          `Visualisierung „${widget.title}“ (${widget.source.toUpperCase()}) bereitgestellt.`
        ),
      };
    }

    case 'widget.delete':
      return {
        ...base,
        widgets: base.widgets.filter((w) => w.id !== action.widgetId),
        stage:
          base.stage.activeWidgetId === action.widgetId
            ? { ...base.stage, mode: 'scene', activeWidgetId: undefined }
            : base.stage,
      };

    case 'media.toggleActive':
      return {
        ...base,
        mediaAlbum: base.mediaAlbum.map((m) =>
          m.id === action.mediaId ? { ...m, inActiveBoard: !m.inActiveBoard } : m
        ),
      };

    case 'media.add':
      return {
        ...base,
        mediaAlbum: [action.item, ...base.mediaAlbum],
      };

    case 'media.delete':
      return {
        ...base,
        mediaAlbum: base.mediaAlbum.filter((m) => m.id !== action.mediaId),
      };

    case 'rules.update':
      return {
        ...base,
        rules: { ...base.rules, ...action.patch },
      };

    case 'agents.update':
      return {
        ...base,
        agents: { ...base.agents, ...action.patch },
      };

    case 'layout.update':
      return {
        ...base,
        layout: { ...base.layout, ...action.patch },
      };

    case 'sim.advanceTime': {
      const addMinutes = Math.max(1, Math.min(14400, Math.round(action.minutes)));
      const dayLengthHours = Math.max(4, Math.round(base.rules.dayLengthHours || 24));
      const dayTotalMinutes = dayLengthHours * 60;
      const parsed = parseInGameTime(base.world.inGameTime, dayLengthHours);
      const currentTotalMinutes = parsed.hour * 60 + parsed.minute + addMinutes;
      const extraDays = Math.floor(currentTotalMinutes / dayTotalMinutes);
      const remMinutes = currentTotalMinutes % dayTotalMinutes;
      const nextDay = parsed.day + extraDays;
      const nextHour = Math.floor(remMinutes / 60);
      const nextMinute = remMinutes % 60;
      const nextTimeStr = formatInGameTime(nextDay, nextHour, nextMinute);
      const nextDayPhase = computeDayPhase(nextHour, dayLengthHours, base.rules.daylightHours);
      const phaseLabels: Record<DayPhase, string> = {
        day: 'Tag',
        dusk: 'Dämmerung',
        night: 'Nacht',
      };

      const hoursPassed = addMinutes / 60;
      let nextCharacters = base.characters;
      const survivalWarnings: string[] = [];

      if (base.rules.survivalEnabled) {
        nextCharacters = base.characters.map((c) => {
          if (!c.active) return c;
          const nextHunger = Math.min(100, Math.round(c.needs.hunger + hoursPassed * 5));
          const nextThirst = Math.min(100, Math.round(c.needs.thirst + hoursPassed * 8));
          const nextEnergy = Math.max(0, Math.round(c.needs.energy - hoursPassed * 4));
          let nextHp = c.needs.hp;
          if (base.rules.hungerThirstImpactsHp && (nextHunger >= 85 || nextThirst >= 85)) {
            const hpLoss = Math.max(1, Math.round(hoursPassed * 1.5));
            nextHp = Math.max(0, c.needs.hp - hpLoss);
            survivalWarnings.push(`${c.name} (-${hpLoss} ${base.rules.lifeUnitName} durch Erschöpfung)`);
          }
          return {
            ...c,
            needs: {
              ...c.needs,
              hunger: nextHunger,
              thirst: nextThirst,
              energy: nextEnergy,
              hp: nextHp,
            },
          };
        });
      }

      const simNotes: string[] = [
        `Zeit +${addMinutes >= 60 ? `${(addMinutes / 60).toFixed(addMinutes % 60 === 0 ? 0 : 1)} Std` : `${addMinutes} Min`} → ${nextTimeStr} (${phaseLabels[nextDayPhase]}).`,
      ];
      if (base.rules.survivalEnabled) {
        simNotes.push(
          survivalWarnings.length > 0
            ? `Survival-Tick: ${survivalWarnings.join(', ')}.`
            : 'Survival-Tick: Hunger, Durst & Energie aktualisiert.'
        );
      }

      let nextPlotLog = base.plotLog;
      if (action.rollEvents && addMinutes >= 60) {
        const rand = rng ?? Math.random;
        const disasterChance = Math.min(100, base.rules.disasterProbability * Math.min(1, addMinutes / 360));
        if (disasterChance > 0 && rand() * 100 < disasterChance) {
          const eventMsg = `Naturereignis ausgelöst (Schwelle ${disasterChance.toFixed(0)} %): Unwetterfront oder Geländegefahr zieht auf.`;
          simNotes.push(eventMsg);
          nextPlotLog = [
            {
              id: createId('plot'),
              title: 'Simulations-Ereignis: Naturgefahr',
              category: 'encounter',
              summary: eventMsg,
              timestamp: now,
            },
            ...nextPlotLog,
          ];
        }
        if (base.rules.nationsEnabled) {
          const warChance = Math.min(100, base.rules.warProbability * Math.min(1, addMinutes / 720));
          if (warChance > 0 && rand() * 100 < warChance) {
            const warMsg = `Politische Spannung (Schwelle ${warChance.toFixed(0)} %): Gerüchte über Truppenbewegungen oder Grenzzwischenfälle erreichen die Region.`;
            simNotes.push(warMsg);
          }
        }
      }

      return {
        ...base,
        world: { ...base.world, inGameTime: nextTimeStr },
        stage: { ...base.stage, dayPhase: nextDayPhase },
        characters: nextCharacters,
        plotLog: nextPlotLog,
        chat: appendSystemChat(base.chat, `[Simulation] ${simNotes.join(' ')}`),
      };
    }

    case 'sim.resolveCombat': {
      const attacker = base.characters.find((c) => c.id === action.attackerId);
      const defender = base.characters.find((c) => c.id === action.defenderId);
      if (!attacker || !defender) return base;

      const weapon = action.weaponId
        ? base.rules.weapons.find((w) => w.id === action.weaponId)
        : undefined;
      const armor = action.armorId
        ? base.rules.armors.find((a) => a.id === action.armorId)
        : undefined;

      const rand = rng ?? Math.random;
      const accuracy = weapon ? weapon.accuracy : 75;
      const hitRoll = Math.floor(rand() * 100) + 1;
      const isHit = hitRoll <= accuracy;

      const uniqueBonus = base.uniqueItems
        .filter((item) => item.ownerType === 'character' && item.ownerId === attacker.id)
        .reduce((sum, item) => sum + (item.combatBonus || 0), 0);
      const extraMod = action.bonusMod ?? 0;

      let rawDamage = 0;
      let mitigated = 0;
      let finalDamage = 0;
      let armorHeld = false;

      if (isHit) {
        const minD = weapon ? weapon.minDamage : 1;
        const maxD = weapon ? Math.max(weapon.minDamage, weapon.maxDamage) : 4;
        const baseDmg = Math.floor(rand() * (maxD - minD + 1)) + minD;
        rawDamage = Math.max(0, baseDmg + uniqueBonus + extraMod);

        if (armor) {
          const armorRoll = Math.floor(rand() * 100) + 1;
          armorHeld = armorRoll <= armor.reliability;
          if (armorHeld) {
            const minP = armor.minProtection;
            const maxP = Math.max(armor.minProtection, armor.maxProtection);
            mitigated = Math.floor(rand() * (maxP - minP + 1)) + minP;
          }
        }
        finalDamage = Math.max(0, rawDamage - mitigated);
      }

      const nextDefenderHp = Math.max(0, defender.needs.hp - finalDamage);
      const nextCharacters = base.characters.map((c) =>
        c.id === defender.id
          ? { ...c, needs: { ...c.needs, hp: nextDefenderHp } }
          : c
      );

      const weaponLabel = weapon ? weapon.name : 'Waffenlos';
      const armorDetail = armor
        ? armorHeld
          ? `, ${armor.name} absorbiert ${mitigated}`
          : `, ${armor.name} versagt (Zuverlässigkeit ${armor.reliability}%)`
        : '';
      const summaryText = isHit
        ? `[Kampf] ${attacker.name} trifft ${defender.name} mit ${weaponLabel} (Trefferwurf ${hitRoll}/${accuracy}) → ${rawDamage} Rohschaden${uniqueBonus ? ` (inkl. +${uniqueBonus} Unikat-Bonus)` : ''}${armorDetail} = ${finalDamage} Schaden. ${defender.name}: ${nextDefenderHp}/${defender.needs.maxHp} ${base.rules.lifeUnitName}.`
        : `[Kampf] ${attacker.name} verfehlt ${defender.name} mit ${weaponLabel} (Trefferwurf ${hitRoll} > ${accuracy}%).`;

      const diceResult: DiceRollResult = {
        id: createId('roll'),
        actor: attacker.name,
        expression: `W100 (${weaponLabel})`,
        rolls: [hitRoll],
        modifier: uniqueBonus + extraMod,
        total: isHit ? finalDamage : hitRoll,
        threshold: accuracy,
        success: isHit,
        label: isHit ? `Treffer · -${finalDamage} ${base.rules.lifeUnitName}` : 'Verfehlt',
        timestamp: now,
      };

      return {
        ...base,
        characters: nextCharacters,
        stage: { ...base.stage, lastDiceRoll: diceResult },
        chat: appendSystemChat(base.chat, summaryText),
      };
    }

    case 'transcript.append':
      return {
        ...base,
        transcript: [...(base.transcript ?? []), action.entry].slice(-120),
      };

    case 'transcript.updateDecision':
      return {
        ...base,
        transcript: (base.transcript ?? []).map((t) =>
          t.id === action.entryId
            ? { ...t, aiDecision: action.aiDecision, aiReason: action.aiReason }
            : t
        ),
        agents: action.markInterjected
          ? { ...base.agents, lastInterjectionAt: now }
          : base.agents,
      };

    case 'transcript.markAnalyzed': {
      const idSet = action.entryIds ? new Set(action.entryIds) : null;
      return {
        ...base,
        transcript: (base.transcript ?? []).map((t) =>
          !idSet || idSet.has(t.id) ? { ...t, analyzedByChronist: true } : t
        ),
      };
    }

    case 'transcript.clear':
      return {
        ...base,
        transcript: [],
      };

    default:
      return base;
  }
}
