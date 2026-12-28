import { FunctionDeclaration, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { SessionState, StateAction, StageWidget } from '../src/shared/types.ts';
import {
  applyStateAction,
  buildDeltaContext,
  createId,
  isInterjectionAllowed,
  isPrivateChatMessage,
} from '../src/shared/engine.ts';
import { isPythonRunnerEnabled, runSandboxedPython } from './pythonRunner.ts';

export interface GeminiModelConfig {
  text: string;
  image: string;
  tts: string;
  transcribe: string;
}

export interface AiStatusPayload {
  available: boolean;
  offlineMode: boolean;
  provider: 'gemini' | 'offline';
  models: GeminiModelConfig;
  hint: string;
}

export class AiOfflineError extends Error {
  readonly code = 'ai_offline_no_key';
  readonly available = false;
  readonly offlineMode = true;
  readonly hint: string;

  constructor(
    message = 'Offline-Modus aktiv: Kein GEMINI_API_KEY konfiguriert.',
    hint = 'Alle deterministischen Spielsysteme, Bühne (/stage), Companion (/play), Python-Sandbox und ZIP-Backups funktionieren ohne API-Key. Externe Agents/Web-KI können den Copy-Paste-Delta-Prompt oder /api/v1/context nutzen.'
  ) {
    super(message);
    this.name = 'AiOfflineError';
    this.hint = hint;
  }
}

export function getGeminiModels(): GeminiModelConfig {
  return {
    text: process.env.RPX_GEMINI_MODEL?.trim() || 'gemini-4-hydrogen',
    image: process.env.RPX_GEMINI_IMAGE_MODEL?.trim() || 'gemini-4-hydrogen-image',
    tts: process.env.RPX_GEMINI_TTS_MODEL?.trim() || 'gemini-3.8-flash-lite-tts',
    transcribe: process.env.RPX_GEMINI_TRANSCRIBE_MODEL?.trim() || 'gemini-3.5-transcribe',
  };
}

export function isAiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim() ?? '';
  return key.length > 0 && key !== 'MY_GEMINI_API_KEY';
}

export function getAiStatus(): AiStatusPayload {
  const available = isAiConfigured();
  return {
    available,
    offlineMode: !available,
    provider: available ? 'gemini' : 'offline',
    models: getGeminiModels(),
    hint: available
      ? 'Gemini-KI ist betriebsbereit.'
      : 'Kein GEMINI_API_KEY gesetzt: Offline-Betrieb aktiv. Nutze den Copy-Paste-Delta-Prompt oder lokale Agenten über /SKILL.md.',
  };
}

function getAiClient() {
  if (!isAiConfigured()) {
    throw new AiOfflineError();
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY!.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'rpx-chronik-studio/2.0',
      },
    },
  });
}

let cachedTtsKey = '';
let cachedTtsAi: GoogleGenAI | null = null;
function getTtsClient() {
  if (!isAiConfigured()) {
    throw new AiOfflineError();
  }
  const key = process.env.GEMINI_API_KEY!.trim();
  if (!cachedTtsAi || cachedTtsKey !== key) {
    cachedTtsKey = key;
    cachedTtsAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'rpx-chronik-studio/2.0',
        },
      },
    });
  }
  return cachedTtsAi;
}

