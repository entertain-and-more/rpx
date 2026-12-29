# RPX v2 — Chronik Studio

[English](README.md) | [Deutsch](README_de.md)

[![CI](https://github.com/entertain-and-more/rpx/actions/workflows/tests.yml/badge.svg)](https://github.com/entertain-and-more/rpx/actions/workflows/tests.yml)
[![Version](https://img.shields.io/badge/version-2.1.0-blue.svg)](https://github.com/entertain-and-more/rpx/releases)
[![Offline Capable](https://img.shields.io/badge/mode-Local--First%20%7C%20Offline%20Ready-success.svg)](#offline-mode--optional-ai)
[![LLM Ready](https://img.shields.io/badge/llms.txt%20%7C%20SKILL.md-ready-purple.svg)](SKILL.md)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Org](https://img.shields.io/badge/org-entertain--and--more-0055ff.svg)](https://github.com/entertain-and-more)

> **RPX v2 (Chronik Studio)** is an MIT-licensed, local-first tabletop RPG control studio with a Game Master console (`/`), a synchronized player stage (`/stage`), a PIN-protected smartphone companion (`/play`), confidentiality-filtered whispers, an opt-in Python 3 visualization runner, SHA-256 verified multi-campaign ZIP backups, and an agent-native API (`/SKILL.md` & `/llms.txt`).

> [!NOTE]
> **Looking for RPX Pro v1 (PySide6 Desktop `1.0.0`)?**
>
> The earlier Python/Qt desktop generation was frozen unchanged before the v2 cutover and remains permanently available on branch [`archive/v1-desktop`](https://github.com/entertain-and-more/rpx/tree/archive/v1-desktop) and GitHub Release [`v1.0.0`](https://github.com/entertain-and-more/rpx/releases/tag/v1.0.0).

---

## Architecture Overview

```mermaid
flowchart LR
    GM["GM Console (/)"] -->|"REST + WS Bearer/Cookie"| Server["Express + WebSocket Server (:3000)"]
    Host["Localhost (127.0.0.1)"] -->|"Direct Loopback Auth"| Server
    LAN["LAN Device (0.0.0.0)"] -->|"GM Token Login"| Server
    Stage["Player Stage (/stage, Read-Only)"] <-->|"WS state-sync + audio"| Server
    Play["Smartphone Companion (/play)"] -->|"scrypt PIN + Bearer Token"| Server
    Server -->|"Atomic tmp+fsync+rename"| Store["Multi-Campaign Store + SHA-256 ZIP"]
    Server -->|"Opt-in RPX_ENABLE_PYTHON_RUNNER=1"| Python["Python 3 Runner (Trusted GM Only)"]
    Server -.->|"Optional GEMINI_API_KEY"| Gemini["Gemini AI (or HTTP 503 Offline Hint)"]
```

---

## Key Capabilities

| Area | Details |
|---|---|
| **GM Studio (`/`)** | Six focused workspaces: *Regie & Chat*, *Welt & Karte* (interactive pins, draggable tokens, location triggers), *Biograph & Figuren*, *Missionen & Regeln* (D20/combat/survival/travel), *Mischpult & Bühne*, and *KI & Schnittstelle*. |
| **Player Stage (`/stage`)** | Read-only Beamer / TV display with genre-adaptive themes (`studio`, `fantasy`, `scifi`, `dystopia`), day/night lighting, crossfading Web Audio + uploaded MP3/WAV loops, dice overlays, and HTML/SVG widgets. Never receives private whispers. |
| **Mobile Companion (`/play`)** | QR-accessible mobile UI for players with per-character scrypt-hashed PIN lock, private whispers to the GM (server-filtered per authenticated player across HTTP and WebSocket), inventory/health status, and live table polls. |
| **LAN Security Boundary** | Host loopback (`127.0.0.1` / `::1`) runs without login friction. Any non-loopback or proxy-forwarded GM mutation (`POST/PUT/PATCH/DELETE`, campaign exports, Python runs, WS `action` frames) requires a private GM token (`RPX_GM_TOKEN` or `data/.gm_token`). |
| **Crash-Safe Multi-Campaigns** | Isolated campaign directories (`data/campaigns/<id>/`), atomic temp+`fsync`+rename writes, automatic `.bak` recovery with corrupt file quarantine in `data/backups/`, and SHA-256 verified PKZIP export/import (`rpx-chronik-bundle-v2`) with Zip-Slip protection. |
| **Python 3 Visualization Runner** | **Disabled by default (`HTTP 403`)**; requires explicit server opt-in `RPX_ENABLE_PYTHON_RUNNER=1` strictly in trusted GM environments. Because AST filtering, `python -I`, minimal env, and 4s timeout are not OS-level isolation, executed code runs under the server account's privileges. Cross-platform (`python`, `py -3`, `python3`, `PYTHON_BIN`). |
| **Offline Mode & Agent Interface** | 100% functional locally without `GEMINI_API_KEY`. Provides `/SKILL.md`, `/llms.txt`, token-saving `/api/v1/context` Delta briefings, and one-click Copy-Paste Web-LLM prompts. |

---

## Quickstart

### 1. Windows 1-Click Launch

Double-click **`START_RPX.bat`** (or `START.bat`). The ASCII-safe launcher checks for `bun`/`node`, installs packages if missing, builds `dist/` and `dist-server/server.mjs` when needed, starts the production server on `http://127.0.0.1:3000`, prints your private GM LAN token to the console, and opens your browser.

### 2. Command Line (Windows, macOS, Linux)

```bash
git clone https://github.com/entertain-and-more/rpx.git
cd rpx
bun install

# Development server (Vite + API + WebSocket)
bun run dev

# Or production build & run
bun run build
npm start
```

Open:
- **GM Console:** `http://127.0.0.1:3000/`
- **Beamer / TV Player Stage:** `http://127.0.0.1:3000/stage`
- **Smartphone Companion:** `http://127.0.0.1:3000/play` on this computer. On phones, scan the QR code in *KI & Schnittstelle*: it contains the network address of the host, which the start window shows as well.

The interface is available in German and English (`DE | EN` switch in the GM console and the smartphone view, saved per device; the browser language decides until you choose). Campaign content is not translated.

---

## Offline Mode & Optional AI

RPX v2 runs **completely offline by default** without any `GEMINI_API_KEY`:
- Worlds, interactive maps, dice, combat/travel simulation, soundboards, custom audio uploads, manual HTML/SVG widgets, multi-campaign switching, and SHA-256 ZIP backups all work with zero external calls (server-side Python widgets optionally via `RPX_ENABLE_PYTHON_RUNNER=1`).
- When no `GEMINI_API_KEY` is configured (or left as `MY_GEMINI_API_KEY`), Gemini-dependent endpoints (`/api/v1/ai/{turn,biograph,widget,tts,transcribe}` plus audio `audioBase64` STT on `/api/v1/ai/listen`) return structured HTTP `503` JSON (`{ ok: false, available: false, offlineMode: true, hint }`), while `GET /api/v1/ai/status`, `GET /api/v1/gm/status`, and local text entries on `/api/v1/ai/listen` continue returning `200`.
- Use the **Copy-Paste-Prompt (Offline / Web-KI)** tab in *KI & Schnittstelle* to hand off compact Delta briefings to any external chat interface or local LLM.

If you choose to supply your own `GEMINI_API_KEY` in `.env` (see `.env.example`), you can override the configured model names at any time:

| Variable | Default | Purpose |
|---|---|---|
| `RPX_GEMINI_MODEL` | `gemini-4-hydrogen` | GM, World Designer, Biograph, Role-Gating & Widgets |
| `RPX_GEMINI_IMAGE_MODEL` | `gemini-4-hydrogen-image` | Optional image model selector |
| `RPX_GEMINI_TTS_MODEL` | `gemini-3.8-flash-lite-tts` | Optional voice synthesis (TTS) |
| `RPX_GEMINI_TRANSCRIBE_MODEL` | `gemini-3.5-transcribe` | Optional microphone transcription (STT) |
| `RPX_GM_TOKEN` | *(auto in `data/.gm_token`)* | GM Bearer/Login token for LAN requests |
| `RPX_ENABLE_PYTHON_RUNNER` | `0` *(disabled)* | Opt-in (`1`) for `/api/v1/python/run` & AI `run_python_widget` in trusted GM environments |
| `PYTHON_BIN` | *(auto-detected)* | Explicit Python 3 executable override (when Python runner enabled) |
| `RPX_DATA_DIR` | `./data` | Custom storage location for campaigns & backups |

---

## Development & Test Verification

```bash
bun run lint     # TypeScript typecheck (tsc --noEmit)
bun run build    # Production Vite frontend + esbuild dist-server/server.mjs
bun run test     # Engine tests (17) + A1-A5 security/persistence/offline server tests (13)
bun run clean    # Cross-platform build cleanup
```

GitHub Actions (`.github/workflows/tests.yml`) runs lint, production build, ASCII launcher verification, and the full `bun test` suite across `ubuntu-latest`, `macos-latest`, and `windows-latest`.

---

## Ecosystem, Policies & Licensing

| Resource | Purpose |
|---|---|
| [`SKILL.md`](SKILL.md) / [`llms.txt`](llms.txt) | Machine-readable agent playbook & static discovery metadata (also dynamic at runtime) |
| [`SECURITY.md`](SECURITY.md) | Security invariants, LAN auth boundaries, 48h SLA & responsible disclosure |
| [`PRIVACY_POLICY.md`](PRIVACY_POLICY.md) | Local-first privacy statement & explicit AI opt-in boundaries |
| [`SUPPORT.md`](SUPPORT.md) | Usage FAQ & system requirements |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Plan D workflow, quality gates & architectural invariants |
| [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md) | Permissive dependency inventory (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `ISC`) |
| [`NOTICE`](NOTICE) & [`LICENSE`](LICENSE) | Copyright (c) 2026 Lukas Geiger · MIT License · [`entertain-and-more`](https://github.com/entertain-and-more) & [`open201miles`](https://github.com/open201miles) |
| Legacy `v1.0.0` Archive | [`archive/v1-desktop`](https://github.com/entertain-and-more/rpx/tree/archive/v1-desktop) · [Release `v1.0.0`](https://github.com/entertain-and-more/rpx/releases/tag/v1.0.0) |

### Statutory Notice (§ 521 BGB)

This software is provided free of charge under the [MIT License](LICENSE). Under German statutory law (§ 521 BGB), author liability is limited to intent and gross negligence.
