# Third-Party Licenses & Software Inventory (RPX v2 — Chronik Studio)

> **Project:** `entertain-and-more/rpx` (`2.1.0`, RPX v2 — Chronik Studio)
> **Audited:** 2026-12-06
> **Repository License:** [MIT License](LICENSE)
> **Canonical Notice:** [NOTICE](NOTICE)
> **Plain-Text Companion:** [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt)

---

## Executive Summary

RPX v2 (Chronik Studio) is licensed under the permissive [MIT License](LICENSE).
All verified npm runtime and development dependencies use permissive open-source licenses (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `ISC`), with **zero copyleft dependencies** in the runtime tree.

Legacy RPX Pro v1 (`1.0.0`, PySide6/Qt6 LGPL-3.0 desktop application) remains archived separately on branch [`archive/v1-desktop`](https://github.com/entertain-and-more/rpx/tree/archive/v1-desktop) and tag [`v1.0.0`](https://github.com/entertain-and-more/rpx/releases/tag/v1.0.0).

---

## Runtime Dependencies (Verified from `package.json` & installed metadata)

| Package | Spec | Role | License |
| --- | --- | --- | --- |
| `react` | `^19.0.1` | Declarative UI rendering | MIT |
| `react-dom` | `^19.0.1` | Browser DOM integration | MIT |
| `express` | `^4.21.2` | HTTP API & production static server | MIT |
| `express-rate-limit` | `^8.7.6` | Limits failed login attempts | MIT |
| `ws` | `^8.23.1` | Real-time state & audio WebSocket sync | MIT |
| `lucide-react` | `^0.546.0` | Studio, stage & mobile iconography | ISC |
| `motion` | `^12.23.24` | Scene & overlay transitions | MIT |
| `qrcode` | `^1.5.4` | Local LAN QR generation for `/play` | MIT |
| `dotenv` | `^17.2.3` | Local `.env` configuration loader | BSD-2-Clause |
| `@google/genai` | `^3.7.0` | Optional Gemini API SDK (idle when offline) | Apache-2.0 |
| **Python Standard Library** *(optional host runtime)* | `3.10+` | Sandboxed `server/pythonRunner.ts` script execution | PSF-2.0 |

---

## Build & Development Dependencies

| Package | Spec | Role | License |
| --- | --- | --- | --- |
| `vite` | `^8.3.0` | Frontend dev server & production bundler | MIT |
| `@vitejs/plugin-react` | `^6.1.1` | React JSX transform | MIT |
| `tailwindcss` / `@tailwindcss/vite` | `^4.3.3` | Utility styling | MIT |
| `autoprefixer` | `^10.4.21` | CSS vendor prefixing | MIT |
| `esbuild` | `^0.28.0` | Server bundle compilation (`dist-server/server.mjs`) | MIT |
| `tsx` | `^4.21.0` | TypeScript runtime for dev server | MIT |
| `typescript` | `^7.0.2` | Static type checking (`tsc --noEmit`) | Apache-2.0 |
| `@types/{express,node,qrcode,react,react-dom,ws}` | see `package.json` | TypeScript definitions | MIT |

---

## Campaign Data & User Content

All user-authored worlds, maps, character sheets, notes, audio uploads, and exported `rpx-chronik-bundle-v2` ZIP archives remain 100% owned by the user.