const rpgToolDeclarations: FunctionDeclaration[] = [
  {
    name: 'roll_dice',
    description: 'Würfelt eine Probe für einen Charakter oder den Spielleiter und zeigt sie im Chat & auf der Bühne.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        actor: { type: Type.STRING, description: 'Name der Figur oder Spielleiter' },
        expression: { type: Type.STRING, description: 'Würfelformel z.B. 1W20+2 oder 2W6' },
        threshold: { type: Type.NUMBER, description: 'Optionale Erfolgsschwelle' },
        label: { type: Type.STRING, description: 'Kurzer Anlass der Probe' },
      },
      required: ['actor', 'expression'],
    },
  },
  {
    name: 'set_stage_light',
    description: 'Aktiviert einen Licht- oder Wettereffekt auf der Spielerbühne.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        lightEffect: {
          type: Type.STRING,
          description: 'Einer von: none, storm, torch, crimson, tavern, fog',
        },
      },
      required: ['lightEffect'],
    },
  },
  {
    name: 'update_character_needs',
    description: 'Aktualisiert Lebenskraft, Stimmung oder Statusnotiz einer Figur.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        characterId: { type: Type.STRING, description: 'ID der Figur (z.B. char_karin)' },
        hp: { type: Type.NUMBER, description: 'Neue aktuelle Lebenskraft' },
        mood: { type: Type.STRING, description: 'Neue Stimmung' },
        statusNote: { type: Type.STRING, description: 'Kurzer aktueller Zustand oder Aufenthaltsort' },
      },
      required: ['characterId'],
    },
  },
  {
    name: 'add_mission',
    description: 'Legt eine neue Mission im Missions-Tracker an.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        description: { type: Type.STRING },
        scope: { type: Type.STRING, description: 'group oder single' },
        giver: { type: Type.STRING },
      },
      required: ['title', 'description'],
    },
  },
  {
    name: 'add_plot_event',
    description: 'Protokolliert ein wichtiges Ereignis im Handlungsverlauf.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        category: { type: Type.STRING, description: 'encounter, scene, dialogue oder milestone' },
        summary: { type: Type.STRING },
      },
      required: ['title', 'summary'],
    },
  },
  {
    name: 'create_poll',
    description: 'Startet eine Live-Abstimmung für die Smartphones der Spieler.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: { type: Type.STRING },
        options: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['question', 'options'],
    },
  },
  {
    name: 'advance_game_time',
    description: 'Rückt die Spielzeit deterministisch vor (inkl. automatischer Tageszeit- & Survival-Berechnung).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        minutes: { type: Type.NUMBER, description: 'Anzahl der Minuten, z.B. 30 oder 120' },
        rollEvents: { type: Type.BOOLEAN, description: 'Optional: Natur-/Konflikt-Ereigniswahrscheinlichkeit prüfen' },
      },
      required: ['minutes'],
    },
  },
  {
    name: 'run_python_widget',
    description: 'Führt ein lokales Python-Skript in der Visualisierungs-Sandbox aus (nutzt SESSION-Daten & stdlib math/json/random/html) und zeigt das erzeugte SVG/HTML sofort auf der Spielerbühne.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Kurzer Titel der Visualisierung' },
        code: { type: Type.STRING, description: 'Python-3-Code, der SVG oder HTML über print(...) oder OUTPUT_SVG/OUTPUT_HTML erzeugt' },
      },
      required: ['title', 'code'],
    },
  },
];

/**
 * Changes from an AI call, applied to the state that is current when the answer
 * arrives. The state may have moved on while the model was thinking.
 */
export type StateUpdate = (current: SessionState) => SessionState;

