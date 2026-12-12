# Contributing to RPX v2 (Chronik Studio)

[English](#english) | [Deutsch](#deutsch)

---

<a id="english"></a>
## English

Thank you for contributing to **RPX v2 (Chronik Studio)**!

### Architecture & Design Invariants

1. **Local-First & Clean Offline Mode**: All tabletop state (`session.json`, `.bak`, world snapshots, workspace files, audio uploads) lives locally under `data/campaigns/<id>/` (or `RPX_DATA_DIR`). Without `GEMINI_API_KEY`, built-in AI endpoints return clean HTTP `503` offline JSON payloads while every tabletop, Python sandbox, campaign, and companion feature remains operational.
2. **LAN Auth Separation**: Mutating GM routes and WebSocket actions enforce GM token/cookie auth outside unproxied loopback; `/stage` stays read-only and `/play` stays scoped to per-character PIN Bearer tokens.
3. **Atomic Persistence & ZIP Integrity**: Persistence always uses temp-file + `fsync` + atomic rename with `.bak` recovery; campaign ZIP bundles (`rpx-chronik-bundle-v2`) enforce strict entry validation and SHA-256 verification.
4. **Cross-Platform Parity**: Keep Python resolution, npm scripts (`clean`), and launchers (`START_RPX.bat`, pure ASCII) functional on Windows, macOS, and Linux.

### Development Workflow (Plan D) & Quality Gates

- Local git work happens in your clone (e.g. `C:\_Local_DEV\repos\rpx`), creating feature branches and PRs against `master` (never push directly to `master`).
- Before opening a PR, verify all gates locally:
  ```bash
  bun install
  bun run lint     # tsc --noEmit
  bun run build    # vite build && node scripts/build-server.mjs
  bun test         # engine.test.ts + server.test.ts
  bun run clean
  ```
- Keep security reports private per [SECURITY.md](SECURITY.md).

### Statutory Notice (§ 521 BGB)

Provided free of charge under the [MIT License](LICENSE). Liability is limited to intent and gross negligence pursuant to § 521 BGB.

---

<a id="deutsch"></a>
## Deutsch

Vielen Dank für deinen Beitrag zu **RPX v2 (Chronik Studio)**!

### Architektur- & Qualitäts-Invarianten

1. **Local-First & sauberer Offline-Modus**: Alle Kampagnendaten liegen lokal unter `data/campaigns/<id>/` (bzw. `RPX_DATA_DIR`). Ohne `GEMINI_API_KEY` liefern KI-Endpunkte sauberes HTTP `503` im Offline-Format, während alle Tisch-, Python-, Kampagnen- und Companion-Funktionen offline weiterlaufen.
2. **LAN-Schutz & Rollentrennung**: Schreibende GM-Routen und WebSocket-Aktionen prüfen im LAN das GM-Token bzw. Cookie; `/stage` bleibt lesend und `/play` nutzt pro Figur gehashte scrypt-PINs plus Bearer-Token.
3. **Atomare Speicherung & ZIP-Integrität**: Speichervorgänge nutzen `tmp` + `fsync` + atomares Umbenennen samt `.bak`-Wiederherstellung; ZIP-Exporte (`rpx-chronik-bundle-v2`) prüfen Pfade gegen Zip-Slip und alle Dateien per SHA-256.
4. **Plattformübergreifend**: Python-Suche, `clean`-Skript und `START_RPX.bat` (reines ASCII) müssen unter Windows, macOS und Linux sauber laufen.

### Entwicklungs-Workflow (Plan D) & Prüf-Gates

- Entwicklung über lokale Feature-Branches und Pull Requests gegen `master` (niemals direkt auf `master` pushen).
- Vor jedem PR alle Prüfungen lokal ausführen:
  ```bash
  bun install
  bun run lint
  bun run build
  bun test
  bun run clean
  ```
- Sicherheitslücken bitte vertraulich über [SECURITY.md](SECURITY.md) melden.

### Gesetzlicher Hinweis (§ 521 BGB)

Bereitgestellt als unentgeltliche Open-Source-Software unter der [MIT-Lizenz](LICENSE); Haftung gemäß § 521 BGB beschränkt auf Vorsatz und grobe Fahrlässigkeit.
