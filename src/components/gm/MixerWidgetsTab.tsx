import { useState } from 'react';
import {
  Code2,
  Flame,
  Image as ImageIcon,
  MonitorPlay,
  Music,
  Play,
  Plus,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Volume2,
  Zap,
} from 'lucide-react';
import type { MixerMediaItem, SessionState, StateAction } from '../../shared/types';
import { createId } from '../../shared/engine';
import { audioEngine } from '../../utils/audioEngine';
import { fetchJson } from '../../utils/api';
import { t, msg, tx } from '../../i18n';

interface MixerWidgetsTabProps {
  state: SessionState;
  dispatch: (action: StateAction) => Promise<SessionState | null>;
  triggerSfx: (soundId: string, preset?: string, src?: string) => Promise<void>;
  aiOffline?: boolean;
  pythonRunnerEnabled?: boolean;
}

const PYTHON_TEMPLATES: Array<{ id: string; label: string; title: string; code: string }> = [
  {
    id: 'party_hp',
    label: msg('Gruppen-Status (SVG)'),
    title: 'Gruppen-Vitalität (Python SVG)',
    code: `import html

chars = [c for c in SESSION.get("characters", []) if c.get("active")]
unit = SESSION.get("rules", {}).get("lifeUnitName", "LP")
world_name = html.escape(SESSION.get("world", {}).get("name", "Welt"))
in_time = html.escape(SESSION.get("world", {}).get("inGameTime", ""))

rows = []
for i, c in enumerate(chars[:6]):
    y = 78 + i * 44
    hp = c.get("hp", 0)
    max_hp = max(1, c.get("maxHp", 1))
    pct = max(0.0, min(1.0, hp / max_hp))
    bar_w = int(pct * 270)
    color = "#22c55e" if pct > 0.6 else ("#e5a93b" if pct > 0.3 else "#ef4444")
    name = html.escape(c.get("name", "?"))
    mood = html.escape(c.get("mood", ""))
    rows.append(
        f'<text x="28" y="{y+16}" fill="#f3ede2" font-size="14" font-weight="600">{name}</text>'
        f'<rect x="210" y="{y}" width="270" height="22" rx="4" fill="#1d2430" stroke="#334155"/>'
        f'<rect x="210" y="{y}" width="{bar_w}" height="22" rx="4" fill="{color}"/>'
        f'<text x="492" y="{y+16}" fill="#cbd5e1" font-size="13">{hp}/{max_hp} {html.escape(unit)} · {mood}</text>'
    )

height = max(240, 100 + len(rows) * 44)
OUTPUT_SVG = f'''<svg viewBox="0 0 680 {height}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;background:#11151d;font-family:system-ui,sans-serif">
  <text x="28" y="36" fill="#e5a93b" font-size="18" font-weight="700">{world_name} · Gruppen-Status</text>
  <text x="28" y="56" fill="#94a3b8" font-size="12">{in_time} · Generiert per lokaler Python-Sandbox</text>
  {"".join(rows)}
</svg>'''`,
  },
  {
    id: 'tactical_radar',
    label: msg('Karten-Radar (SVG)'),
    title: 'Positions-Radar (Python SVG)',
    code: `import html

locs = SESSION.get("locations", [])
chars = [c for c in SESSION.get("characters", []) if c.get("active")]
items = []
for l in locs:
    cx = 40 + (l.get("x", 50) / 100.0) * 560
    cy = 50 + (l.get("y", 50) / 100.0) * 260
    items.append(
        f'<rect x="{cx-6:.1f}" y="{cy-6:.1f}" width="12" height="12" rx="2" fill="#1e293b" stroke="#e5a93b" stroke-width="1.5"/>'
        f'<text x="{cx:.1f}" y="{cy-11:.1f}" fill="#e2e8f0" font-size="11" text-anchor="middle">{html.escape(l.get("name","")[:22])}</text>'
    )

for c in chars:
    cx = 40 + (c.get("mapX", 50) / 100.0) * 560
    cy = 50 + (c.get("mapY", 50) / 100.0) * 260
    fill = "#38bdf8" if c.get("category") == "pc" else "#f59e0b"
    items.append(
        f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="8" fill="{fill}" stroke="#0f172a" stroke-width="2"/>'
        f'<text x="{cx:.1f}" y="{cy+20:.1f}" fill="#bae6fd" font-size="11" text-anchor="middle">{html.escape(c.get("name",""))}</text>'
    )

OUTPUT_SVG = f'''<svg viewBox="0 0 640 360" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:100%;background:#0c1118;font-family:system-ui,sans-serif">
  <circle cx="320" cy="180" r="145" fill="none" stroke="rgba(56,189,248,0.16)" stroke-dasharray="4 4"/>
  <circle cx="320" cy="180" r="80" fill="none" stroke="rgba(56,189,248,0.12)"/>
  <text x="20" y="28" fill="#e5a93b" font-size="14" font-weight="700">LAGE-RADAR · ORTE &amp; FIGUREN</text>
  {"".join(items)}
</svg>'''`,
  },
  {
    id: 'weapon_table',
    label: msg('Waffen-Vergleich (HTML)'),
    title: 'Waffen- & Schadensmatrix (Python)',
    code: `import html

weapons = SESSION.get("rules", {}).get("weapons", [])
rows = []
for w in weapons:
    acc = w.get("accuracy", 0)
    ev = round((acc / 100.0) * w.get("avgDamage", 0), 2)
    rows.append(
        f"<tr><td>{html.escape(w.get('name',''))}</td><td>{acc}%</td>"
        f"<td>{w.get('minDamage')}/{w.get('avgDamage')}/{w.get('maxDamage')}</td>"
        f"<td class='hi'>{ev}</td></tr>"
    )

OUTPUT_HTML = f'''<!doctype html><html lang="de"><head><meta charset="utf-8"/><style>
body{{margin:0;padding:28px;background:#11151d;color:#f3ede2;font-family:system-ui,sans-serif}}
h1{{margin:0 0 14px;color:#e5a93b;font-size:20px}}
table{{width:100%;border-collapse:collapse;background:#19202c;border:1px solid rgba(212,163,89,.3)}}
th,td{{padding:10px 14px;text-align:left;border-bottom:1px solid rgba(255,255,255,.08);font-size:14px}}
th{{color:#d4a359;font-size:12px;text-transform:uppercase;letter-spacing:.06em}}
.hi{{color:#38bdf8;font-weight:700;font-family:ui-monospace,monospace}}
</style></head><body>
<h1>Erwarteter Schaden pro Angriff (Python-Analyse)</h1>
<table><thead><tr><th>Waffe</th><th>Trefferquote</th><th>Min / Ø / Max</th><th>Ø Erwartungswert</th></tr></thead>
<tbody>{"".join(rows) or "<tr><td colspan='4'>Keine Waffen definiert</td></tr>"}</tbody></table>
</body></html>'''`,
  },
];