export async function runAgentTurn(
  state: SessionState,
  agent: 'gm' | 'world' | 'npc',
  instruction: string,
  characterId?: string
): Promise<{
  apply: StateUpdate;
  replyText: string;
  speaker: string;
  appliedTools: string[];
}> {
  const ai = getAiClient();
  const models = getGeminiModels();
  const delta = buildDeltaContext(state);

  let systemInstruction = state.agents.systemPrompts.gm;
  let speaker = 'Spielleiter';
  let chatRole: 'gm' | 'world' | 'npc' = 'gm';

  if (agent === 'gm') {
    if (state.agents.gmMode === 'human') {
      systemInstruction = state.agents.systemPrompts.interactionModule;
      speaker = 'Interaktions-Modul';
      chatRole = 'npc';
    } else {
      const styleNote =
        state.agents.gmStyle === 'narrator'
          ? 'Stil: Agiere primär als atmosphärischer Erzähler.'
          : state.agents.gmStyle === 'passive'
            ? 'Stil: Bleibe im Hintergrund, bringe Impulse und Missionen subtil über NSCs ein.'
            : 'Stil: Ausgewogener Mix aus Erzählung, NSC-Dialog und klaren Entscheidungsoptionen.';
      systemInstruction = `${state.agents.systemPrompts.gm}\n${styleNote}`;
      speaker = 'Spielleiter-KI';
      chatRole = 'gm';
    }
  } else if (agent === 'world') {
    systemInstruction = state.agents.systemPrompts.worldDesigner;
    speaker = 'Weltdesigner';
    chatRole = 'world';
  } else if (agent === 'npc') {
    const npc =
      state.characters.find((c) => c.id === characterId) ??
      state.characters.find((c) => c.controller === 'solo-ai-1');
    speaker = npc?.name ?? 'Nebenrolle';
    chatRole = 'npc';
    systemInstruction = `${state.agents.systemPrompts.soloRole1}\nDu spielst die Figur ${speaker} (${npc?.dossier.profession ?? 'NSC'}, Gemüt: ${npc?.dossier.temperament ?? 'offen'}, Motivation: ${npc?.dossier.motivations ?? 'unbekannt'}). Antworte direkt aus dieser Rolle auf Deutsch.`;
  }

  const prompt = `${delta.briefingText}\n\n# AUFTRAG AN DICH\n${instruction}\n\nAntworte auf Deutsch, prägnant (2–5 Sätze), immersiv und direkt spielbar. Nutze Werkzeuge nur wenn es dramaturgisch sinnvoll ist.`;

  const response = await ai.models.generateContent({
    model: models.text,
    contents: prompt,
    config: {
      systemInstruction,
      tools: agent === 'gm' ? [{ functionDeclarations: rpgToolDeclarations }] : undefined,
    },
  });

  const actions: StateAction[] = [];
  const apply: StateUpdate = (current) =>
    actions.reduce((acc, action) => applyStateAction(acc, action), current);
  const appliedTools: string[] = [];

  if (response.functionCalls && response.functionCalls.length > 0) {
    for (const call of response.functionCalls) {
      const args = (call.args ?? {}) as Record<string, unknown>;
      let action: StateAction | null = null;
      if (call.name === 'roll_dice' && typeof args.actor === 'string' && typeof args.expression === 'string') {
        action = {
          type: 'dice.roll',
          actor: args.actor,
          expression: args.expression,
          threshold: typeof args.threshold === 'number' ? args.threshold : undefined,
          label: typeof args.label === 'string' ? args.label : undefined,
        };
      } else if (call.name === 'set_stage_light' && typeof args.lightEffect === 'string') {
        const valid = ['none', 'storm', 'torch', 'crimson', 'tavern', 'fog'];
        if (valid.includes(args.lightEffect)) {
          action = {
            type: 'stage.setLightEffect',
            lightEffect: args.lightEffect as SessionState['stage']['lightEffect'],
          };
        }
      } else if (call.name === 'update_character_needs' && typeof args.characterId === 'string') {
        action = {
          type: 'character.patch',
          characterId: args.characterId,
          needsPatch: {
            ...(typeof args.hp === 'number' ? { hp: args.hp } : {}),
            ...(typeof args.mood === 'string' ? { mood: args.mood } : {}),
          },
          dossierPatch: typeof args.statusNote === 'string' ? { statusNote: args.statusNote } : undefined,
        };
      } else if (call.name === 'add_mission' && typeof args.title === 'string' && typeof args.description === 'string') {
        action = {
          type: 'mission.add',
          mission: {
            id: createId('mis'),
            title: args.title,
            description: args.description,
            scope: args.scope === 'single' ? 'single' : 'group',
            giver: typeof args.giver === 'string' ? args.giver : speaker,
            status: 'active',
            createdAt: new Date().toISOString(),
          },
        };
      } else if (call.name === 'add_plot_event' && typeof args.title === 'string' && typeof args.summary === 'string') {
        const validCats = ['encounter', 'scene', 'dialogue', 'milestone'];
        const cat = typeof args.category === 'string' && validCats.includes(args.category) ? args.category : 'milestone';
        action = {
          type: 'plot.add',
          title: args.title,
          category: cat as 'encounter' | 'scene' | 'dialogue' | 'milestone',
          summary: args.summary,
        };
      } else if (call.name === 'create_poll' && typeof args.question === 'string' && Array.isArray(args.options)) {
        action = {
          type: 'poll.create',
          question: args.question,
          options: args.options.filter((o): o is string => typeof o === 'string'),
        };
      } else if (call.name === 'advance_game_time' && typeof args.minutes === 'number') {
        action = {
          type: 'sim.advanceTime',
          minutes: args.minutes,
          rollEvents: Boolean(args.rollEvents),
        };
      } else if (
        call.name === 'run_python_widget' &&
        isPythonRunnerEnabled() &&
        typeof args.title === 'string' &&
        typeof args.code === 'string'
      ) {
        try {
          const pyRes = await runSandboxedPython(args.code, apply(state));
          action = {
            type: 'widget.push',
            widget: {
              id: createId('widget'),
              title: args.title.slice(0, 120),
              kind: pyRes.kind,
              content: pyRes.content,
              source: 'python',
              tags: ['Python', 'KI'],
              createdAt: new Date().toISOString(),
            },
            activate: true,
          };
        } catch {
          // Ignore failing LLM-generated python snippet without crashing the turn
        }
      }

      if (action) {
        actions.push(action);
        appliedTools.push(call.name ?? 'tool');
      }
    }
  }

  let replyText = (response.text ?? '').trim();
  if (!replyText && appliedTools.length > 0) {
    replyText = `Aktion ausgeführt (${appliedTools.join(', ')}).`;
  }
  if (replyText) {
    actions.push({
      type: 'chat.post',
      speaker,
      role: chatRole,
      text: replyText,
    });
    if (agent === 'npc' || state.agents.continuousSpeechEnabled) {
      actions.push({
        type: 'stage.setSubtitle',
        speaker,
        text: replyText,
      });
    }
  }

  return {
    apply,
    replyText,
    speaker,
    appliedTools,
  };
}

