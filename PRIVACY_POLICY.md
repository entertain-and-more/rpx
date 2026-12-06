# Privacy Policy / Datenschutzerklärung

**RPX v2 (Chronik Studio)** — Last updated: 2026-12-06

---

## English

**RPX v2 (Chronik Studio)** (`2.0.0`) is a local-first tabletop RPG control center. By default, it runs completely offline without cloud accounts, telemetry, or analytics.

- **No telemetry or tracking:** RPX contains no analytics, usage tracking, or hidden background phone-home connections.
- **Local storage by default:** Campaigns, worlds, maps, character dossiers, audio uploads, and player PIN hashes remain strictly on your local disk inside `data/campaigns/` (or your configured `RPX_DATA_DIR`).
- **Offline mode vs. optional Gemini API:**
  - When `GEMINI_API_KEY` is **not** set, RPX makes **zero** outbound requests to AI providers. Copy-paste Delta prompts and `/SKILL.md` / `/llms.txt` remain strictly local until you explicitly share them with an external tool.
  - When you **explicitly configure** `GEMINI_API_KEY` in your local `.env`, prompted turn context, audio, or TTS requests are transmitted solely to the configured Google Gemini API using your own API key.
- **LAN & Screen Privacy:** On LAN connections, mutating GM controls and workspace/campaign endpoints are gated behind a private GM token (`RPX_GM_TOKEN` / `.gm_token`), while `/stage` and `/play` expose only public stage projections or PIN-authenticated character controls.

If you have questions, open an issue at https://github.com/entertain-and-more/rpx/issues. Do not include private campaign files or secret tokens in public issues.

Privacy policy URL: https://github.com/entertain-and-more/rpx/blob/master/PRIVACY_POLICY.md

---

## Deutsch

**RPX v2 (Chronik Studio)** (`2.0.0`) ist ein Local-First-Regiepult für Pen-&-Paper-Rollenspiele. Standardmäßig arbeitet die Anwendung vollständig lokal ohne Cloud-Konto, Telemetrie oder Tracking.

- **Keine Telemetrie / Kein Tracking:** RPX enthält keinerlei Analyse-, Tracking- oder versteckte Hintergrundverbindungen.
- **Lokale Datenspeicherung:** Kampagnen, Welten, Karten, Charakter-Dossiers, eigene Audio-Uploads und gehashte Spieler-PINs verbleiben lokal in `data/campaigns/` (bzw. im konfigurierten `RPX_DATA_DIR`).
- **Offline-Betrieb vs. optionale Gemini-API:**
  - Wenn **kein** `GEMINI_API_KEY` gesetzt ist, sendet RPX **keinerlei** Anfragen an externe KI-Anbieter. Copy-Paste-Delta-Prompts sowie `/SKILL.md` / `/llms.txt` verbleiben rein lokal, bis du sie ausdrücklich selbst in ein externes Tool einfügst.
  - Wenn du **ausdrücklich** einen eigenen `GEMINI_API_KEY` in deiner lokalen `.env` hinterlegst, werden KI-Züge, Sprachausgaben oder Transkriptionen ausschließlich über deinen eigenen Schlüssel an die Gemini-API gesendet.
- **LAN- & Bildschirmschutz:** Im lokalen Netzwerk schützt ein privates GM-Token (`RPX_GM_TOKEN` / `.gm_token`) sämtliche schreibenden Spielleiter- und Kampagnen-Endpunkte, während `/stage` und `/play` getrennt angesteuert und Spielercharaktere per scrypt-PIN geschützt werden können.

Bei Fragen eröffne bitte ein Issue unter https://github.com/entertain-and-more/rpx/issues. Veröffentliche dort niemals private Token oder vertrauliche Kampagnendaten.

Datenschutz-URL: https://github.com/entertain-and-more/rpx/blob/master/PRIVACY_POLICY.md
