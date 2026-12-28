import { useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Ear,
  EarOff,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { InterjectionMode, SessionState, StateAction } from '../../shared/types';
import { countUnanalyzedTranscript } from '../../shared/engine';
import { useContinuousListener } from '../../hooks/useContinuousListener';
import { fetchJson } from '../../utils/api';
import { t, msg, locale } from '../../i18n';

interface LiveListeningPanelProps {
  state: SessionState;
  dispatch: (action: StateAction) => Promise<SessionState | null>;
  aiOffline?: boolean;
}

const INTERJECTION_LABELS: Record<InterjectionMode, string> = {
  off: msg('Nur Transkript (Still)'),
  addressed: msg('Nur auf Ansprache'),
  'role-fit': msg('Nur wenn Rolle passt'),
  proactive: msg('Proaktiv mit Impulsen'),
};

const DECISION_BADGE: Record<string, { label: string; cls: string }> = {
  silent: { label: msg('Still zugehört'), cls: 'border-[var(--border)] text-[var(--fg-muted)]' },
  gm: { label: msg('Spielleiter-KI'), cls: 'border-red-400/50 bg-red-500/10 text-red-300' },
  npc: { label: msg('Rollen-NSC'), cls: 'border-amber-400/50 bg-amber-500/10 text-amber-300' },
  world: { label: msg('Weltdesigner'), cls: 'border-emerald-400/50 bg-emerald-500/10 text-emerald-300' },
};

export function LiveListeningPanel({ state, dispatch, aiOffline = false }: LiveListeningPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [manualText, setManualText] = useState('');
  const [chronistBusy, setChronistBusy] = useState(false);
  const [chronistNote, setChronistNote] = useState<string | null>(null);

  const listener = useContinuousListener({ ttsVolume: state.agents.ttsVolume });
  const transcript = state.transcript ?? [];
  const unanalyzedCount = countUnanalyzedTranscript(transcript);

  async function handleToggleListening() {
    if (listener.listening) {
      listener.stopListening();
      await dispatch({ type: 'agents.update', patch: { continuousListeningEnabled: false } });
    } else {
      await listener.startListening();
      await dispatch({ type: 'agents.update', patch: { continuousListeningEnabled: true } });
      setExpanded(true);
    }
  }

  async function handleSubmitManual(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = manualText.trim();
    if (!trimmed) return;
    setManualText('');
    await listener.submitManualUtterance(trimmed);
  }

  async function handleRunChronist() {
    setChronistBusy(true);
    setChronistNote(null);
    try {
      const res = await fetchJson<{ summary?: string; error?: string }>('/api/v1/ai/biograph', {
        method: 'POST',
      });
      if (!res.ok) throw new Error(res.error || t('Chronist-Auswertung fehlgeschlagen'));
      setChronistNote(res.data?.summary || t('Chronist wurde aktualisiert.'));
    } catch (err) {
      setChronistNote(err instanceof Error ? err.message : t('Chronist-Fehler'));
    } finally {
      setChronistBusy(false);
    }
  }

  return (
    <section
      data-testid="live-listening-panel"
      className="rounded-lg border border-[var(--border)] bg-[var(--surface)]"
    >
      {/* Compact Top Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleListening}
            className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              listener.listening
                ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-300'
                : 'border-[var(--border-strong)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--accent)]'
            }`}
          >
            {listener.listening ? <Ear className="h-3.5 w-3.5" /> : <EarOff className="h-3.5 w-3.5" />}
            {listener.listening ? t('Dauerzuhören aktiv') : t('Dauerzuhören')}
          </button>

          {/* Compact live mic meter when listening */}
          {listener.listening && (
            <div className="flex items-center gap-1.5" aria-label={t('Mikrofonpegel')}>
              <div className="h-2 w-16 overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full transition-all duration-75 ${
                    listener.aiSpeaking ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${listener.aiSpeaking ? 100 : Math.max(8, listener.micLevel)}%` }}
                />
              </div>
              <span className="text-[11px] text-[var(--fg-muted)] whitespace-nowrap">
                {listener.aiSpeaking
                  ? t('KI spricht (Mikro pausiert)')
                  : listener.processing
                    ? t('Verarbeite...')
                    : t('Hört mit')}
              </span>
            </div>
          )}

          {/* Continuous Speech (Dauersprech) Toggle */}
          <button
            type="button"
            onClick={() =>
              dispatch({
                type: 'agents.update',
                patch: {
                  continuousSpeechEnabled: !state.agents.continuousSpeechEnabled,
                  ttsEnabled: !state.agents.continuousSpeechEnabled ? true : state.agents.ttsEnabled,
                },
              })
            }
            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              state.agents.continuousSpeechEnabled
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
            }`}
          >
            {state.agents.continuousSpeechEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            {state.agents.continuousSpeechEnabled ? t('Dauersprech an') : t('Dauersprech aus')}
          </button>

          {/* Role-Gating Selector */}
          <label className="flex items-center gap-1.5 text-xs text-[var(--fg-muted)]">
            <span className="hidden sm:inline">{t('Einmischen:')}</span>
            <select
              aria-label={t('KI Einmisch-Modus')}
              value={state.agents.interjectionMode}
              onChange={(e) =>
                dispatch({
                  type: 'agents.update',
                  patch: { interjectionMode: e.target.value as InterjectionMode },
                })
              }
              className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
            >
              {(Object.entries(INTERJECTION_LABELS) as Array<[InterjectionMode, string]>).map(
                ([val, label]) => (
                  <option key={val} value={val}>
                    {t(label)}
                  </option>
                )
              )}
            </select>
          </label>

          {/* Chronist Auto Toggle */}
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--fg-muted)] whitespace-nowrap">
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
            {t('Chronist-Auto')}
          </label>
        </div>

        <div className="flex items-center gap-2">
          {listener.lastStatus && !expanded && (
            <span className="hidden xl:inline max-w-[260px] truncate text-[11px] text-[var(--fg-muted)]">
              {t(listener.lastStatus)}
            </span>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="flex items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--fg)] hover:border-[var(--border-strong)] whitespace-nowrap shrink-0"
          >
            <BookOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>
              {unanalyzedCount > 0
 ? t('Live-Transkript ({n} · {fresh} neu)', { n: transcript.length, fresh: unanalyzedCount })
 : t('Live-Transkript ({n})', { n: transcript.length })}
            </span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Expandable Live Transcript & Chronist Drawer */}
      {expanded && (
        <div className="border-t border-[var(--border)] bg-[var(--bg)]/50 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-[var(--fg-muted)]">
              {aiOffline
                ? t('Offline-Modus aktiv: Manuelle Tisch-Aussagen werden lokal im Transkript protokolliert (für automatische Audio-Transkription & Chronist-Auswertung bitte GEMINI_API_KEY setzen).')
                : t('Die KI liest das Tischgespräch mit, meldet sich aber nur bei passender Rolle ({mode} · {who}).', { mode: t(INTERJECTION_LABELS[state.agents.interjectionMode]), who: state.agents.gmMode === 'human' ? t('Mensch ist SL → nur NSCs') : t('SL-KI & NSCs') })}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={chronistBusy}
                onClick={handleRunChronist}
                className="flex items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="h-3 w-3" />
                {chronistBusy ? t('Chronist wertet aus...') : t('Chronist auswerten ({n})', { n: unanalyzedCount })}
              </button>
              {transcript.length > 0 && (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'transcript.clear' })}
                  aria-label={t('Transkript leeren')}
                  className="rounded border border-[var(--border)] p-1 text-[var(--fg-muted)] hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {(listener.error || chronistNote || listener.lastStatus) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs">
              <span className={listener.error ? 'text-red-300' : 'text-[var(--fg)]'}>
                {t(listener.error || chronistNote || listener.lastStatus || '')}
              </span>
              {listener.error && (
                <button type="button" onClick={listener.clearError} className="text-[var(--fg-muted)] underline">
                  OK
                </button>
              )}
            </div>
          )}

          {/* Transcript Feed */}
          <div
            data-testid="transcript-feed"
            className="max-h-48 space-y-2 overflow-y-auto rounded border border-[var(--border)] bg-[var(--surface)] p-3"
          >
            {transcript.length === 0 ? (
              <p className="text-xs text-[var(--fg-subtle)]">
                {t('Noch kein Tisch-Transkript aufgezeichnet. Starte „Dauerzuhören“ oder tippe unten eine Tisch-Aussage zum Testen der Rollen-KI und des Chronisten ein.')}
              </p>
            ) : (
              [...transcript].reverse().map((item) => {
                const badge = item.aiDecision ? DECISION_BADGE[item.aiDecision] : null;
                const time = new Date(item.timestamp).toLocaleTimeString(locale(), {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                });
                return (
                  <div
                    key={item.id}
                    className="border-b border-[var(--border)] pb-2 last:border-b-0 last:pb-0 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular text-[11px] text-[var(--fg-subtle)]">
                          {time}
                        </span>
                        <span className="text-[11px] text-[var(--fg-subtle)]">
                          {item.source === 'mic' ? t('Mikrofon') : t('Tisch-Eingabe')}
                        </span>
                        {badge && (
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                            {t(badge.label)}
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[11px] ${
                          item.analyzedByChronist ? 'text-emerald-400' : 'text-[var(--fg-subtle)]'
                        }`}
                      >
                        {item.analyzedByChronist ? t('Chronist erfasst') : t('Offen für Chronist')}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-[var(--fg)]">„{item.text}“</p>
                    {item.aiReason && (
                      <div className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                        {t('Entscheidung: {reason}', { reason: item.aiReason ?? '' })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Direct Table Utterance Input (works without mic or for live testing) */}
          <form onSubmit={handleSubmitManual} className="flex items-center gap-2">
            <input
              type="text"
              aria-label={t('Gesprochene Tisch-Aussage ins Live-Transkript einspeisen')}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder={t('Tisch-Aussage simulieren (z.B. „Hauptmann Marek, hast du den Schlüssel?“ oder „Was essen wir heute?“)...')}
              className="min-w-0 flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={listener.processing || !manualText.trim()}
              className="flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              {listener.processing ? t('Prüft Rolle...') : t('Ins Transkript')}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