export async function evaluateTableUtteranceAndRespond(
  state: SessionState,
  entryId: string,
  utteranceText: string
): Promise<{
  apply: StateUpdate;
  interjected: boolean;
  decision: 'silent' | 'gm' | 'npc' | 'world';
  reason: string;
  speaker?: string;
  replyText?: string;
  appliedTools: string[];
  ttsAudioBase64?: string;
}> {
  const gate = isInterjectionAllowed(state.agents);
  if (!gate.allowed) {
    const reason = gate.reason || 'KI bleibt still.';
    return {
      apply: (current) =>
        applyStateAction(current, {
          type: 'transcript.updateDecision',
          entryId,
          aiDecision: 'silent',
          aiReason: reason,
        }),
      interjected: false,
      decision: 'silent',
      reason,
      appliedTools: [],
    };
  }

  const ai = getAiClient();
  const models = getGeminiModels();
  const delta = buildDeltaContext(state, { maxMessages: 8 });
  const aiNpcs = state.characters
    .filter((c) => c.active && c.controller !== 'human')
    .map((c) => `- ${c.id}: ${c.name} (${c.dossier.profession}, Steuerung: ${c.controller}, Ort: ${c.dossier.currentLocation})`)
    .join('\n');

  const roleConstraint =
    state.agents.gmMode === 'human'
      ? `WICHTIG: Ein MENSCH (${state.agents.humanGmName}) ist Spielleiter! Du darfst NIEMALS als Spielleiter ("gm") eingreifen. Du darfst ausschließlich als einer der KI-gesteuerten NSCs ("npc") antworten, und auch nur dann, wenn dieser NSC direkt angesprochen oder unmittelbar angespielt wird.`
      : state.agents.gmMode === 'external'
        ? 'Ein externer Agent ist Spielleiter. Greife nur ein, wenn eine lokale KI-Rolle (NSC) direkt angesprochen wird.'
        : 'Du bist die Spielleiter-KI ("gm") und betreust außerdem die aktiven KI-NSCs ("npc") sowie den Weltdesigner ("world").';

  const modeRule =
    state.agents.interjectionMode === 'addressed'
      ? 'MODUS "NUR AUF ANSPRACHE": Antworte NUR, wenn der Spielleiter, die Welt/KI oder ein KI-NSC namentlich oder eindeutig direkt angesprochen wird. Sonst zwingend shouldInterject = false.'
      : state.agents.interjectionMode === 'proactive'
        ? 'MODUS "PROAKTIV": Antworte, wenn es zur Rolle passt ODER wenn ein atmosphärischer Impuls die Szene sinnvoll voranbringt. Bleibe bei Off-Topic-Tischgesprächen trotzdem still.'
        : 'MODUS "NUR WENN ES ZUR ROLLE PASST": Antworte NUR, wenn die Spieler eine Handlung in der Spielwelt anmelden, eine Frage an die Spielwelt/Spielleitung stellen oder einen KI-NSC direkt ansprechen. Bei Gesprächen der Spieler untereinander, Planung, Metagaming, Off-Topic-Smalltalk ("Holst du noch Getränke?") oder unvollständigen Satzfetzen MUSS shouldInterject = false sein!';

  const decisionResponse = await ai.models.generateContent({
    model: models.text,
    contents: `${delta.briefingText}\n\n# AKTIVE KI-NSCs\n${aiNpcs || 'Keine'}\n\n# NEU AM SPIELTISCH GEHÖRT (MIKROFON-TRANSKRIPT)\n"${utteranceText}"\n\nEntscheide streng nach Rolle, ob eine KI jetzt sprechen soll oder still zuhören muss.`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      systemInstruction: `Du bist der Rollen-Wächter am Tabletop-Spieltisch von Chronik Studio.\n${roleConstraint}\n${modeRule}\nIm Zweifel lieber still bleiben (shouldInterject: false), damit echte Spieler nicht unterbrochen werden. Gib eine kurze, klare deutsche Begründung ("reason").`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          shouldInterject: { type: Type.BOOLEAN },
          targetAgent: {
            type: Type.STRING,
            description: 'Einer von: none, gm, npc, world',
          },
          characterId: {
            type: Type.STRING,
            description: 'ID des KI-NSCs falls targetAgent = npc',
          },
          reason: {
            type: Type.STRING,
            description: 'Kurze deutsche Begründung (max. 14 Worte)',
          },
          instruction: {
            type: Type.STRING,
            description: 'Präziser Auftrag für den gewählten Agenten, falls shouldInterject = true',
          },
        },
        required: ['shouldInterject', 'targetAgent', 'reason'],
      },
    },
  });

  const decisionParsed = JSON.parse((decisionResponse.text ?? '{}').trim()) as {
    shouldInterject?: boolean;
    targetAgent?: string;
    characterId?: string;
    reason?: string;
    instruction?: string;
  };

  let targetAgent: 'none' | 'gm' | 'npc' | 'world' =
    decisionParsed.targetAgent === 'gm' ||
    decisionParsed.targetAgent === 'npc' ||
    decisionParsed.targetAgent === 'world'
      ? decisionParsed.targetAgent
      : 'none';

  if (state.agents.gmMode === 'human' && targetAgent === 'gm') {
    targetAgent = 'none';
  }

  const reason = (
    decisionParsed.reason ||
    (decisionParsed.shouldInterject && targetAgent !== 'none'
      ? 'Passt zur aktiven Rolle.'
      : 'Spieler sprechen untereinander.')
  ).trim();

  if (!decisionParsed.shouldInterject || targetAgent === 'none') {
    return {
      apply: (current) =>
        applyStateAction(current, {
          type: 'transcript.updateDecision',
          entryId,
          aiDecision: 'silent',
          aiReason: reason,
        }),
      interjected: false,
      decision: 'silent',
      reason,
      appliedTools: [],
    };
  }

  const focusInstruction =
    decisionParsed.instruction?.trim() ||
    `Reagiere kurz, natürlich und genau aus deiner Rolle auf das gerade am Tisch Gesagte: "${utteranceText}"`;

  const turn = await runAgentTurn(state, targetAgent, focusInstruction, decisionParsed.characterId);
  const apply: StateUpdate = (current) =>
    applyStateAction(turn.apply(current), {
      type: 'transcript.updateDecision',
      entryId,
      aiDecision: targetAgent,
      aiReason: reason,
      markInterjected: true,
    });

  let ttsAudioBase64: string | undefined;
  const shouldSpeakAloud =
    state.agents.continuousSpeechEnabled ||
    (targetAgent === 'npc' && state.agents.ttsEnabled);

  if (shouldSpeakAloud && turn.replyText) {
    try {
      const npcChar =
        targetAgent === 'npc'
          ? state.characters.find((c) => c.id === decisionParsed.characterId) ??
            state.characters.find((c) => c.name === turn.speaker)
          : undefined;
      const voiceName = npcChar?.voiceName ?? state.agents.gmVoiceName ?? 'Kore';
      const style =
        targetAgent === 'npc'
          ? `Lebendige deutsche Rollenspiel-Stimme für ${turn.speaker}`
          : 'Ruhige, atmosphärische deutsche Spielleiter-Erzählstimme am Rollenspieltisch';
      ttsAudioBase64 = await synthesizeNpcSpeech(turn.replyText, voiceName, style, targetAgent === 'npc');
    } catch {
      // Non-fatal: keep text response even if TTS fails
    }
  }

  return {
    apply,
    interjected: true,
    decision: targetAgent,
    reason,
    speaker: turn.speaker,
    replyText: turn.replyText,
    appliedTools: turn.appliedTools,
    ttsAudioBase64,
  };
}

