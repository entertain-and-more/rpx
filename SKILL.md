---
name: "rpx-chronik-studio"
version: "2.0.0"
description: >-
  Control and automate RPX v2 (Chronik Studio): local-first tabletop RPG GM
  console (/), synchronized second-screen player stage (/stage), PIN-protected
  smartphone companion (/play), sandboxed cross-platform Python visualization
  runner, multi-campaign SHA-256 ZIP backups, and deterministic state API.
---

# RPX v2 (Chronik Studio) — Static Agent Skill & API Reference

> This file documents the canonical control surface of **RPX v2 (`2.0.0`)** in `entertain-and-more/rpx`.
> At runtime, every running server also exposes dynamic instance-specific `/SKILL.md` and `/llms.txt` endpoints populated with the active world, characters, and base URL.
> Looking for the legacy **RPX Pro v1 (PySide6 Desktop)** codebase? See branch [`archive/v1-desktop`](https://github.com/entertain-and-more/rpx/tree/archive/v1-desktop) and release [`v1.0.0`](https://github.com/entertain-and-more/rpx/releases/tag/v1.0.0).
> **Python 3 Runner Security Boundary:** `POST /api/v1/python/run` (and AI tool `run_python_widget`) are **disabled by default (`HTTP 403`)**. AST allowlisting and `-I` do not isolate OS-level process privileges; set `RPX_ENABLE_PYTHON_RUNNER=1` strictly in trusted GM environments.

## 1. Quickstart & Entry Surfaces

- **Windows 1-Click Starter:** `START_RPX.bat` (or alias `START.bat`, pure ASCII, installs/builds if needed, starts production server on `PORT=3000`, opens `http://127.0.0.1:3000`)
- **CLI Commands:**
  - `bun install` (or `npm install`)
  - `bun run dev` — development server (`tsx server.ts` with live Vite middleware)
  - `bun run lint` — TypeScript verification (`tsc --noEmit`)
  - `bun run build` — production Vite frontend (`dist/`) + esbuild server bundle (`dist-server/server.mjs`)
  - `npm start` / `node scripts/run-server.mjs` — start production server (`0.0.0.0:3000`)
  - `bun test` — execute full engine + server verification suite (`src/shared/engine.test.ts` + `server/server.test.ts`)
- **Web Routes:**
  - `/` — GM Studio Console (`Regie & Chat`, `Welt & Karte`, `Biograph & Figuren`, `Missionen & Regeln`, `Mischpult & Bühne`, `KI & Schnittstelle`)
  - `/stage` — Read-only Beamer / Second-Screen Player Display (WebSocket synced + Web Audio synth/uploads)
  - `/play` — Mobile Smartphone Companion (character selection with per-character scrypt PIN + Bearer token auth, inventory, private whispers, live polls)

## 2. Authentication Model

- **Loopback Convenience (`127.0.0.1` / `::1`):** Mutating GM endpoints work directly on loopback without extra headers unless forwarded via proxy headers (`X-Forwarded-For`, `Forwarded`, `X-Real-IP`), opened under a host name other than `localhost` / `127.0.0.1` / `[::1]`, triggered by a page of another origin, or `RPX_GM_REQUIRE_TOKEN_ON_LOOPBACK=1` is set.
- **LAN / Agent Access (`Authorization: Bearer <token>`):** All mutating or privileged GM routes (`POST/PUT/PATCH/DELETE` on `/api/v1/actions`, `/api/v1/sfx`, `/api/v1/python/run`, `/api/v1/stage/widgets`, `/api/v1/session/reset`, `/api/v1/characters/:id/pin`, `/api/v1/workspace/files*`, `/api/v1/uploads/audio`, `/api/v1/worlds/snapshot*`, `/api/v1/campaigns*`, `/api/v1/ai/*`) and WebSocket `action` / `sfx:trigger` frames require `Authorization: Bearer <RPX_GM_TOKEN>`, `X-RPX-GM-Token`, or the `HttpOnly` cookie obtained via `POST /api/v1/gm/auth`.
- **GM Token Source:** Configure `RPX_GM_TOKEN` in environment or inspect auto-generated token in `data/.gm_token` (or `GET /api/v1/gm/status` from localhost).
- **State Confidentiality Filtering (`GET /api/v1/state`, `WS /ws`, `POST /api/v1/play/action`):** Server filters `chat` per authenticated client role. GM sees all messages; `/stage` (`?view=stage` or unauthenticated) never receives `isPrivate` / `whisper` entries; authenticated `/play` players (`X-RPX-Player-Token`, `Authorization: Bearer <playerToken>`, or `?playerToken=`) see only public messages plus private whispers where they are sender or recipient. Table transcript, plot notes, snapshots, AI prompts, handouts, location triggers, prepared widgets, items not shown on stage and private dossier fields are GM-only; players also see their own items and dossier.
- **Login Throttling:** After 5 failed attempts per address, the login routes `POST /api/v1/gm/auth` and `POST /api/v1/play/auth` (per character) answer `429` with `Retry-After` for up to 60 seconds. Requests that carry the GM token directly are not throttled, so a self-chosen `RPX_GM_TOKEN` must be long and random.
- **Player Companion Separation:** `/play` authenticates per character via `POST /api/v1/play/auth` `{ characterId, pin }` and dispatches player whispers/polls/rolls via `POST /api/v1/play/action` using the returned player Bearer token.

## 3. Core API Contract

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /llms.txt`, `GET /SKILL.md` | Public | Dynamic LLM discovery & active entity IDs |
| `GET /api/v1/gm/status` | Public | Auth state, offline/online AI state, models, campaigns (`gmToken` loopback-only) |
| `POST /api/v1/gm/auth`, `POST /api/v1/gm/logout` | Public | Exchange GM token for `HttpOnly` cookie session / revoke |
| `GET /api/v1/state` | Public / Role-Filtered | `SessionState` JSON filtered by caller role (GM: all; Player token: public + own whispers; `/stage`/unauth: public only) |
| `GET /api/v1/context?since=<n>` | Public / Role-Filtered | Token-saving delta briefing (`briefingText`, `structured`, token savings, excludes private whispers). Agents on another machine need the GM token to see the table transcript |
| `POST /api/v1/actions` | GM | Apply deterministic `StateAction` and persist atomically + per-role filtered WS broadcast |
| `POST /api/v1/python/run` | GM + `RPX_ENABLE_PYTHON_RUNNER=1` | Execute AST-filtered Python 3 widget script for trusted GM inputs (`403` when disabled) |
| `POST /api/v1/stage/widgets` | GM | Push sanitized HTML/SVG/image widget to `/stage` |
| `GET /api/v1/campaigns` | Public | List isolated campaigns + active campaign ID |
| `POST /api/v1/campaigns` | GM | Create fresh (`seed`) or cloned (`clone`) campaign |
| `POST /api/v1/campaigns/:id/activate` | GM | Switch active campaign & per-campaign PIN store |
| `GET /api/v1/campaigns/export` | GM | Download SHA-256 verified `rpx-chronik-bundle-v2` ZIP archive |
| `POST /api/v1/campaigns/import` | GM | Import verified `rpx-chronik-bundle-v2` ZIP (`{ zipBase64, name?, activate? }`) |
| `GET /api/v1/ai/status` | Public | Check Gemini key status, offline mode flag, and configured models (`200`) |
| `POST /api/v1/ai/{turn,biograph,widget,tts,transcribe,listen}` | GM | Optional Gemini automation (`503 offlineMode: true` without key on Gemini routes + audio STT; `GET /api/v1/ai/status`, `GET /api/v1/gm/status`, and `/ai/listen` text capture return `200`) |

## 4. Environment Variables

- `GEMINI_API_KEY`: Optional. Omit to run 100% offline with clean `503` guidance and Copy-Paste Delta prompts.
- `RPX_GEMINI_MODEL` (default `gemini-4-hydrogen`), `RPX_GEMINI_IMAGE_MODEL` (`gemini-4-hydrogen-image`), `RPX_GEMINI_TTS_MODEL` (`gemini-3.8-flash-lite-tts`), `RPX_GEMINI_TRANSCRIBE_MODEL` (`gemini-3.5-transcribe`).
- `RPX_GM_TOKEN`: Optional explicit GM token for LAN access (otherwise generated in `data/.gm_token`).
- `RPX_ENABLE_PYTHON_RUNNER`: Opt-in (`1` = enabled, default disabled -> HTTP `403`). Server-side Python runs under the server OS account without OS/container isolation; set to `1` only for trusted GM inputs.
- `PYTHON_BIN`: Optional explicit Python 3 binary path (when `RPX_ENABLE_PYTHON_RUNNER=1`); otherwise auto-resolved cross-platform (`python` -> `py -3` -> `python3` on Windows; `python3` -> `/usr/bin/python3` -> `/opt/homebrew/bin/python3` on macOS/Linux).
- `RPX_DATA_DIR`: Optional storage root override (defaults to `./data`).
