# RPX v2 — Chronik Studio

[English](README.md) | [Deutsch](README_de.md)

[![CI](https://github.com/entertain-and-more/rpx/actions/workflows/tests.yml/badge.svg)](https://github.com/entertain-and-more/rpx/actions/workflows/tests.yml)
[![Version](https://img.shields.io/badge/Version-2.1.0-blue.svg)](https://github.com/entertain-and-more/rpx/releases)
[![Offline-fähig](https://img.shields.io/badge/Modus-Local--First%20%7C%20Offline--bereit-success.svg)](#offline-modus--optionale-ki)
[![LLM Bereit](https://img.shields.io/badge/llms.txt%20%7C%20SKILL.md-bereit-purple.svg)](SKILL.md)
[![Lizenz](https://img.shields.io/badge/Lizenz-MIT-green.svg)](LICENSE)
[![Organisation](https://img.shields.io/badge/Org-entertain--and--more-0055ff.svg)](https://github.com/entertain-and-more)

> **RPX v2 (Chronik Studio)** ist ein MIT-lizenziertes Local-First-Regiepult für Pen-&-Paper-Rollenspiele mit Spielleiter-Konsole (`/`), synchronisierter Spieler-Bühne (`/stage`), PIN-geschütztem Smartphone-Companion (`/play`), vertraulichkeitsgefiltertem Flüstern, Opt-in-Python-3-Visualisierungs-Runner, SHA-256-verifizierten Multi-Kampagnen-ZIP-Backups und agentenfähiger API (`/SKILL.md` & `/llms.txt`).

> [!NOTE]
> **Du suchst RPX Pro v1 (PySide6 Desktop `1.0.0`)?**
>
> Die frühere Python/Qt-Desktop-Generation wurde vor dem Cutover unverändert auf dem Branch [`archive/v1-desktop`](https://github.com/entertain-and-more/rpx/tree/archive/v1-desktop) und als GitHub Release [`v1.0.0`](https://github.com/entertain-and-more/rpx/releases/tag/v1.0.0) dauerhaft archiviert.

---

## Architektur im Überblick

```mermaid
flowchart LR
    GM["Regiepult (/)"] -->|"REST + WS Bearer/Cookie"| Server["Express + WebSocket Server (:3000)"]
    Host["Localhost (127.0.0.1)"] -->|"Direktzugriff"| Server
    LAN["LAN-Gerät (0.0.0.0)"] -->|"GM-Token-Login"| Server
    Stage["Spieler-Bühne (/stage, Read-Only)"] <-->|"WS state-sync + Audio"| Server
    Play["Smartphone (/play)"] -->|"scrypt-PIN + Bearer"| Server
    Server -->|"Atomar tmp+fsync+rename"| Store["Multi-Kampagnen + SHA-256-ZIP"]
    Server -->|"Opt-in RPX_ENABLE_PYTHON_RUNNER=1"| Python["Python-3-Runner (nur vertrauensw. GM)"]
    Server -.->|"Optional GEMINI_API_KEY"| Gemini["Gemini-KI (oder HTTP 503 Offline-Hinweis)"]
```

---

## Kernfunktionen

| Bereich | Beschreibung |
|---|---|
| **Regiepult (`/`)** | Sechs strukturierte Bereiche: *Regie & Chat*, *Welt & Karte* (interaktive Orte, verschiebbare Figuren-Tokens, Trigger), *Biograph & Figuren*, *Missionen & Regeln* (Würfel, Kampf, Survival, Reise), *Mischpult & Bühne* und *KI & Schnittstelle*. |
| **Spieler-Bühne (`/stage`)** | Read-Only-Beamer-/TV-Ansicht mit vier Genre-Themes (`studio`, `fantasy`, `scifi`, `dystopia`), Tag-/Nacht-Beleuchtung, Crossfade-Web-Audio + eigenen MP3/WAV-Uploads, Würfel-Overlays und HTML/SVG-Widgets (strikt öffentlich ohne private Flüsternachrichten). |
| **Smartphone-Companion (`/play`)** | Per QR-Code erreichbare Spieleransicht mit optionalem scrypt-PIN je Charakter, geheimem Flüstern an den Spielleiter (serverseitig über HTTP & WebSocket je authentifiziertem Spieler gefiltert), Inventar, Vitalwerten und Live-Abstimmungen. |
| **LAN-Schutz & Rollentrennung** | Auf `127.0.0.1` / `::1` arbeitet das Regiepult ohne Zusatz-Login. Über das Netzwerk (`0.0.0.0`) oder Proxy-Header sichern `RPX_GM_TOKEN` / `.gm_token`, Bearer-Auth bzw. ein `HttpOnly`-Cookie sämtliche schreibenden GM-Routen und WebSocket-Aktionen. |
| **Absturzsichere Kampagnen & ZIP** | Getrennte Kampagnen-Ordner (`data/campaigns/<id>/`), atomares Schreiben samt `.bak`-Wiederherstellung und Quarantäne unter `data/backups/` sowie portabler PKZIP-Export/-Import (`rpx-chronik-bundle-v2`) mit SHA-256-Prüfsummen und Zip-Slip-Schutz. |
| **Python-3-Visualisierungs-Runner** | **Standardmäßig deaktiviert (`HTTP 403`)**; erfordert explizites Server-Opt-in `RPX_ENABLE_PYTHON_RUNNER=1` nur in vertrauenswürdigen Spielleiter-Umgebungen. Da AST-Allowlist, `python -I`, minimale Env und 4s-Timeout keine OS-/Container-Isolation ersetzen, läuft Code mit Rechten des Serverkontos. Plattformübergreifend (`python`, `py -3`, `python3`, `PYTHON_BIN`). |
| **Offline-Modus & Agenten-API** | Läuft vollständig ohne `GEMINI_API_KEY`. Liefert `/SKILL.md`, `/llms.txt`, kompakte Delta-Kontexte (`/api/v1/context`) und 1-Klick-Copy-Paste-Prompts für beliebige Web-KIs oder lokale LLMs. |

---

## Schnellstart

### 1. Windows-1-Klick-Start

Doppelklicke auf **`START_RPX.bat`** (oder `START.bat`). Der reine ASCII-Starter prüft `bun`/`node`, installiert bei Bedarf Abhängigkeiten, baut `dist/` und `dist-server/server.mjs`, startet den Produktionsserver auf `http://127.0.0.1:3000`, zeigt dein privates GM-LAN-Token an und öffnet automatisch den Browser.

### 2. Kommandozeile (Windows, macOS, Linux)

```bash
git clone https://github.com/entertain-and-more/rpx.git
cd rpx
bun install

# Entwicklungsmodus (Vite + API + WebSocket)
bun run dev

# Produktions-Build & Start
bun run build
npm start
```

Oberflächen im Browser:
- **Spielleiter-Regiepult:** `http://127.0.0.1:3000/`
- **Beamer / Zweitmonitor-Bühne:** `http://127.0.0.1:3000/stage`
- **Smartphone-Companion:** `http://127.0.0.1:3000/play` auf diesem Rechner. Auf dem Smartphone den QR-Code unter *KI & Schnittstelle* scannen: Er enthält die Netzwerkadresse des Rechners, die auch das Startfenster zeigt.

Die Oberfläche gibt es auf Deutsch und Englisch (Umschalter `DE | EN` im Regiepult und in der Smartphone-Ansicht, je Gerät gespeichert; ohne Wahl entscheidet die Browsersprache). Kampagneninhalte werden nicht übersetzt.

---

## Offline-Modus & optionale KI

RPX v2 funktioniert **standardmäßig komplett offline ohne `GEMINI_API_KEY`**:
- Weltkarte, Würfel, Kampf-/Reisesimulation, Mischpult inkl. MP3/WAV-Uploads, HTML/SVG-Widgets, Multi-Kampagnen und SHA-256-ZIP-Backups benötigen keinerlei Internetverbindung (Python-Runner optional per `RPX_ENABLE_PYTHON_RUNNER=1`).
- Ohne gesetzten `GEMINI_API_KEY` (oder bei Platzhalter `MY_GEMINI_API_KEY`) antworten Gemini-abhängige Endpunkte (`/api/v1/ai/{turn,biograph,widget,tts,transcribe}` sowie Audio-STT mit `audioBase64` auf `/api/v1/ai/listen`) sauber mit HTTP `503` JSON (`{ ok: false, available: false, offlineMode: true, hint }`), während `GET /api/v1/ai/status`, `GET /api/v1/gm/status` und Texteingaben an `/api/v1/ai/listen` weiter regulär HTTP `200` liefern.
- Unter *KI & Schnittstelle* -> **Copy-Paste-Prompt (Offline / Web-KI)** lassen sich kompakte Briefings direkt in jede externe Web-KI oder ein lokales Modell kopieren.

Bei hinterlegtem `GEMINI_API_KEY` in `.env` (siehe `.env.example`) lassen sich die Modelle flexibel per Umgebungsvariable steuern:

| Variable | Standardwert | Verwendung |
|---|---|---|
| `RPX_GEMINI_MODEL` | `gemini-4-hydrogen` | Spielleiter, Weltdesigner, Biograph, Rollenprüfung & Widgets |
| `RPX_GEMINI_IMAGE_MODEL` | `gemini-4-hydrogen-image` | Konfigurierbares Bildmodell |
| `RPX_GEMINI_TTS_MODEL` | `gemini-3.8-flash-lite-tts` | Optionale Sprachausgabe (TTS) |
| `RPX_GEMINI_TRANSCRIBE_MODEL` | `gemini-3.5-transcribe` | Optionale Spracherkennung (STT) |
| `RPX_GM_TOKEN` | *(auto in `data/.gm_token`)* | GM-Zugangs-Token für LAN-Zugriffe |
| `RPX_ENABLE_PYTHON_RUNNER` | `0` *(deaktiviert)* | Explizites Opt-in (`1`) für `/api/v1/python/run` in vertrauenswürdigen GM-Umgebungen |
| `PYTHON_BIN` | *(automatisch)* | Optionaler Pfad zu Python 3 (wenn Runner aktiviert) |
| `RPX_DATA_DIR` | `./data` | Eigenes Datenverzeichnis für Kampagnen & Backups |

---

## Entwicklung & Tests

```bash
bun run lint     # TypeScript-Prüfung (tsc --noEmit)
bun run build    # Produktions-Build (Client + dist-server/server.mjs)
bun run test     # Engine-Suite (17 Tests) + Server A1-A5 Suite (13 Tests)
bun run clean    # Plattformübergreifendes Aufräumen
```

GitHub Actions (`.github/workflows/tests.yml`) prüft TypeScript, Produktions-Build, ASCII-Starter sowie alle Tests unter `ubuntu-latest`, `macos-latest` und `windows-latest`.

---

## Ökosystem, Richtlinien & Lizenz

| Datei | Inhalt |
|---|---|
| [`SKILL.md`](SKILL.md) / [`llms.txt`](llms.txt) | Maschinenlesbare Agenten-Spezifikation (zusätzlich live vom Server ausgeliefert) |
| [`SECURITY.md`](SECURITY.md) | Sicherheits-Invarianten, LAN-Auth-Schutz, 48h-SLA & Meldewege |
| [`PRIVACY_POLICY.md`](PRIVACY_POLICY.md) | Datenschutz-Erklärung (Local-First & expliziter KI-Key-Opt-in) |
| [`SUPPORT.md`](SUPPORT.md) | FAQ & Systemvoraussetzungen |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Plan-D-Workflow & Qualitäts-Gates |
| [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md) | Übersicht aller permissiven Abhängigkeiten (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `ISC`) |
| [`NOTICE`](NOTICE) & [`LICENSE`](LICENSE) | Copyright (c) 2026 Lukas Geiger · MIT-Lizenz · [`entertain-and-more`](https://github.com/entertain-and-more) & [`open201miles`](https://github.com/open201miles) |
| Archiv `v1.0.0` | [`archive/v1-desktop`](https://github.com/entertain-and-more/rpx/tree/archive/v1-desktop) · [Release `v1.0.0`](https://github.com/entertain-and-more/rpx/releases/tag/v1.0.0) |

### Gesetzlicher Haftungshinweis (§ 521 BGB)

Diese Open-Source-Software wird unentgeltlich unter der [MIT-Lizenz](LICENSE) bereitgestellt; gemäß **§ 521 BGB** ist die Haftung des Urhebers auf Vorsatz und grobe Fahrlässigkeit beschränkt.
