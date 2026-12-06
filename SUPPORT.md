# Support — RPX v2 (Chronik Studio)

[English version below](#english)

---

## Deutsch

Vielen Dank, dass du **RPX v2 (Chronik Studio)** nutzt!

RPX v2 ist eine freie, quelloffene Local-First-Workstation unter der MIT-Lizenz für Pen-&-Paper-Rollenspiele mit Spielleiter-Regiepult (`/`), Beamer-Bühne (`/stage`), Smartphone-Companion (`/play`), Python-Sandbox und Multi-Kampagnen-ZIP-Backups.

### 1. Hilfe & Dokumentation

- **Hauptdokumentation:** Ausführliche Anleitungen findest du in [README.md](README.md) und [README_de.md](README_de.md).
- **Agenten- & API-Referenz:** [SKILL.md](SKILL.md) und [llms.txt](llms.txt).
- **Frühere Desktop-Version (`v1.0.0`):** Die archivierte PySide6-Version liegt unverändert auf dem Branch [`archive/v1-desktop`](https://github.com/entertain-and-more/rpx/tree/archive/v1-desktop) und unter Release [`v1.0.0`](https://github.com/entertain-and-more/rpx/releases/tag/v1.0.0).
- **Fehler & Ideen:** Bitte erstelle ein Issue im [GitHub Issue Tracker](https://github.com/entertain-and-more/rpx/issues).
- **Sicherheitshinweise:** Vertrauliche Meldungen bitte gemäß [SECURITY.md](SECURITY.md) einreichen.

### 2. Häufige Fragen (FAQ)

- **Funktioniert RPX v2 komplett ohne `GEMINI_API_KEY`?**
  Ja. Im Offline-Modus laufen Weltkarte, Charakter-Album, Würfel, Kampf-/Reisesimulation, Mischpult inkl. eigener MP3/WAV-Uploads, die lokale Python-Sandbox, Multi-Kampagnen, SHA-256-ZIP-Backups, `/stage` und `/play` vollständig lokal. Für externe Web-LLMs steht unter *KI & Schnittstelle* ein 1-Klick-Copy-Paste-Prompt bereit.
- **Warum fragt ein Tablet oder Handy im WLAN nach einem GM-Token?**
  Direkt auf dem Host (`http://127.0.0.1:3000`) ist das Regiepult automatisch freigeschaltet. Über das LAN (`0.0.0.0:3000`) schützt das GM-Token schreibende Spielleiter-Routen vor unbefugtem Zugriff durch Spieler. Spieler selbst nutzen einfach `/play` (optional per Charakter-PIN geschützt) oder `/stage`.
- **Wie erstelle ich eine tragbare Sicherung einer Kampagne?**
  Unter *Welt & Karte* -> *Kampagnen-Verwaltung & Portables ZIP-Backup* auf **ZIP exportieren** klicken. Die erzeugte `.zip`-Datei enthält ein SHA-256-verifiziertes `manifest.json`, `session.json`, Welt-Archive, Workspace-Notizen und hochgeladene Audiodateien.

### 3. Systemvoraussetzungen

- **Laufzeit:** Node.js `>= 20` oder Bun `>= 1.3` (Windows-1-Klick-Start via `START_RPX.bat` bzw. `START.bat`)
- **Optional:** Python `>= 3.10` für die lokale Visualisierungs-Sandbox (Windows/macOS/Linux; konfigurierbar via `PYTHON_BIN`)
- **Optional:** `GEMINI_API_KEY` in `.env` für eingebaute KI-Züge, TTS/STT und KI-Widgets

---

<a id="english"></a>
## English

Thank you for using **RPX v2 (Chronik Studio)**!

RPX v2 is an MIT-licensed, local-first tabletop RPG workstation combining a GM studio (`/`), second-screen player stage (`/stage`), smartphone companion (`/play`), local Python sandbox, and verified multi-campaign ZIP backups.

### 1. Help & Documentation

- **Main Documentation:** [README.md](README.md) (EN) and [README_de.md](README_de.md) (DE).
- **Agent & API Reference:** [SKILL.md](SKILL.md) and [llms.txt](llms.txt).
- **Legacy Desktop (`v1.0.0`):** Preserved on branch [`archive/v1-desktop`](https://github.com/entertain-and-more/rpx/tree/archive/v1-desktop) and release [`v1.0.0`](https://github.com/entertain-and-more/rpx/releases/tag/v1.0.0).
- **Bugs & Feature Requests:** Open an issue on the [GitHub Issue Tracker](https://github.com/entertain-and-more/rpx/issues).
- **Security:** See [SECURITY.md](SECURITY.md) for private disclosure channels.

### 2. FAQ

- **Does RPX v2 work without a `GEMINI_API_KEY`?**
  Yes. Maps, character dossiers, dice rolling, combat/travel simulation, audio mixing & uploads, Python visualization sandbox, multi-campaign management, ZIP backup export/import, `/stage`, `/play`, and one-click Copy-Paste Delta prompts for external LLMs all work offline locally.
- **Why do LAN devices ask for a GM token when opening `/`?**
  Direct `127.0.0.1` loopback access works out of the box, whereas LAN clients opening the GM console must authenticate with the private GM token printed at startup (or copied from *KI & Schnittstelle* on the host). Players connect to `/play` with per-character PINs or watch `/stage`.

### 3. Requirements

- **Runtime:** Node.js `>= 20` or Bun `>= 1.3` (Windows one-click launch via `START_RPX.bat` / `START.bat`)
- **Optional:** Python `>= 3.10` for the visualization sandbox (Windows/macOS/Linux; override via `PYTHON_BIN`)
- **Optional:** `GEMINI_API_KEY` in `.env` if you want built-in Gemini AI turns, voice TTS/STT, or AI widget generation
