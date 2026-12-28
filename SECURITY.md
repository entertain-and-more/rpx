# Security Policy / Sicherheitsrichtlinie

> **Response times:** This is a small open-source project. All response times named in this repository are goals, not commitments.
>
> **Antwortzeiten:** Dies ist ein kleines Open-Source-Projekt. Alle in diesem Repository genannten Antwortzeiten sind Ziele, keine Zusagen.

[English](#english) | [Deutsch](#deutsch)

---

## English

### Supported Versions

| Version | Status | Notes |
| --- | --- | --- |
| `2.0.x` | Supported | Active RPX v2 (Chronik Studio) release line |
| `1.0.x` | Archived | Legacy PySide6 Desktop preserved at `archive/v1-desktop` / tag `v1.0.0` |
| `< 1.0.0` | Unsupported | End of life |

### Reporting a Vulnerability

We take the security and privacy of **RPX v2 (Chronik Studio)** and tabletop campaigns seriously. If you discover a security issue (for example authentication bypass, path traversal in ZIP bundles or workspace routes, HTML/SVG widget XSS bypass, Python sandbox escape, or accidental host secret leakage), please report it responsibly.

**Please do NOT report security vulnerabilities through public GitHub issues.**

Use one of these confidential reporting channels:
- **Email**: [kontakt@lukas-geiger-ai.de](mailto:kontakt@lukas-geiger-ai.de)
- **GitHub Security Advisory**: Open a private report via the [Security tab](https://github.com/entertain-and-more/rpx/security/advisories/new)

### Response Goals & SLA

- **48-Hour Acknowledgment SLA**: Receipt acknowledged within 48 hours.
- **5-Business-Day Triage SLA**: Initial technical triage and severity rating within 5 business days.
- **Regular Updates**: Status updates provided at least every 7 business days until patch release.

### Security Invariants (`2.0.0`)

- **Local-First Offline Default**: Runs 100% locally without telemetry or cloud accounts. External Gemini API requests occur only when `GEMINI_API_KEY` is explicitly configured and an AI action is triggered.
- **LAN GM Authentication Gate**: Non-loopback and proxy-forwarded (`X-Forwarded-For`, `Forwarded`, `X-Real-IP`) HTTP mutations, workspace reads/writes, campaign operations, and WebSocket `action` / `sfx:trigger` frames enforce `Authorization: Bearer <RPX_GM_TOKEN>`, `X-RPX-GM-Token`, or the `HttpOnly` session cookie issued by `POST /api/v1/gm/auth`.
- **Same-Origin Rule**: Login-free loopback access and the session cookie only count for requests from RPX's own pages under `localhost`, `127.0.0.1` or `[::1]` (cookie: the page's own host). Everything else needs the GM token.
- **Login Throttling**: Five failed attempts on the GM or player login route from one address lock that login for up to 60 seconds. Requests carrying the GM token directly are not throttled; a self-chosen `RPX_GM_TOKEN` must therefore be long and random (the generated one is).
- **GM-Only Material**: Table transcript, plot notes, snapshots, AI prompts, handouts, location triggers, prepared widgets, items not shown on stage and private dossier fields are not sent to `/stage`, `/play` or unauthenticated clients. Players see their own dossier and items. Items of a player character without a PIN are visible to every client, because anyone can pick that character on `/play`.
- **Per-Character Companion Isolation & Whisper Confidentiality**: `/stage` is read-only and strictly public; `/play` isolates character actions behind per-character scrypt-hashed PINs and in-memory Bearer tokens without granting GM authority. Private messages (`isPrivate` / `role: 'whisper'`) are filtered server-side per authenticated caller across `GET /api/v1/state`, `POST /api/v1/play/action`, and WebSocket `state:sync` broadcasts (GM sees all; `/stage` and unauthenticated clients never receive private messages; authenticated players only see public messages plus whispers where they are sender or recipient).
- **Opt-In Python Runner Trust Boundary (`RPX_ENABLE_PYTHON_RUNNER=1`)**: Server-side Python execution (`/api/v1/python/run` and AI tool `run_python_widget`) is **disabled by default (`HTTP 403`)**. AST allowlisting, `python -I`, minimal environment forwarding (`GEMINI_API_KEY` and `RPX_GM_TOKEN` stripped), and a 4s timeout are hardening layers, **not** OS-level or container isolation — scripts execute under the server OS account's privileges. Enable `RPX_ENABLE_PYTHON_RUNNER=1` strictly in trusted single-GM environments for trusted inputs.
- **Verified ZIP Bundles (`rpx-chronik-bundle-v2`)**: Exported archives include SHA-256 checksums for every file; imports enforce strict fail-closed entry-path sanitization (Zip-Slip / reserved-name / symlink rejection) and hash verification.
- **Crash-Safe Atomic Persistence**: Writes stage through temp files + `fsync` + atomic replace with `.bak` recovery and corrupt quarantine backups.

### Statutory Disclaimer (§ 521 BGB)

This software is provided as an unremunerated open-source contribution. Under German statutory law (§ 521 BGB), author liability is strictly limited to intent and gross negligence.

---

## Deutsch

### Unterstützte Versionen

| Version | Status | Hinweis |
| --- | --- | --- |
| `2.0.x` | Unterstützt | Aktive Linie **RPX v2 (Chronik Studio)** |
| `1.0.x` | Archiviert | Frühere PySide6-Desktop-Linie unter `archive/v1-desktop` / Tag `v1.0.0` |
| `< 1.0.0` | Nicht unterstützt | Lebenszyklus beendet |

### Melden einer Sicherheitslücke

Wir nehmen die Sicherheit von **RPX v2 (Chronik Studio)** und deinen Kampagnendaten sehr ernst. Sollten dir Schwachstellen auffallen (z. B. Auth-Umgehung, Pfad-Traversal bei ZIP-Backups oder Workspace-Dateien, Widget-Sanitizer-Lücken, Sandbox-Ausbruch oder Geheimnis-Leaks), melde sie bitte vertraulich.

**Bitte melde Sicherheitslücken NICHT über öffentliche GitHub Issues.**

Nutze stattdessen folgende Kanäle:
- **E-Mail**: [kontakt@lukas-geiger-ai.de](mailto:kontakt@lukas-geiger-ai.de)
- **GitHub Security Advisory**: Privaten Bericht über den [Sicherheits-Reiter](https://github.com/entertain-and-more/rpx/security/advisories/new) eröffnen

### Reaktionsziele & SLA

- **48-Stunden-Eingangsbestätigung**: Rückmeldung innerhalb von 48 Stunden.
- **5-Werktage-Triage**: Technische Ersteinschätzung innerhalb von 5 Werktagen.
- **Laufende Updates**: Statusberichte mindestens alle 7 Werktage bis zur Behebung.

### Sicherheits-Invarianten (`2.0.0`)

- **Local-First & Offline-Standard**: Keine Telemetrie, kein Tracking, kein Pflicht-Account. Ausgehende Anfragen an die Gemini-API erfolgen nur, wenn du selbst einen `GEMINI_API_KEY` setzt und KI-Aktionen auslöst.
- **LAN-GM-Authentifizierung**: Zugriffe aus dem LAN oder hinter Proxy-Headern (`X-Forwarded-For`, `Forwarded`, `X-Real-IP`) erfordern für alle schreibenden/privilegierten Routen sowie WebSocket-`action`/`sfx:trigger`-Frames ein gültiges GM-Token (`Bearer` / `X-RPX-GM-Token` / `HttpOnly`-Cookie).
- **Nur eigene Seiten**: Der anmeldefreie lokale Zugriff und das Sitzungs-Cookie gelten nur für Anfragen von RPX-eigenen Seiten unter `localhost`, `127.0.0.1` oder `[::1]` (Cookie: der eigene Host der Seite). Alles andere braucht das GM-Token.
- **Anmeldebremse**: Nach fünf Fehlversuchen an der Anmeldung für Spielleitung oder Spieler ist diese Anmeldung für dieselbe Adresse bis zu 60 Sekunden gesperrt. Anfragen, die das GM-Token direkt mitschicken, werden nicht gebremst; ein selbst gewähltes `RPX_GM_TOKEN` muss deshalb lang und zufällig sein (das erzeugte ist es).
- **Material nur für die Spielleitung**: Tischmitschrift, Handlungsnotizen, Schnappschüsse, KI-Anweisungen, Handouts, Orts-Auslöser, vorbereitete Widgets, nicht gezeigte Gegenstände und private Dossierfelder werden nicht an `/stage`, `/play` oder nicht angemeldete Clients gesendet. Spieler sehen ihr eigenes Dossier und ihre Gegenstände. Gegenstände einer Spielfigur ohne PIN sind für alle sichtbar, weil jeder diese Figur unter `/play` wählen kann.
- **Spieler-Isolation & Flüstern-Vertraulichkeit**: `/stage` ist rein lesend und strikt öffentlich; `/play` kapselt Spieleraktionen per scrypt-gehashtem Charakter-PIN und In-Memory-Bearer-Token ohne GM-Rechte. Private Nachrichten (`isPrivate` / `role: 'whisper'`) werden serverseitig je authentifiziertem Client über `GET /api/v1/state`, `POST /api/v1/play/action` sowie WebSocket-`state:sync`-Broadcasts gefiltert (GM sieht alle; `/stage` und unauthentifizierte Clients erhalten niemals private Nachrichten; authentifizierte Spieler sehen ausschließlich öffentliche Nachrichten sowie Flüsternachrichten, bei denen sie selbst Sender oder Empfänger sind).
- **Opt-in-Vertrauensgrenze für den Python-Runner (`RPX_ENABLE_PYTHON_RUNNER=1`)**: Die serverseitige Python-Ausführung (`/api/v1/python/run` und KI-Tool `run_python_widget`) ist **standardmäßig deaktiviert (`HTTP 403`)**. AST-Allowlist, `python -I`, bereinigte Umgebung (`GEMINI_API_KEY`/`RPX_GM_TOKEN` entfernt) und 4-Sekunden-Zeitlimit ersetzen **keine** Betriebssystem- oder Container-Isolation — Skripte laufen mit den Rechten des Server-Benutzerkontos. Setze `RPX_ENABLE_PYTHON_RUNNER=1` ausschließlich in vertrauenswürdigen Einzel-Spielleiter-Umgebungen für vertrauenswürdige Eingaben.
- **Verifizierte ZIP-Backups (`rpx-chronik-bundle-v2`)**: Jede Datei wird mit SHA-256 gesichert; der Import lehnt Pfad-Traversal (Zip-Slip), Symlinks, reservierte Windows-Namen und Prüfsummenabweichungen strikt ab.
- **Absturzsichere Persistenz**: Atomares Schreiben (`tmp` + `fsync` + `rename`) samt `.bak`-Wiederherstellung und Quarantäne für beschädigte Dateien.

### Gesetzlicher Haftungshinweis (§ 521 BGB)

Dieses Projekt ist eine unentgeltliche Open-Source-Schenkung im Sinne der §§ 516 ff. BGB. Die Haftung ist gemäß **§ 521 BGB** auf **Vorsatz und grobe Fahrlässigkeit** beschränkt; ergänzend gilt die MIT-Lizenz.