export function MixerWidgetsTab({
  state,
  dispatch,
  triggerSfx,
  aiOffline = false,
  pythonRunnerEnabled = false,
}: MixerWidgetsTabProps) {
  const [albumFilter, setAlbumFilter] = useState<'all' | MixerMediaItem['kind']>('all');
  const [widgetPrompt, setWidgetPrompt] = useState('');
  const [widgetBusy, setWidgetBusy] = useState(false);
  const [widgetNotice, setWidgetNotice] = useState<string | null>(null);

  // Audio upload state
  const [audioUploadKind, setAudioUploadKind] = useState<'ambient' | 'sfx'>('ambient');
  const [audioUploadBusy, setAudioUploadBusy] = useState(false);
  const [audioUploadNotice, setAudioUploadNotice] = useState<string | null>(null);

  // Manual HTML/SVG composer
  const [showManualWidget, setShowManualWidget] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualKind, setManualKind] = useState<'html' | 'svg'>('svg');
  const [manualCode, setManualCode] = useState('');

  // Local Python Visualization Sandbox Studio
  const [showPythonStudio, setShowPythonStudio] = useState(true);
  const [pythonTitle, setPythonTitle] = useState(PYTHON_TEMPLATES[0].title);
  const [pythonCode, setPythonCode] = useState(PYTHON_TEMPLATES[0].code);
  const [pythonBusy, setPythonBusy] = useState(false);
  const [pythonStatus, setPythonStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const kindOrder: Record<string, number> = { scene: 0, ambient: 1, sfx: 2, light: 3 };
  const activeBoard = state.mediaAlbum
    .filter((m) => m.inActiveBoard)
    .sort((a, b) => (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9));
  const filteredAlbum = state.mediaAlbum.filter((m) => (albumFilter === 'all' ? true : m.kind === albumFilter));

  async function handleGenerateAiWidget(e: React.FormEvent) {
    e.preventDefault();
    if (!widgetPrompt.trim()) return;
    setWidgetBusy(true);
    setWidgetNotice(null);
    try {
      const res = await fetchJson<{ widget?: { title: string } }>('/api/v1/ai/widget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: widgetPrompt.trim() }),
      });
      if (!res.ok || !res.data?.widget) throw new Error(res.error || t('Widget-Generierung fehlgeschlagen'));
      setWidgetNotice(t('Visualisierung „{title}“ erstellt und bereitgestellt.', { title: res.data.widget.title }));
      setWidgetPrompt('');
    } catch (err) {
      setWidgetNotice(err instanceof Error ? err.message : t('Fehler bei Visualisierung'));
    } finally {
      setWidgetBusy(false);
    }
  }

  async function handlePushManualWidget(e: React.FormEvent) {
    e.preventDefault();
    if (!manualTitle.trim() || !manualCode.trim()) return;
    const res = await fetchJson<{ widget?: { title: string } }>('/api/v1/stage/widgets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: manualTitle.trim(),
        kind: manualKind,
        content: manualCode,
        source: 'gm',
        tags: ['Manuell'],
        activate: true,
      }),
    });
    if (res.ok && res.data?.widget) {
      setManualTitle('');
      setManualCode('');
      setShowManualWidget(false);
      setWidgetNotice(t('Widget „{title}“ auf die Spielerbühne geschaltet.', { title: res.data.widget.title }));
    } else {
      setWidgetNotice(res.error || t('Widget konnte nicht gespeichert werden.'));
    }
  }

  async function handleRunPython(e: React.FormEvent) {
    e.preventDefault();
    if (!pythonCode.trim()) return;
    setPythonBusy(true);
    setPythonStatus(null);
    try {
      const res = await fetchJson<{
        ok?: boolean;
        kind?: string;
        durationMs?: number;
        widget?: { title: string };
        error?: string;
      }>('/api/v1/python/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: pythonTitle.trim() || 'Python-Visualisierung',
          code: pythonCode,
          tags: ['Python', 'Live'],
          pushToStage: true,
          activate: true,
        }),
      });
      if (!res.ok || !res.data?.ok) {
        throw new Error(res.error || t('Python-Ausführung fehlgeschlagen.'));
      }
      setPythonStatus({
        ok: true,
        text: t('„{title}“ ({kind}) in {ms} ms erstellt & auf Spielerbühne geschaltet.', { title: res.data.widget?.title ?? pythonTitle, kind: res.data.kind?.toUpperCase() ?? '', ms: res.data.durationMs ?? 0 }),
      });
    } catch (err) {
      setPythonStatus({
        ok: false,
        text: err instanceof Error ? err.message : t('Python-Skript abgelehnt.'),
      });
    } finally {
      setPythonBusy(false);
    }
  }

  function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      const src = String(reader.result || '');
      if (!src.startsWith('data:image/')) return;
      dispatch({
        type: 'media.add',
        item: {
          id: createId('img'),
          kind: 'image',
          name: file.name.replace(/\.[^.]+$/, ''),
          tags: ['Import'],
          src,
          inActiveBoard: true,
        },
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function handleAudioUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioUploadBusy(true);
    setAudioUploadNotice(null);

    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const dataUrl = String(reader.result || '');
        const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 64) || 'Eigenes Audio';
        const mimeType = file.type || (file.name.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg');
        const res = await fetchJson<{
          ok?: boolean;
          mediaItem?: MixerMediaItem;
          error?: string;
        }>('/api/v1/uploads/audio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mimeType,
            dataBase64: dataUrl,
            kind: audioUploadKind,
            name: cleanName,
            tags: ['Eigene Datei', audioUploadKind === 'sfx' ? 'SFX' : 'Ambient'],
          }),
        });
        if (!res.ok || !res.data?.mediaItem) {
          throw new Error(res.error || t('Audio-Upload fehlgeschlagen.'));
        }
        setAudioUploadNotice(
          audioUploadKind === 'sfx'
 ? t('Audiodatei „{name}“ als Soundeffekt hochgeladen & ins Mischpult gelegt.', { name: res.data.mediaItem.name })
 : t('Audiodatei „{name}“ als Ambient-Loop hochgeladen & ins Mischpult gelegt.', { name: res.data.mediaItem.name })
        );
      } catch (err) {
        setAudioUploadNotice(err instanceof Error ? err.message : t('Upload fehlgeschlagen.'));
      } finally {
        setAudioUploadBusy(false);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function triggerBoardItem(item: MixerMediaItem) {
    if (item.kind === 'image' && item.src) {
      dispatch({ type: 'stage.showImage', src: item.src, title: item.name });
    } else if (item.kind === 'ambient') {
      const isPlaying = state.stage.activeAmbientId === item.id;
      audioEngine.crossfadeAmbient(item.id, item.synthPreset, item.src);
      dispatch({ type: 'stage.setAmbient', soundId: isPlaying ? undefined : item.id });
    } else if (item.kind === 'sfx') {
      triggerSfx(item.id, item.synthPreset, item.src);
    } else if (item.kind === 'light' && item.lightEffect) {
      const next = state.stage.lightEffect === item.lightEffect ? 'none' : item.lightEffect;
      dispatch({ type: 'stage.setLightEffect', lightEffect: next });
      if (next === 'storm') triggerSfx('sfx_thunder', 'thunder');
    }
  }

  return (
    <div className="space-y-6">
      {/* LIVE EVENING MIXING CONSOLE */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--fg)]">
              {t('Live-Mischpult für den Spieleabend')}
            </h2>
            <p className="text-xs text-[var(--fg-muted)]">
              {t('Ein Klick löst Szenenbild, Crossfade-Atmosphäre (MP3/WAV oder Synth), Soundeffekt oder Lichteffekt auf Regiepult & Bühne aus.')}
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[var(--fg-muted)]">
            <label className="flex items-center gap-2">
              <span>{t('Ambience')}</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={state.agents.ambientVolume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  audioEngine.setAmbientVolume(v);
                  dispatch({ type: 'agents.update', patch: { ambientVolume: v } });
                }}
                className="w-20 accent-[var(--accent)]"
              />
            </label>
            <label className="flex items-center gap-2">
              <span>SFX</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={state.agents.sfxVolume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  audioEngine.setSfxVolume(v);
                  dispatch({ type: 'agents.update', patch: { sfxVolume: v } });
                }}
                className="w-20 accent-[var(--accent)]"
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {activeBoard.map((item) => {
            const isActive =
              (item.kind === 'ambient' && state.stage.activeAmbientId === item.id) ||
              (item.kind === 'light' && state.stage.lightEffect === item.lightEffect) ||
              (item.kind === 'image' && state.stage.mode === 'scene' && state.stage.activeImageSrc === item.src);
            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between rounded-md border p-3 transition-colors ${
                  isActive
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] bg-[var(--bg)]'
                }`}
              >
                {item.kind === 'image' && item.src && (
                  <div className="mb-2.5 aspect-video w-full overflow-hidden rounded border border-[var(--border)]">
                    <img
                      src={item.src}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => triggerBoardItem(item)}
                    className="flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] text-[var(--fg-muted)]">
                      {item.kind === 'image' && <ImageIcon className="h-3.5 w-3.5 text-[var(--accent)]" />}
                      {item.kind === 'ambient' && <Volume2 className="h-3.5 w-3.5 text-emerald-400" />}
                      {item.kind === 'sfx' && <Zap className="h-3.5 w-3.5 text-amber-400" />}
                      {item.kind === 'light' && <Flame className="h-3.5 w-3.5 text-red-400" />}
                      <span>
                        {item.kind === 'image'
                          ? t('Szenenbild')
                          : item.kind === 'ambient'
                            ? item.src
                              ? t('Audio-Loop (Datei)')
                              : t('Hintergrund-Loop (Synth)')
                            : item.kind === 'sfx'
                              ? item.src
                                ? t('SFX (Audiodatei)')
                                : t('Einmal-Sound (Synth)')
                              : t('Lichteffekt')}
                      </span>
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-[var(--fg)] hover:text-[var(--accent)]">
                      {item.name}
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={t('{name} aus aktivem Mischpult entfernen', { name: item.name })}
                    onClick={() => dispatch({ type: 'media.toggleActive', mediaId: item.id })}
                    className="rounded p-1 text-[var(--fg-subtle)] hover:text-[var(--fg)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* LIVE VISUALIZATION / SANDBOXED WIDGET STUDIO (LLM & LOCAL PYTHON) */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[var(--fg)]">
              {t('Visualisierungs-Bühne (KI- & Lokale Python-Sandbox)')}
            </h2>
            <p className="text-xs text-[var(--fg-muted)]">
              {t('Führe Python-3-Skripte direkt im Server (mit Live-SESSION-Daten) aus, nutze KI-Widgets oder füge eigenes HTML/SVG ein.')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPythonStudio((v) => !v)}
              className={`flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                showPythonStudio
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--accent)]'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              {t('Python-Studio')}
            </button>
            <button
              type="button"
              onClick={() => setShowManualWidget((v) => !v)}
              className="flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)] whitespace-nowrap"
            >
              <Code2 className="h-3.5 w-3.5" />
              HTML / SVG
            </button>
          </div>
        </div>

        {/* Built-in Sandboxed Python Runner */}
        {showPythonStudio && (
          <form
            onSubmit={handleRunPython}
            className="space-y-3 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--fg)]">
                <Terminal className="h-4 w-4 text-[var(--accent)]" />
                {t('Lokaler Python-Visualisierungs-Runner (Opt-in · lesender SESSION-Zugriff)')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PYTHON_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setPythonTitle(tpl.title);
                      setPythonCode(tpl.code);
                      setPythonStatus(null);
                    }}
                    className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium text-[var(--fg-muted)] hover:border-[var(--accent)] hover:text-[var(--fg)]"
                  >
                    {t('Vorlage: {label}', { label: t(tpl.label) })}
                  </button>
                ))}
              </div>
            </div>

            {!pythonRunnerEnabled && (
              <div className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                {tx('Standardmäßig deaktiviert (HTTP 403): Python-Skripte laufen mit Rechten des Serverkontos ohne OS-Sandbox. Für vertrauenswürdige Spielleiter-Umgebungen mit {variable} aktivieren (HTML/SVG-Editor bleibt jederzeit direkt nutzbar).', {
                  variable: <code className="font-mono-tabular">RPX_ENABLE_PYTHON_RUNNER=1</code>,
                })}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                aria-label={t('Titel des Python-Widgets')}
                value={pythonTitle}
                onChange={(e) => setPythonTitle(e.target.value)}
                placeholder={t('Titel der Python-Visualisierung')}
                className="flex-1 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--fg)]"
              />
              <button
                type="submit"
                disabled={pythonBusy}
                className="flex items-center justify-center gap-1.5 rounded bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" />
                {pythonBusy ? t('Führe aus...') : t('Python ausführen & auf Bühne')}
              </button>
            </div>

            <textarea
              rows={8}
              aria-label={t('Python-Code für Visualisierung')}
              value={pythonCode}
              onChange={(e) => setPythonCode(e.target.value)}
              spellCheck={false}
              className="w-full rounded border border-[var(--border-strong)] bg-[#0b0e14] p-2.5 font-mono-tabular text-xs leading-relaxed text-[#e6edf3]"
            />

            {pythonStatus && (
              <div
                className={`rounded border px-3 py-2 text-xs ${
                  pythonStatus.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-red-500/40 bg-red-500/10 text-red-200'
                }`}
              >
                {t(pythonStatus.text)}
              </div>
            )}
          </form>
        )}

        {aiOffline && (
          <div className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {t('Offline-Modus aktiv: HTML/SVG-Editor, Web-Audio-Synth und eigene MP3/WAV-Uploads arbeiten lokal ohne GEMINI_API_KEY (Python-Runner optional per RPX_ENABLE_PYTHON_RUNNER=1).')}
          </div>
        )}

        <form onSubmit={handleGenerateAiWidget} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            aria-label={t('Visualisierung beschreiben')}
            value={widgetPrompt}
            onChange={(e) => setWidgetPrompt(e.target.value)}
            placeholder={t('z.B. Erstelle eine geheimnisvolle Alchemie-Rätseltafel mit 4 Symbolen für die Spieler...')}
            className="flex-1 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)]"
          />
          <button
            type="submit"
            disabled={widgetBusy}
            className="flex items-center justify-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-semibold text-[var(--fg)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {widgetBusy ? t('Generiere...') : t('KI-Visualisierung erzeugen')}
          </button>
        </form>

        {showManualWidget && (
          <form onSubmit={handlePushManualWidget} className="space-y-2 rounded border border-[var(--accent)] bg-[var(--bg)] p-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder={t('Titel der Visualisierung')}
                className="flex-1 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <select
                value={manualKind}
                onChange={(e) => setManualKind(e.target.value as 'html' | 'svg')}
                className="rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              >
                <option value="svg">SVG</option>
                <option value="html">HTML</option>
              </select>
            </div>
            <textarea
              rows={4}
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder={t('<svg viewBox=\'0 0 600 300\'>...</svg> oder HTML-Dokument')}
              className="w-full rounded border border-[var(--border-strong)] bg-[var(--surface)] p-2.5 font-mono-tabular text-xs text-[var(--fg)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowManualWidget(false)}
                className="rounded border border-[var(--border)] px-3 py-1 text-xs text-[var(--fg-muted)]"
              >
                {t('Abbrechen')}
              </button>
              <button
                type="submit"
                className="rounded bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-[var(--accent-fg)]"
              >
                {t('Auf Bühne schalten')}
              </button>
            </div>
          </form>
        )}

        {widgetNotice && (
          <div className="rounded border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--fg)]">
            {t(widgetNotice)}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {state.widgets.map((w) => {
            const isLive = state.stage.mode === 'widget' && state.stage.activeWidgetId === w.id;
            return (
              <div
                key={w.id}
                className={`flex flex-col justify-between rounded-md border p-3.5 ${
                  isLive
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] bg-[var(--bg)]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--fg-muted)]">
                    <span>
                      {w.source.toUpperCase()} · {w.kind.toUpperCase()}
                    </span>
                    <button
                      type="button"
                      aria-label={t('Widget {title} löschen', { title: w.title })}
                      onClick={() => dispatch({ type: 'widget.delete', widgetId: w.id })}
                      className="text-[var(--fg-subtle)] hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[var(--fg)]">{w.title}</div>
                  <div className="mt-1 text-xs text-[var(--fg-muted)]">{w.tags.join(' · ')}</div>
                </div>
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'stage.showWidget', widgetId: w.id })}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--surface)] py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <MonitorPlay className="h-3.5 w-3.5" />
                  {isLive ? t('Aktiv auf Spielerbühne') : t('Auf Spielerbühne zeigen')}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* MEDIA ALBUM & IMPORT (IMAGES + REAL MP3/WAV AUDIO) */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--fg)]">
              {t('Medien-Album & Datei-Upload (Bilder & Audio)')}
            </h3>
            <p className="text-xs text-[var(--fg-muted)]">
              {t('Lade eigene MP3-, WAV-, OGG- oder WebM-Audiodateien als Ambient-Loop oder SFX hoch und verwalte dein Abend-Mischpult.')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={t('Audio-Typ für Upload')}
              value={audioUploadKind}
              onChange={(e) => setAudioUploadKind(e.target.value as 'ambient' | 'sfx')}
              className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            >
              <option value="ambient">{t('Als Ambient-Loop')}</option>
              <option value="sfx">{t('Als Soundeffekt (SFX)')}</option>
            </select>
            <label className="flex cursor-pointer items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]">
              <Music className="h-3.5 w-3.5" />
              {audioUploadBusy ? t('Lädt hoch...') : t('Audio hochladen (MP3/WAV)')}
              <input
                type="file"
                accept="audio/mpeg,audio/wav,audio/ogg,audio/webm,audio/mp4,.mp3,.wav,.ogg,.webm,.m4a"
                disabled={audioUploadBusy}
                onChange={handleAudioUpload}
                className="hidden"
              />
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]">
              <Upload className="h-3.5 w-3.5" />
              {t('Bild importieren')}
              <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
            </label>
          </div>
        </div>

        {audioUploadNotice && (
          <div className="rounded border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--fg)]">
            {t(audioUploadNotice)}
          </div>
        )}

        <div className="flex flex-wrap gap-1">
          {(
            [
              ['all', msg('Alle')],
              ['image', msg('Bilder')],
              ['ambient', msg('Atmosphären')],
              ['sfx', msg('Soundeffekte')],
              ['light', msg('Lichteffekte')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setAlbumFilter(id)}
              className={`rounded px-2.5 py-1 text-xs font-medium ${
                albumFilter === id
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)]'
              }`}
            >
              {t(label)}
            </button>
          ))}
        </div>

        <div className="divide-y divide-[var(--border)]">
          {filteredAlbum.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-[var(--fg)]">{item.name}</span>
                {(item.kind === 'ambient' || item.kind === 'sfx') && (
                  <span className="ml-2 rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px] text-[var(--fg-muted)]">
                    {item.src ? t('Audiodatei') : 'Synth'}
                  </span>
                )}
                <span className="ml-2 text-[var(--fg-muted)]">{item.tags.join(' · ')}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {(item.kind === 'ambient' || item.kind === 'sfx') && (
                  <button
                    type="button"
                    onClick={() => triggerBoardItem(item)}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[11px] text-[var(--fg-muted)] hover:border-[var(--accent)] hover:text-[var(--fg)]"
                  >
                    {t('Abspielen')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'media.toggleActive', mediaId: item.id })}
                  className={`flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-medium ${
                    item.inActiveBoard
                      ? 'border-[var(--accent)] text-[var(--accent)]'
                      : 'border-[var(--border-strong)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  <Plus className="h-3 w-3" />
                  {item.inActiveBoard ? t('Im Mischpult') : t('Ins Mischpult')}
                </button>
                <button
                  type="button"
                  aria-label={t('{name} dauerhaft aus Album löschen', { name: item.name })}
                  onClick={() => dispatch({ type: 'media.delete', mediaId: item.id })}
                  className="rounded p-1 text-[var(--fg-subtle)] hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
