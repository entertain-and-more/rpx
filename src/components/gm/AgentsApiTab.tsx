import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Bot,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  FolderOpen,
  KeyRound,
  LogOut,
  Save,
  Send,
  Smartphone,
  Sparkles,
  Terminal,
  WifiOff,
} from 'lucide-react';
import type { AgentConfig, GmStyle, InterjectionMode, SessionState, StateAction } from '../../shared/types';
import { buildDeltaContext } from '../../shared/engine';
import { clearGmToken, deviceBaseUrl, fetchJson, type GmStatusInfo } from '../../utils/api';
import { t, msg, tx } from '../../i18n';

interface AgentsApiTabProps {
  state: SessionState;
  dispatch: (action: StateAction) => Promise<SessionState | null>;
  gmStatus?: GmStatusInfo | null;
  onRefreshStatus?: () => Promise<unknown> | void;
}

export function AgentsApiTab({ state, dispatch, gmStatus, onRefreshStatus }: AgentsApiTabProps) {
  const [llmsTxt, setLlmsTxt] = useState('');
  const [skillMd, setSkillMd] = useState('');
  const [activeDoc, setActiveDoc] = useState<'skill' | 'llms' | 'delta' | 'offlinePrompt'>('skill');
  const [offlineRole, setOfflineRole] = useState<'gm' | 'world' | 'biograph' | 'npc'>('gm');
  const [showRawGmToken, setShowRawGmToken] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Workspace Files
  const [files, setFiles] = useState<Array<{ name: string; size: number; updatedAt: string }>>([]);
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [fileContent, setFileContent] = useState<string>('');
  const [newFileName, setNewFileName] = useState<string>('');
  const [fileNotice, setFileNotice] = useState<string | null>(null);

  // Prompt send feedback
  const [promptFeedback, setPromptFeedback] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const [chosenLanUrl, setChosenLanUrl] = useState('');
  const lanUrls = gmStatus?.lanUrls ?? [];
  const deviceUrl =
    typeof window !== 'undefined' ? deviceBaseUrl(window.location, lanUrls, chosenLanUrl) : origin;
  const deviceUrlIsLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(deviceUrl);
  const playUrl = `${deviceUrl}/play`;
  const stageUrl = `${deviceUrl}/stage`;
  const delta = buildDeltaContext(state);

  function buildCopyPastePrompt(role: 'gm' | 'world' | 'biograph' | 'npc'): string {
    const rolePromptMap = {
      gm: {
        title: 'Spielleiter (GM)',
        sys: state.agents.systemPrompts.gm,
      },
      world: {
        title: 'Weltdesigner (Archivar)',
        sys: state.agents.systemPrompts.worldDesigner,
      },
      biograph: {
        title: 'Biograph / Chronist',
        sys: state.agents.systemPrompts.biograph,
      },
      npc: {
        title: 'Einzelrollen-NSC',
        sys: state.agents.systemPrompts.soloRole1,
      },
    }[role];

    return [
      `# RPX Chronik Studio — Copy-Paste Briefing (${rolePromptMap.title})`,
      '',
      '## Systemrolle',
      rolePromptMap.sys,
      '',
      '## Aktueller Delta-Spielstand',
      delta.briefingText,
      '',
      '## Aufgabe',
      'Formuliere eine knappe, stimmige Antwort auf Deutsch passend zur Rolle. Direkte Rede bitte in "Anführungszeichen". Falls du eine Aktion im Studio auslösen möchtest, liefere optional ein JSON-Objekt für POST /api/v1/actions (z. B. {"type":"chat.post","speaker":"...","role":"gm","text":"..."}).',
    ].join('\n');
  }

  async function handleLanLogout() {
    await fetchJson('/api/v1/gm/logout', { method: 'POST' });
    clearGmToken();
    await onRefreshStatus?.();
  }

  useEffect(() => {
    fetch('/llms.txt')
      .then((r) => r.text())
      .then(setLlmsTxt)
      .catch(() => {});
    fetch('/SKILL.md')
      .then((r) => r.text())
      .then(setSkillMd)
      .catch(() => {});
    fetchJson<{ files?: Array<{ name: string; size: number; updatedAt: string }> }>(
      '/api/v1/workspace/files'
    )
      .then((r) => {
        const list = r.data?.files;
        if (r.ok && Array.isArray(list)) {
          setFiles(list);
          if (list[0]?.name) {
            loadFile(list[0].name);
          }
        }
      })
      .catch(() => {});
    QRCode.toDataURL(playUrl, {
      margin: 1,
      width: 168,
      color: { dark: '#0c0f14', light: '#f3f4f6' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [playUrl, state.version]);

  async function loadFile(name: string) {
    setSelectedFile(name);
    const res = await fetchJson<{ content?: string }>(
      `/api/v1/workspace/files/${encodeURIComponent(name)}`
    );
    if (res.ok && res.data) setFileContent(res.data.content ?? '');
  }

  async function saveCurrentFile() {
    const targetName = selectedFile || newFileName.trim();
    if (!targetName) return;
    const res = await fetchJson(`/api/v1/workspace/files/${encodeURIComponent(targetName)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: fileContent }),
    });
    if (res.ok) {
      setFileNotice(t('Datei „{name}“ gespeichert.', { name: targetName }));
      const listRes = await fetchJson<{ files?: Array<{ name: string; size: number; updatedAt: string }> }>(
        '/api/v1/workspace/files'
      );
      if (listRes.ok && Array.isArray(listRes.data?.files)) setFiles(listRes.data.files);
      setSelectedFile(targetName);
      setNewFileName('');
    } else {
      setFileNotice(res.error || t('Speichern fehlgeschlagen.'));
    }
  }

  function copyText(key: string, value: string) {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  }

  async function sendManualPrompt(agent: 'gm' | 'world' | 'npc', label: string, promptText: string) {
    setPromptFeedback(t('Sende System-Impuls an {label}...', { label: t(label) }));
    try {
      const res = await fetchJson('/api/v1/ai/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agent,
          instruction: `Bestätige kurz deine aktive Rolle gemäß deiner Systemanweisung: ${promptText.slice(0, 240)}`,
        }),
      });
      if (!res.ok) throw new Error(res.error || t('Senden fehlgeschlagen'));
      setPromptFeedback(t('{label} antwortete im Hauptchat.', { label: t(label) }));
    } catch (err) {
      setPromptFeedback(err instanceof Error ? err.message : t('Fehler beim Senden'));
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Row: Hybrid Agent Roles & Tabletop QR Devices */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-7 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-[var(--accent)]" />
              <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('Hybrid-Spielleiter & Agenten-Steuerung')}
              </h2>
            </div>
            <span className="font-mono-tabular text-xs text-emerald-400">
              {t('Token-Ersparnis ~{percent}% ({used} statt {full} Tokens)', { percent: delta.savedPercent, used: delta.estimatedTokens, full: delta.fullHistoryTokens })}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
            <div>
              <div className="mb-1.5 font-medium text-[var(--fg-muted)]">{t('Spielleiter-Modus')}</div>
              <div className="grid grid-cols-3 gap-1 rounded border border-[var(--border)] bg-[var(--bg)] p-0.5">
                {(
                  [
                    ['human', msg('Mensch')],
                    ['ai', msg('Gemini-KI')],
                    ['external', msg('Extern')],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => dispatch({ type: 'agents.update', patch: { gmMode: id } })}
                    className={`rounded py-1.5 font-medium ${
                      state.agents.gmMode === id
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                    }`}
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--fg-muted)]">
                {tx('Im Mensch-Modus schaltet die KI automatisch auf das {module} um und spielt nur noch Nebenrollen.', {
                  module: <strong>{t('Interaktions-Modul')}</strong>,
                })}
              </p>
            </div>

            <div>
              <div className="mb-1.5 font-medium text-[var(--fg-muted)]">{t('Spielleiter-KI Verhalten')}</div>
              <div className="grid grid-cols-3 gap-1 rounded border border-[var(--border)] bg-[var(--bg)] p-0.5">
                {(
                  [
                    ['narrator', msg('Erzähler')],
                    ['mixed', msg('Gemischt')],
                    ['passive', msg('Passiv')],
                  ] as Array<[GmStyle, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => dispatch({ type: 'agents.update', patch: { gmStyle: id } })}
                    className={`rounded py-1.5 font-medium ${
                      state.agents.gmStyle === id
                        ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                    }`}
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-3 text-[var(--fg)]">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={state.agents.continuousSpeechEnabled}
                    onChange={(e) =>
                      dispatch({
                        type: 'agents.update',
                        patch: {
                          continuousSpeechEnabled: e.target.checked,
                          ttsEnabled: e.target.checked ? true : state.agents.ttsEnabled,
                        },
                      })
                    }
                    className="accent-[var(--accent)]"
                  />
                  {t('Dauersprech (SL-KI & Rollen sprechen laut)')}
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={state.agents.chronistAutoAnalyze}
                    onChange={(e) =>
                      dispatch({
                        type: 'agents.update',
                        patch: { chronistAutoAnalyze: e.target.checked },
                      })
                    }
                    className="accent-[var(--accent)]"
                  />
                  {t('Chronist wertet Live-Transkript automatisch aus')}
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={state.agents.autoStageWidgets}
                    onChange={(e) =>
                      dispatch({ type: 'agents.update', patch: { autoStageWidgets: e.target.checked } })
                    }
                    className="accent-[var(--accent)]"
                  />
                  {t('Neue Widgets direkt auf Bühne')}
                </label>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-[var(--border)] pt-3 sm:grid-cols-3 text-xs">
            <div>
              <label className="mb-1 block text-[var(--fg-muted)]">{t('Spielleiter-Stimme (Dauersprech)')}</label>
              <select
                value={state.agents.gmVoiceName ?? 'Kore'}
                onChange={(e) =>
                  dispatch({
                    type: 'agents.update',
                    patch: { gmVoiceName: e.target.value as AgentConfig['gmVoiceName'] },
                  })
                }
                className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              >
                <option value="Kore">{t('Kore (Klar, Erzähler)')}</option>
                <option value="Charon">{t('Charon (Tief, Düster)')}</option>
                <option value="Puck">{t('Puck (Lebhaft)')}</option>
                <option value="Fenrir">{t('Fenrir (Rau)')}</option>
                <option value="Zephyr">{t('Zephyr (Sanft)')}</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[var(--fg-muted)]">{t('Einmisch-Filter (Dauerzuhören)')}</label>
              <select
                value={state.agents.interjectionMode}
                onChange={(e) =>
                  dispatch({
                    type: 'agents.update',
                    patch: { interjectionMode: e.target.value as InterjectionMode },
                  })
                }
                className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              >
                <option value="role-fit">{t('Nur wenn es zur Rolle passt')}</option>
                <option value="addressed">{t('Nur bei direkter Ansprache')}</option>
                <option value="proactive">{t('Proaktiv mit Impulsen')}</option>
                <option value="off">{t('Aus (nur Transkript & Chronist)')}</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[var(--fg-muted)]">
                {t('Mindestpause zwischen Wortmeldungen ({seconds}s)', { seconds: state.agents.interjectionCooldownSec })}
              </label>
              <input
                type="range"
                min={0}
                max={45}
                step={3}
                value={state.agents.interjectionCooldownSec}
                onChange={(e) =>
                  dispatch({
                    type: 'agents.update',
                    patch: { interjectionCooldownSec: Number(e.target.value) },
                  })
                }
                className="mt-2 w-full accent-[var(--accent)]"
              />
            </div>
          </div>
        </section>

        {/* Dual-View & Smartphone Companion QR Connect */}
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-5">
          <div className="flex items-center gap-2 border-b border-[var(--border)] pb-3">
            <Smartphone className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-display text-base font-semibold text-[var(--fg)]">
              {t('Spieler-Bühne & Smartphone-Companion')}
            </h2>
          </div>

          <div className="mt-3.5 flex items-center gap-4">
            {qrDataUrl && (
              <div className="shrink-0 rounded-md bg-white p-1.5">
                <img src={qrDataUrl} alt={t('QR-Code für Spieler-Smartphones')} className="h-28 w-28" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-2.5 text-xs">
              <div>
                <div className="font-semibold text-[var(--fg)]">{t('Smartphone-Ansicht (Spieler)')}</div>
                <p className="text-[var(--fg-muted)]">
                  {t('Für eigenes Inventar, Live-Lebenskraft, geheimes Flüstern und Tisch-Abstimmungen.')}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <a
                    href="/play"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono-tabular text-[var(--accent)] hover:underline truncate"
                  >
                    /play
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => copyText('playUrl', playUrl)}
                    className="text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  >
                    {copiedKey === 'playUrl' ? t('Kopiert') : t('Link kopieren')}
                  </button>
                </div>
                {deviceUrlIsLocal ? (
                  <p className="mt-1 text-amber-300">
                    {t('Keine Netzwerkadresse gefunden. Verbinde diesen Rechner mit demselben WLAN wie die Smartphones.')}
                  </p>
                ) : lanUrls.length > 1 && deviceUrl !== origin ? (
                  <select
                    aria-label={t('Netzwerkadresse für andere Geräte')}
                    value={deviceUrl}
                    onChange={(e) => setChosenLanUrl(e.target.value)}
                    className="mt-1 max-w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-[var(--fg)]"
                  >
                    {lanUrls.map((url) => (
                      <option key={url} value={url}>
                        {url}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="mt-1 truncate font-mono-tabular text-[var(--fg-muted)]">{deviceUrl}</div>
                )}
              </div>

              <div className="border-t border-[var(--border)] pt-2">
                <div className="font-semibold text-[var(--fg)]">{t('Beamer / Zweitmonitor-Bühne')}</div>
                <div className="mt-1 flex items-center gap-2">
                  <a
                    href="/stage"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono-tabular text-[var(--accent)] hover:underline"
                  >
                    /stage
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => copyText('stageUrl', stageUrl)}
                    className="text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  >
                    {copiedKey === 'stageUrl' ? t('Kopiert') : t('Link kopieren')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* LAN GM Auth & Built-in KI / Offline Mode Card (A2 + A4 + A5) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              {gmStatus?.offlineMode ? (
                <WifiOff className="h-4 w-4 text-amber-300" />
              ) : (
                <Sparkles className="h-4 w-4 text-emerald-400" />
              )}
              <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('KI-Status & Modell-Konfiguration')}
              </h2>
            </div>
            <span
              className={`rounded border px-2 py-0.5 text-xs font-medium ${
                gmStatus?.offlineMode
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              {gmStatus?.offlineMode ? t('Offline-Modus · Ohne API-Key') : t('Gemini-KI aktiv')}
            </span>
          </div>

          <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
            {gmStatus?.offlineMode
              ? t(gmStatus.hint ?? '') ||
                t('Kein GEMINI_API_KEY konfiguriert. Alle lokalen Funktionen (Weltkarte, Würfel, Python-Sandbox, Audio-Mischpult, Multi-Kampagnen, ZIP-Export und Copy-Paste-Prompt) funktionieren voll offline.')
              : t('Eingebaute Gemini-KI für Spielleiter, Weltdesigner, Biograph, Sprachausgabe und Transkription ist bereit.')}
          </p>

          {gmStatus?.models && (
            <div className="grid grid-cols-2 gap-2 rounded border border-[var(--border)] bg-[var(--bg)] p-2.5 text-[11px] font-mono-tabular">
              <div>
                <span className="text-[var(--fg-subtle)]">Text (RPX_GEMINI_MODEL): </span>
                <span className="text-[var(--fg)]">{gmStatus.models.text}</span>
              </div>
              <div>
                <span className="text-[var(--fg-subtle)]">{t('Bild (RPX_GEMINI_IMAGE_MODEL):')} </span>
                <span className="text-[var(--fg)]">{gmStatus.models.image}</span>
              </div>
              <div>
                <span className="text-[var(--fg-subtle)]">TTS (RPX_GEMINI_TTS_MODEL): </span>
                <span className="text-[var(--fg)]">{gmStatus.models.tts}</span>
              </div>
              <div>
                <span className="text-[var(--fg-subtle)]">STT (RPX_GEMINI_TRANSCRIBE_MODEL): </span>
                <span className="text-[var(--fg)]">{gmStatus.models.transcribe}</span>
              </div>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[var(--accent)]" />
              <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('LAN Spielleiter-Schutz & API-Token')}
              </h2>
            </div>
            {!gmStatus?.isLoopback && gmStatus?.authorized && (
              <button
                type="button"
                onClick={handleLanLogout}
                className="flex items-center gap-1 rounded border border-[var(--border-strong)] px-2.5 py-1 text-xs text-[var(--fg-muted)] hover:border-red-400 hover:text-red-300"
              >
                <LogOut className="h-3 w-3" />
                {t('LAN-Sitzung abmelden')}
              </button>
            )}
          </div>

          <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
            {tx('Auf {host} arbeitet das Regiepult direkt. Geräte oder externe LLM-Agenten im LAN authentifizieren sich per {header} oder im LAN-Login-Dialog.', {
              host: <code className="font-mono-tabular text-[var(--fg)]">127.0.0.1</code>,
              header: <code className="font-mono-tabular text-[var(--fg)]">Authorization: Bearer &lt;GM_TOKEN&gt;</code>,
            })}
          </p>

          {gmStatus?.gmToken ? (
            <div className="space-y-2 rounded border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code className="font-mono-tabular text-[var(--fg)] break-all">
                  {showRawGmToken ? gmStatus.gmToken : '••••••••••••••••••••••••••••••••'}
                </code>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={showRawGmToken ? t('Token verbergen') : t('Token anzeigen')}
                    onClick={() => setShowRawGmToken((v) => !v)}
                    className="rounded border border-[var(--border)] p-1 text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  >
                    {showRawGmToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText('gmToken', gmStatus.gmToken!)}
                    className="flex items-center gap-1 rounded border border-[var(--border-strong)] px-2.5 py-1 text-xs text-[var(--fg)] hover:border-[var(--accent)]"
                  >
                    {copiedKey === 'gmToken' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === 'gmToken' ? t('Kopiert') : t('Token kopieren')}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--fg-muted)]">
              {tx('Aus Sicherheitsgründen wird das GM-Token im Klartext nur auf dem lokalen Host ({host}) und im Server-Startlog angezeigt.', {
                host: <code className="font-mono-tabular">localhost</code>,
              })}
            </div>
          )}
        </section>
      </div>

      {/* Native External LLM Interface: /SKILL.md, /llms.txt & Delta Context */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('Native LLM-Schnittstelle: SKILL.md · llms.txt · Delta-Kontext')}
              </h2>
              <p className="text-xs text-[var(--fg-muted)]">
                {t('Verbinde externe KI-Agenten (CLI, IDE, lokale LLMs oder Python-Skripte) direkt mit deinem Spieltisch.')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['skill', '/SKILL.md'],
                ['llms', '/llms.txt'],
                ['delta', msg('Delta-Kontext (Token-Sparer)')],
                ['offlinePrompt', msg('Copy-Paste-Prompt (Offline / Web-KI)')],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveDoc(id)}
                className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  activeDoc === id
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                }`}
              >
                {t(label)}
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                copyText(
                  'activeDoc',
                  activeDoc === 'skill'
                    ? skillMd
                    : activeDoc === 'llms'
                      ? llmsTxt
                      : activeDoc === 'offlinePrompt'
                        ? buildCopyPastePrompt(offlineRole)
                        : delta.briefingText
                )
              }
              className="flex items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]"
            >
              {copiedKey === 'activeDoc' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey === 'activeDoc' ? t('Kopiert') : t('Kopieren')}
            </button>
          </div>
        </div>

        {activeDoc === 'offlinePrompt' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs">
            <span className="text-[var(--fg-muted)]">
              {t('Komplettpaket für beliebige Web-KI / lokale LLMs (auch ohne API-Key):')}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['gm', msg('Spielleiter')],
                  ['world', msg('Weltdesigner')],
                  ['biograph', msg('Chronist / Biograph')],
                  ['npc', msg('Einzelrolle')],
                ] as const
              ).map(([rId, rLabel]) => (
                <button
                  key={rId}
                  type="button"
                  onClick={() => setOfflineRole(rId)}
                  className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                    offlineRole === rId
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  {t(rLabel)}
                </button>
              ))}
            </div>
          </div>
        )}

        <pre
          data-testid="agent-doc-preview"
          className="max-h-72 overflow-auto rounded-md border border-[var(--border)] bg-[var(--bg)] p-3.5 font-mono-tabular text-xs leading-relaxed text-[var(--fg-muted)]"
        >
          {activeDoc === 'skill'
            ? skillMd || t('Lade /SKILL.md...')
            : activeDoc === 'llms'
              ? llmsTxt || t('Lade /llms.txt...')
              : activeDoc === 'offlinePrompt'
                ? buildCopyPastePrompt(offlineRole)
                : delta.briefingText}
        </pre>
      </section>

      {/* Shared Workspace Files (File-Access Collaboration) + Editable System Prompts */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-[var(--accent)]" />
              <h3 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('Workspace-Dateien (Dateizugriff)')}
              </h3>
            </div>
            <button
              type="button"
              onClick={saveCurrentFile}
              className="flex items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-fg)]"
            >
              <Save className="h-3.5 w-3.5" />
              {t('Speichern')}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {files.map((f) => (
              <button
                key={f.name}
                type="button"
                onClick={() => loadFile(f.name)}
                className={`rounded border px-2.5 py-1 font-mono-tabular text-xs ${
                  selectedFile === f.name
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)]'
                }`}
              >
                {f.name}
              </button>
            ))}
          </div>

          <div className="flex gap-1.5">
            <input
              type="text"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              placeholder={t('Neue Datei (z.B. raetsel.md)')}
              className="flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 font-mono-tabular text-xs text-[var(--fg)]"
            />
            <button
              type="button"
              onClick={() => {
                if (!newFileName.trim()) return;
                setSelectedFile(newFileName.trim());
                setFileContent(`# ${newFileName.trim()}\n\n`);
              }}
              className="rounded border border-[var(--border-strong)] px-2.5 py-1 text-xs text-[var(--fg)]"
            >
              {t('Neu')}
            </button>
          </div>

          <textarea
            rows={9}
            aria-label={t('Inhalt der Workspace-Datei')}
            value={fileContent}
            onChange={(e) => setFileContent(e.target.value)}
            className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] p-2.5 font-mono-tabular text-xs leading-relaxed text-[var(--fg)]"
          />
          {fileNotice && <div className="text-xs text-emerald-400">{t(fileNotice)}</div>}
        </section>

        {/* Editable System Prompts */}
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-7 space-y-3">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              <FileCode2 className="h-4 w-4 text-[var(--accent)]" />
              <h3 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('Systemprompts der Agenten (gespeichert & manuell sendbar)')}
              </h3>
            </div>
            {promptFeedback && <span className="text-xs text-[var(--accent)]">{t(promptFeedback)}</span>}
          </div>

          <div className="space-y-3">
            {(
              [
                ['gm', msg('Spielleiter-KI'), 'gm'],
                ['worldDesigner', msg('Weltdesigner (Archivar)'), 'world'],
                ['biograph', msg('Biograph (Dossier & Handlung)'), 'gm'],
                ['soloRole1', msg('Einzelrollen-KI 1'), 'npc'],
              ] as const
            ).map(([key, label, targetAgent]) => (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--fg)]">{t(label)}</span>
                  <button
                    type="button"
                    onClick={() => sendManualPrompt(targetAgent, label, state.agents.systemPrompts[key])}
                    className="flex items-center gap-1 text-[var(--accent)] hover:underline"
                  >
                    <Send className="h-3 w-3" />
                    {t('Manuell senden')}
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={state.agents.systemPrompts[key]}
                  onChange={(e) =>
                    dispatch({
                      type: 'agents.update',
                      patch: {
                        systemPrompts: {
                          ...state.agents.systemPrompts,
                          [key]: e.target.value,
                        },
                      },
                    })
                  }
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg)] p-2 text-xs leading-relaxed text-[var(--fg)]"
                />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
