import type { SessionState } from '../src/shared/types.ts';
import { buildDeltaContext } from '../src/shared/engine.ts';
import { isPythonRunnerEnabled } from './pythonRunner.ts';

export function renderLlmsTxt(baseUrl: string, state: SessionState): string {
  const delta = buildDeltaContext(state);
  const pyState = isPythonRunnerEnabled() ? 'aktiv (RPX_ENABLE_PYTHON_RUNNER=1)' : 'standardmäßig deaktiviert (HTTP 403 ohne RPX_ENABLE_PYTHON_RUNNER=1)';
  return `# RPX v2 — Chronik Studio

> LLM-natives Tabletop-RPG-Regiepult mit synchronisierter Spielerbühne (/stage), Smartphone-Companion (/play), Vertraulichkeitsfilter für private Flüsternachrichten, GM-Auth im LAN, Multi-Kampagnen-ZIP-Backup und Opt-in-Python-Visualisierungs-Runner.

## Aktive Session
- Welt: ${state.world.name} (${state.world.subtitle})
- Theme: ${state.world.genreTheme}
- Zeit im Spiel: ${state.world.inGameTime} (${state.stage.dayPhase})
- Aktive Figuren: ${state.characters.filter((c) => c.active).map((c) => c.name).join(', ')}
- Token-Ersparnis (Delta vs. Vollzustand): ~${delta.savedPercent}% (${delta.estimatedTokens} statt ${delta.fullHistoryTokens} Tokens)
- Python-Runner-Status: ${pyState}

## Authentifizierung & Vertraulichkeit
- Lokaler Host (\`127.0.0.1\` / \`::1\`): Schreibende GM-Routen sind ohne Zusatzheader freigeschaltet (sofern nicht über Proxy weitergeleitet oder von einer fremden Webseite ausgelöst).
- LAN / Remote-Agenten: Erfordern \`Authorization: Bearer <RPX_GM_TOKEN>\` (oder \`X-RPX-GM-Token\`).
- Flüsternachrichten (\`isPrivate\` / \`whisper\`): \`GET /api/v1/state\`, \`POST /api/v1/play/action\` und WebSocket-\`state:sync\` filtern serverseitig je Rolle (GM sieht alle; authentifizierte Spieler per Player-Token nur eigene gesendete/empfangene; \`/stage\` & Unauthentifizierte sehen nur öffentliche Nachrichten). Mitschrift, Handlungsnotizen und KI-Anweisungen erhält nur die Spielleitung, auch über \`/api/v1/context\`.

## Einstiegspunkte für KI-Agenten
- [Vollständiges Agenten-Playbook (SKILL.md)](${baseUrl}/SKILL.md): Alle API-Routen, deterministische Aktionen, Auth-Header, Kampagnen-Backup und Python-Beispiele.
- [Kompakter Delta-Kontext (JSON & Markdown)](${baseUrl}/api/v1/context): Token-sparender Zustand für laufende Spielzüge.
- [Vollständiger Spielzustand](${baseUrl}/api/v1/state): Rollengefilterter SessionState inkl. Welt, Karte, Biograph-Dossiers, Items und Regel-Adaptern.
- [KI-Status (Offline/Online)](${baseUrl}/api/v1/ai/status): Prüft konfigurierten Key und aktive Modellnamen (immer HTTP 200).
- [Deterministische Aktions-API](${baseUrl}/api/v1/actions): Zustand atomar verändern (Würfel, Kampf-/Zeit-Simulation, HP, Unikat-Items, Orte, Licht, Missionen, Abstimmungen).
- [Opt-in-Python-Visualisierungs-Runner](${baseUrl}/api/v1/python/run): Aktuell ${pyState}; läuft unter Serverkontorechten ohne OS-Isolation (nur für vertrauenswürdige GM-Eingaben).
- [Live-Visualisierung / Widget-Bühne](${baseUrl}/api/v1/stage/widgets): Fertige HTML-, SVG- oder Bild-Visualisierungen direkt auf die Spielerbühne pushen.
- [Kampagnen & ZIP-Export/Import](${baseUrl}/api/v1/campaigns): Mehrere Kampagnen verwalten sowie portables ZIP-Backup (\`rpx-chronik-bundle-v2\`) exportieren/importieren.
- [Workspace-Dateizugriff](${baseUrl}/api/v1/workspace/files): Strukturierte Notiz- und Handout-Dateien lesen und schreiben.

## Synchronisierte Oberflächen
- Spielleiter-Konsole: ${baseUrl}/
- Spieler-Bühne (Beamer/TV, Read-Only): ${baseUrl}/stage
- Smartphone-Companion (Spieler, PIN-geschützt): ${baseUrl}/play
`;
}