export async function runBiographSync(state: SessionState): Promise<{
  apply: StateUpdate;
  summary: string;
  discoveredCount: number;
}> {
  const ai = getAiClient();
  const models = getGeminiModels();
  const delta = buildDeltaContext(state, { maxMessages: 16 });
  const unanalyzed = (state.transcript ?? []).filter((t) => !t.analyzedByChronist);
  const transcriptBlock =
    unanalyzed.length > 0
      ? `\n\n# NEUES TISCH-TRANSKRIPT (UNMITTELBAR GESPROCHEN)\n${unanalyzed
          .map((t) => `- ${t.text}`)
          .join('\n')}`
      : '';

  const response = await ai.models.generateContent({
    model: models.text,
    contents: `${delta.briefingText}${transcriptBlock}\n\nAnalysiere die jüngsten Ereignisse und das Tisch-Transkript als Chronist & Biograph und liefere strukturierte Aktualisierungen für den Handlungsverlauf und entdeckte Charakterfakten.`,
    config: {
      systemInstruction: state.agents.systemPrompts.biograph,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          plotTitle: { type: Type.STRING, description: 'Kurzer Titel für den jüngsten Handlungsabschnitt' },
          plotSummary: { type: Type.STRING, description: 'Kompakte Zusammenfassung in 1–2 Sätzen' },
          characterUpdates: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                characterId: { type: Type.STRING },
                newFact: { type: Type.STRING },
                mood: { type: Type.STRING },
                statusNote: { type: Type.STRING },
              },
              required: ['characterId', 'newFact'],
            },
          },
          suggestedSceneCue: { type: Type.STRING },
          suggestedAudioCue: { type: Type.STRING },
        },
        required: ['plotTitle', 'plotSummary'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    plotTitle?: string;
    plotSummary?: string;
    characterUpdates?: Array<{
      characterId: string;
      newFact: string;
      mood?: string;
      statusNote?: string;
    }>;
    suggestedSceneCue?: string;
    suggestedAudioCue?: string;
  };

  const updates = (parsed.characterUpdates ?? []).filter((upd) =>
    state.characters.some((c) => c.id === upd.characterId)
  );
  const discoveredCount = updates.length;

  const apply: StateUpdate = (current) => {
    let nextState = current;
    if (parsed.plotTitle && parsed.plotSummary) {
      nextState = applyStateAction(nextState, {
        type: 'plot.add',
        title: parsed.plotTitle,
        category: 'milestone',
        summary: parsed.plotSummary,
      });
    }
    for (const upd of updates) {
      const existing = nextState.characters.find((c) => c.id === upd.characterId);
      if (!existing) continue;
      const facts = existing.dossier.discoveredFacts.includes(upd.newFact)
        ? existing.dossier.discoveredFacts
        : [...existing.dossier.discoveredFacts, upd.newFact];
      nextState = applyStateAction(nextState, {
        type: 'character.patch',
        characterId: upd.characterId,
        needsPatch: upd.mood ? { mood: upd.mood } : undefined,
        dossierPatch: {
          discoveredFacts: facts,
          ...(upd.statusNote ? { statusNote: upd.statusNote } : {}),
        },
      });
    }
    if (unanalyzed.length > 0) {
      nextState = applyStateAction(nextState, {
        type: 'transcript.markAnalyzed',
        entryIds: unanalyzed.map((t) => t.id),
      });
    }
    return nextState;
  };

  const cueText = [
    parsed.suggestedSceneCue ? `Szenen-Impuls: ${parsed.suggestedSceneCue}` : '',
    parsed.suggestedAudioCue ? `Audio-Impuls: ${parsed.suggestedAudioCue}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const summary = `Chronist aktualisiert: „${parsed.plotTitle ?? 'Chronik'}“${discoveredCount ? ` (${discoveredCount} Charakter-Fakten ergänzt)` : ''}${cueText ? ` — ${cueText}` : ''}.`;

  return { apply, summary, discoveredCount };
}

export async function generateStageWidgetWithAi(
  state: SessionState,
  userPrompt: string
): Promise<StageWidget> {
  const ai = getAiClient();
  const models = getGeminiModels();
  const delta = buildDeltaContext(state);

  const response = await ai.models.generateContent({
    model: models.text,
    contents: `${delta.briefingText}\n\nErstelle eine sofort anzeigbare, visuell hochwertige Tabletop-Visualisierung (z.B. Preisliste, Handout, Taktik-Skizze, Rätsel, Diagramm oder Infotafel) zum Thema:\n"${userPrompt}"`,
    config: {
      systemInstruction:
        'Du erzeugst eigenständige HTML-Dokumente (mit inline CSS & optionalem SVG) für die dunkle Beamer-Spielerbühne von Chronik Studio. Nutze dunklen Hintergrund (#11151d), warmes Gold (#e5a93b) oder kühles Cyan (#38bdf8), hohe Kontraste, saubere Typografie (system-ui/Georgia) und keine externen Ressourcen oder Netzwerk-Skripte. Antworte als JSON.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          html: { type: Type.STRING, description: 'Vollständiges, eigenständiges HTML-Dokument' },
          tags: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['title', 'html'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    title?: string;
    html?: string;
    tags?: string[];
  };

  return {
    id: createId('widget'),
    title: parsed.title?.trim() || 'KI-Visualisierung',
    kind: 'html',
    content: parsed.html || '<html><body style="background:#111;color:#eee;padding:24px">Keine Ausgabe</body></html>',
    source: 'llm',
    tags: parsed.tags?.slice(0, 4) ?? ['KI-Widget'],
    createdAt: new Date().toISOString(),
  };
}

export async function generateWorldSnapshotSummary(state: SessionState): Promise<{
  summary: string;
  storyTitle: string;
}> {
  try {
    const ai = getAiClient();
    const models = getGeminiModels();
    const response = await ai.models.generateContent({
      model: models.text,
      contents: JSON.stringify({
        world: state.world,
        locations: state.locations.map((l) => ({ name: l.name, kind: l.kind, summary: l.summary })),
        uniqueItems: state.uniqueItems.map((i) => ({ name: i.name, desc: i.description })),
        recentPlot: state.plotLog.slice(0, 6),
        recentChat: state.chat
          .filter((c) => !isPrivateChatMessage(c))
          .slice(-8)
          .map((c) => `${c.speaker}: ${c.text}`),
      }),
      config: {
        systemInstruction:
          'Fasse alle weltrelevanten Fakten, Orte, Gesetze, Völker und Unikat-Gegenstände zusammen (ohne Details der aktuellen Handlung), und finde zusätzlich eine prägnante Überschrift von maximal 4 Worten für den bisherigen Spielverlauf.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            storyTitle: { type: Type.STRING },
          },
          required: ['summary', 'storyTitle'],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      summary?: string;
      storyTitle?: string;
    };
    return {
      summary: parsed.summary || state.world.originStory,
      storyTitle: parsed.storyTitle || `${state.world.name} Chronik`,
    };
  } catch {
    return {
      summary: `${state.world.originStory} Orte: ${state.locations.map((l) => l.name).join(', ')}.`,
      storyTitle: `${state.world.name} Sitzung`,
    };
  }
}

export async function synthesizeNpcSpeech(
  text: string,
  voiceName: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr' = 'Charon',
  style = 'Atmosphärische, natürliche deutsche Rollenspiel-Stimme',
  onlyQuotes = true
): Promise<string> {
  const ttsAi = getTtsClient();
  const models = getGeminiModels();
  const quotes = onlyQuotes ? [...text.matchAll(/[„"]([^„“"]+)[“"]/g)].map((m) => m[1].trim()) : [];
  const spokenText = quotes.length > 0 ? quotes.join(' ') : text;

  const response = await ttsAi.models.generateContent({
    model: models.tts,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: spokenText,
            speechMetadata: { style },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Keine Audiodaten vom Sprachmodell erhalten.');
  }
  return base64Audio;
}

export async function transcribeVoiceInput(base64Audio: string, mimeType: string): Promise<string> {
  const ai = getAiClient();
  const models = getGeminiModels();
  const response = await ai.models.generateContent({
    model: models.transcribe,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64Audio,
          },
        },
        {
          text: 'Transkribiere diese deutsche Sprachaufnahme vom Rollenspieltisch präzise als reinen Text ohne Zusätze oder Zeitstempel. Wenn nur Stille, Rauschen oder unverständliche Nebengeräusche enthalten sind, antworte exakt mit LEER.',
        },
      ],
    },
  });
  const text = (response.text ?? '').trim();
  if (!text || /^leer\.?$/i.test(text) || /^\[?(stille|rauschen|musik|pause)\]?\.?$/i.test(text)) {
    return '';
  }
  return text;
}