export function renderSkillMd(baseUrl: string, state: SessionState): string {
  return `---
name: "chronik-studio-gm"
description: >-
  Steuere RPX v2 (Chronik Studio) als externer KI-Spielleiter, Weltdesigner,
  Biograph oder Visualisierungs-Agent. Nutze die deterministische State-Engine
  zur Token-Ersparnis und pushe Live-Karten, Handouts, Lichteffekte und Widgets
  direkt auf die synchronisierte Spielerbühne (/stage) und die Smartphones (/play).
---

# RPX v2 (Chronik Studio) — Agent Skill & API-Playbook

Basis-URL dieser Instanz: \`${baseUrl}\`
Aktive Welt: **${state.world.name}** (Theme: \`${state.world.genreTheme}\`)

## 0. Authentifizierung (LAN vs. Loopback)

- Auf \`127.0.0.1\` / \`::1\` sind schreibende GM-Endpunkte direkt freigeschaltet.
- Über LAN (\`0.0.0.0:3000\`) oder bei aktivierter Token-Pflicht schützt der Server alle mutierenden GM-Routen sowie WebSocket-\`action\`-Frames per \`Authorization: Bearer $RPX_GM_TOKEN\` (bzw. \`X-RPX-GM-Token\`).
- Spieler auf \`/play\` nutzen weiterhin ihren Charakter-PIN über \`POST /api/v1/play/auth\` + \`POST /api/v1/play/action\`.

## 1. Goldene Regel: Token-Ersparnis durch Delta-Kontext

Rufe vor jedem Zug **zuerst** den kompakten Delta-Kontext ab statt des gesamten Spielstands:

\`\`\`bash
curl -s "${baseUrl}/api/v1/context"
\`\`\`

Antwort enthält \`briefingText\`, \`structured\`, \`estimatedTokens\` und \`savedPercent\`.
Nur wenn du tiefes Weltwissen benötigst, rufe \`GET ${baseUrl}/api/v1/state\` ab.

---

## 2. Deterministische Aktionen (\`POST /api/v1/actions\`)

Sende strukturierte Aktionen — alle verbundenen Bildschirme (GM, Beamer \`/stage\`, Smartphones \`/play\`) aktualisieren sich sofort per WebSocket:

\`\`\`bash
curl -X POST "${baseUrl}/api/v1/actions" \\
  -H "Authorization: Bearer $RPX_GM_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "type": "chat.post",
    "speaker": "Spielleiter",
    "role": "gm",
    "text": "Die Laterne vor der Tür flackert und erlischt."
  }'
\`\`\`

Weitere Aktionen: \`location.enter\`, \`stage.setLightEffect\`, \`stage.setDayPhase\`, \`dice.roll\`, \`character.patch\`, \`item.transferUnique\`, \`poll.create\`, \`sim.advanceTime\`, \`sim.resolveCombat\`.

---

## 3. Opt-in Python-Visualisierungs-Runner (\`POST /api/v1/python/run\`) & Widgets

Standardmäßig aus Sicherheitsgründen **deaktiviert (\`HTTP 403 python_runner_disabled\`)**, da AST-Allowlist und \`python -I\` keine OS-/Container-Isolation ersetzen (Skripte laufen mit Serverkontorechten). Nur bei explizitem Server-Opt-in \`RPX_ENABLE_PYTHON_RUNNER=1\` für vertrauenswürdige Spielleiter-Eingaben nutzbar:

\`\`\`bash
curl -X POST "${baseUrl}/api/v1/python/run" \\
  -H "Authorization: Bearer $RPX_GM_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Gruppen-Lebenskraft (Python)",
    "code": "bars = []\\nfor i, c in enumerate(SESSION[\"characters\"]):\\n    w = int((c[\"hp\"]/max(1,c[\"maxHp\"]))*300)\\n    bars.append(f\"<text x=20 y={60+i*42} fill=#f3ede2 font-size=14>{c[\\\"name\\\"]}</text><rect x=190 y={44+i*42} width={w} height=22 rx=4 fill=#e5a93b/>\")\\nprint(\"<svg viewBox=\\\"0 0 560 260\\\" xmlns=\\\"http://www.w3.org/2000/svg\\\" style=\\\"background:#11151d\\\">\" + \"\".join(bars) + \"</svg>\")",
    "pushToStage": true,
    "activate": true
  }'
\`\`\`

Alternativ fertiges HTML/SVG per \`POST ${baseUrl}/api/v1/stage/widgets\` senden.

---

## 4. Multi-Kampagnen, ZIP-Backup & Workspace-Dateien

- Kampagnen auflisten / wechseln / erstellen / ZIP exportieren & importieren:
  - \`GET ${baseUrl}/api/v1/campaigns\`
  - \`POST ${baseUrl}/api/v1/campaigns\` (\`{ "name": "...", "mode": "seed" | "clone" }\`)
  - \`POST ${baseUrl}/api/v1/campaigns/:id/activate\`
  - \`GET ${baseUrl}/api/v1/campaigns/export\` (liefert \`rpx-chronik-bundle-v2\` ZIP-Archiv)
  - \`POST ${baseUrl}/api/v1/campaigns/import\` (\`{ "zipBase64": "...", "name": "..." }\`)
- Workspace-Dateien (GM-Token geschützt im LAN):
  - \`GET ${baseUrl}/api/v1/workspace/files\`
  - \`GET ${baseUrl}/api/v1/workspace/files/<dateiname>\`
  - \`PUT ${baseUrl}/api/v1/workspace/files/<dateiname>\`

---

## 5. Offline-Betrieb & KI-Status

- \`GET ${baseUrl}/api/v1/ai/status\`: Liefert \`{ available, offlineMode, provider, models, hint }\`.
- Ohne \`GEMINI_API_KEY\` liefern Gemini-abhängige Routen \`/api/v1/ai/{turn,biograph,widget,tts,transcribe}\` sowie Audio-STT auf \`/api/v1/ai/listen\` (\`audioBase64\`) sauber HTTP \`503\` mit \`{ ok: false, available: false, offlineMode: true, hint }\` statt unkontrolliertem \`502\`; Status-Endpunkte (\`GET /api/v1/ai/status\`, \`GET /api/v1/gm/status\`) sowie \`POST /api/v1/ai/listen\` mit Texteingabe (\`text\`) antworten weiter regulär mit HTTP \`200\`.

---

## 6. Aktuelle Entitäts-IDs (Schnellreferenz)

### Orte
${state.locations.map((l) => `- \`${l.id}\`: ${l.name} (${l.kind}${l.interiorImage ? ', Innen+Außen' : ', nur Außen'})`).join('\n')}

### Charaktere
${state.characters.map((c) => `- \`${c.id}\`: ${c.name} (${c.category}, Steuerung: ${c.controller}, ${c.needs.hp}/${c.needs.maxHp} ${state.rules.lifeUnitName})`).join('\n')}

### Unikat-Items
${state.uniqueItems.map((i) => `- \`${i.id}\`: ${i.name} (aktuell bei ${i.ownerType}:${i.ownerId})`).join('\n')}
`;
}
