import { useRef, useState } from 'react';
import {
  Dices,
  Flame,
  Layers,
  Mic,
  MicOff,
  Moon,
  Play,
  Plus,
  Send,
  SkipForward,
  Sparkles,
  Sun,
  Sunset,
  Volume2,
  Vote,
  Zap,
  X,
} from 'lucide-react';
import type { ChatRole, DayPhase, LightEffectType, SessionState, StateAction } from '../../shared/types';
import { StageRenderer } from '../StageRenderer';
import { audioEngine } from '../../utils/audioEngine';
import { fetchJson } from '../../utils/api';
import { LiveListeningPanel } from './LiveListeningPanel';
import { t, msg, locale } from '../../i18n';

interface DirectorTabProps {
  state: SessionState;
  dispatch: (action: StateAction) => Promise<SessionState | null>;
  triggerSfx: (soundId: string, preset?: string, src?: string) => Promise<void>;
  aiOffline?: boolean;
  onOpenAgents?: () => void;
}

const ROLE_STYLES: Record<ChatRole, { label: string; nameClass: string; bodyClass: string }> = {
  gm: { label: msg('Spielleiter'), nameClass: 'text-red-400', bodyClass: 'text-[var(--fg)]' },
  world: { label: msg('Weltdesigner'), nameClass: 'text-emerald-400', bodyClass: 'text-sky-200' },
  npc: { label: msg('Rolle'), nameClass: 'text-amber-300', bodyClass: 'text-[var(--fg)]' },
  player: { label: msg('Spieler'), nameClass: 'text-[var(--fg)]', bodyClass: 'text-[var(--fg)]' },
  system: { label: msg('System'), nameClass: 'text-sky-400', bodyClass: 'text-sky-300/90' },
  whisper: { label: msg('Flüstern'), nameClass: 'text-violet-300', bodyClass: 'text-violet-200/90' },
};

export function DirectorTab({
  state,
  dispatch,
  triggerSfx,
  aiOffline = false,
  onOpenAgents,
}: DirectorTabProps) {
  const [speaker, setSpeaker] = useState<string>('Spielleiter');
  const [speakerRole, setSpeakerRole] = useState<ChatRole>('gm');
  const [chatText, setChatText] = useState('');
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  // Dice state
  const [diceExpr, setDiceExpr] = useState('1W20');
  const [diceThreshold, setDiceThreshold] = useState('');
  const [diceLabel, setDiceLabel] = useState('');

  // Quick Poll creation
  const [showPollForm, setShowPollForm] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionsText, setPollOptionsText] = useState('Option A\nOption B');

  // Double-click character inventory modal
  const [inventoryCharId, setInventoryCharId] = useState<string | null>(null);

  // Push-to-talk recording
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const activeChars = state.characters.filter((c) => c.active);
  const activePoll = state.polls.find((p) => p.active);
  const activeAmbientItems = state.mediaAlbum.filter((m) => m.kind === 'ambient' && m.inActiveBoard);
  const activeSfxItems = state.mediaAlbum.filter((m) => m.kind === 'sfx' && m.inActiveBoard);
  const inventoryChar = state.characters.find((c) => c.id === inventoryCharId);

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed) return;
    setChatText('');
    await dispatch({
      type: 'chat.post',
      speaker,
      role: speakerRole,
      text: trimmed,
    });
  }

  async function triggerAiAgent(agent: 'gm' | 'world' | 'npc', instruction: string, charId?: string) {
    setAiBusy(agent);
    setAiNotice(null);
    try {
      const res = await fetchJson<{
        ok?: boolean;
        replyText?: string;
        appliedTools?: string[];
        ttsAudioBase64?: string;
        error?: string;
      }>('/api/v1/ai/turn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent, instruction, characterId: charId }),
      });
      if (!res.ok || !res.data) {
        throw new Error(res.error || t('KI-Agent nicht erreichbar'));
      }
      if (res.data.appliedTools?.length) {
        setAiNotice(`Werkzeuge ausgeführt: ${res.data.appliedTools.join(', ')}`);
      }
      // Play TTS automatically if server synthesized it (Dauersprech or NPC TTS)
      if (res.data.ttsAudioBase64) {
        audioEngine.playBase64Wav(res.data.ttsAudioBase64, state.agents.ttsVolume);
      } else if (agent === 'npc' && state.agents.ttsEnabled && res.data.replyText) {
        const npc =
          state.characters.find((c) => c.id === charId) ??
          state.characters.find((c) => c.controller === 'solo-ai-1');
        if (npc?.voiceEnabled) {
          const ttsRes = await fetchJson<{ audioBase64?: string }>('/api/v1/ai/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: res.data.replyText, voiceName: npc.voiceName ?? 'Charon' }),
          });
          if (ttsRes.ok && ttsRes.data?.audioBase64) {
            audioEngine.playBase64Wav(ttsRes.data.audioBase64, state.agents.ttsVolume);
          }
        }
      }
    } catch (err) {
      setAiNotice(err instanceof Error ? err.message : t('Fehler bei KI-Aufruf'));
    } finally {
      setAiBusy(null);
    }
  }

  async function handleToggleRecording() {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64 = String(reader.result || '').split(',')[1];
          if (!base64) return;
          setAiBusy('stt');
          try {
            const res = await fetchJson<{ text?: string; error?: string }>('/api/v1/ai/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ audioBase64: base64, mimeType: blob.type || 'audio/webm' }),
            });
            if (res.ok && res.data?.text) {
              await dispatch({
                type: 'chat.post',
                speaker,
                role: speakerRole,
                text: res.data.text,
              });
            } else {
              setAiNotice(res.error || t('Keine Sprache erkannt.'));
            }
          } finally {
            setAiBusy(null);
          }
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setAiNotice(t('Mikrofonzugriff im Browser nicht verfügbar oder blockiert.'));
    }
  }

  async function handleDiceRoll(e: React.FormEvent) {
    e.preventDefault();
    const thresholdNum = diceThreshold.trim() ? Number(diceThreshold) : undefined;
    await triggerSfx('sfx_dice', 'gust');
    await dispatch({
      type: 'dice.roll',
      actor: speaker,
      expression: diceExpr || '1W20',
      threshold: Number.isFinite(thresholdNum) ? thresholdNum : undefined,
      label: diceLabel.trim() || undefined,
    });
    setDiceLabel('');
  }

  async function handleCreatePoll(e: React.FormEvent) {
    e.preventDefault();
    const opts = pollOptionsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!pollQuestion.trim() || opts.length < 2) return;
    await dispatch({
      type: 'poll.create',
      question: pollQuestion.trim(),
      options: opts,
    });
    setPollQuestion('');
    setShowPollForm(false);
  }

  function applyLayoutPreset(preset: 'story' | 'combat' | 'worldbuild') {
    if (preset === 'story') {
      dispatch({
        type: 'layout.update',
        patch: { preset, showStagePreview: true, showQuickMixer: true, showTurnBar: true, showPollBar: true },
      });
    } else if (preset === 'combat') {
      dispatch({
        type: 'layout.update',
        patch: { preset, showStagePreview: true, showQuickMixer: false, showTurnBar: true, showPollBar: false },
      });
    } else {
      dispatch({
        type: 'layout.update',
        patch: { preset, showStagePreview: true, showQuickMixer: true, showTurnBar: false, showPollBar: false },
      });
    }
  }

  return (
    <div className="space-y-5">
      {/* Workspace Customization Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[var(--fg-muted)]">{t('Arbeitsfläche:')}</span>
          <div className="flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5">
            {(['story', 'combat', 'worldbuild'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyLayoutPreset(preset)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  state.layout.preset === preset
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                }`}
              >
                {preset === 'story' ? t('Story-Regie') : preset === 'combat' ? t('Kampf & Runden') : t('Weltenbau')}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 pl-2 text-xs text-[var(--fg-muted)]">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={state.layout.showStagePreview}
                onChange={(e) => dispatch({ type: 'layout.update', patch: { showStagePreview: e.target.checked } })}
                className="accent-[var(--accent)]"
              />
              {t('Bühne')}
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={state.layout.showTurnBar}
                onChange={(e) => dispatch({ type: 'layout.update', patch: { showTurnBar: e.target.checked } })}
                className="accent-[var(--accent)]"
              />
              {t('Runden')}
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={state.layout.showQuickMixer}
                onChange={(e) => dispatch({ type: 'layout.update', patch: { showQuickMixer: e.target.checked } })}
                className="accent-[var(--accent)]"
              />
              {t('Schnell-Pult')}
            </label>
          </div>
        </div>

        {!state.started && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => dispatch({ type: 'session.start' })}
              className="flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5" />
              {t('Spiel starten')}
            </button>
          </div>
        )}
      </div>

      {/* Continuous Tabletop Listening (Transcript -> Chronist & Role-Gated Dauersprech) */}
      <LiveListeningPanel state={state} dispatch={dispatch} aiOffline={aiOffline} />

      {/* Turn & Active Characters Strip */}
      {state.layout.showTurnBar && (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-display text-sm font-semibold text-[var(--fg)]">
                {t('Aktive Runde & Figuren')}
              </span>
              <span className="text-[var(--fg-muted)]">·</span>
              <button
                type="button"
                onClick={() => dispatch({ type: 'turn.toggle', enabled: !state.turns.enabled })}
                className={`rounded border px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                  state.turns.enabled
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-strong)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                }`}
              >
                {state.turns.enabled ? t('Rundenmodus (Runde {n})', { n: state.turns.round }) : t('Freier Modus')}
              </button>
              {state.turns.enabled && (
                <>
                  <button
                    type="button"
                    onClick={() => dispatch({ type: 'turn.next' })}
                    className="flex items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1 font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    {t('Zug beenden')}
                  </button>
                  <label className="flex items-center gap-1.5 text-[var(--fg-muted)]">
                    <input
                      type="checkbox"
                      checked={state.turns.actionLimitEnabled}
                      onChange={(e) =>
                        dispatch({
                          type: 'turn.config',
                          actionLimitEnabled: e.target.checked,
                          actionLimit: state.turns.actionLimit,
                        })
                      }
                      className="accent-[var(--accent)]"
                    />
                    {t('Aktionslimit ({used}/{limit})', { used: state.turns.actionsUsed, limit: state.turns.actionLimit })}
                  </label>
                </>
              )}
            </div>
            <span className="text-xs text-[var(--fg-subtle)]">
              {t('Doppelklick auf Figur öffnet Inventar')}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {activeChars.map((char) => {
              const isTurn =
                state.turns.enabled && state.turns.order[state.turns.currentIndex] === char.id;
              const hpPct = Math.round((char.needs.hp / Math.max(1, char.needs.maxHp)) * 100);
              return (
                <div
                  key={char.id}
                  onDoubleClick={() => setInventoryCharId(char.id)}
                  className={`flex items-center gap-3 rounded-md border p-2.5 transition-colors ${
                    isTurn
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border)] bg-[var(--bg)]'
                  }`}
                >
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface-elevated)]">
                    {char.portrait ? (
                      <img
                        src={char.portrait}
                        alt={char.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-display text-sm font-semibold text-[var(--fg-muted)]">
                        {char.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-[var(--fg)]">
                        {char.name}
                      </span>
                      <span className="font-mono-tabular text-xs text-[var(--fg-muted)] shrink-0">
                        {char.needs.hp}/{char.needs.maxHp}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--fg-muted)] truncate">
                      {char.playerName ? `${char.playerName} · ` : ''}
                      {char.needs.mood}
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full transition-all ${
                          hpPct > 50 ? 'bg-emerald-500' : hpPct > 25 ? 'bg-amber-400' : 'bg-red-500'
                        }`}
                        style={{ width: `${hpPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Split Grid: Left Chat & AI Agents | Right Live Stage + Dice + Mixer + Poll */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* LEFT COLUMN: Narrative Chat & Multi-Agent Console */}
        <div className="flex flex-col rounded-lg border border-[var(--border)] bg-[var(--surface)] xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('Hauptverlauf & Multi-Agenten-Regie')}
              </h2>
              <div className="text-xs text-[var(--fg-muted)]">
                {t('Spielleiter: {name}', { name: state.agents.gmMode === 'ai' ? t('Eingebaute KI') : state.agents.gmMode === 'human' ? t('{name} (+ Interaktions-Modul)', { name: state.agents.humanGmName }) : t('Externer Agent') })}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={() =>
                  triggerAiAgent('gm', 'Reagiere auf die aktuelle Spielsituation und führe die Szene fort.')
                }
                className="flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {aiBusy === 'gm'
                  ? t('Denkt...')
                  : state.agents.gmMode === 'human'
                    ? t('Interaktions-Modul')
                    : t('Spielleiter-KI')}
              </button>
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={() =>
                  triggerAiAgent('world', 'Beschreibe ein greifbares Umgebungsdetail oder eine neue Interaktionsmöglichkeit am aktuellen Ort.')
                }
                className="rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {aiBusy === 'world' ? t('Lädt...') : t('Weltdesigner')}
              </button>
              <button
                type="button"
                disabled={aiBusy !== null}
                onClick={() =>
                  triggerAiAgent('npc', 'Gib eine knappe Reaktion in direkter Rede auf die aktuelle Situation ab.')
                }
                className="rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--fg)] hover:bg-[var(--surface-elevated)] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {aiBusy === 'npc' ? t('Spricht...') : t('Einzelrollen-KI')}
              </button>
            </div>
          </div>

          {/* Impulse Prompt Buttons */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border)] bg-[var(--bg)]/50 px-4 py-2">
            <span className="mr-1 text-xs text-[var(--fg-subtle)]">{t('KI-Impulse:')}</span>
            {state.agents.impulses.map((imp) => (
              <button
                key={imp.id}
                type="button"
                disabled={aiBusy !== null}
                onClick={() =>
                  triggerAiAgent(
                    imp.agent === 'biograph' ? 'gm' : imp.agent,
                    imp.prompt
                  )
                }
                className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--fg-muted)] hover:border-[var(--border-strong)] hover:text-[var(--fg)] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {imp.label}
              </button>
            ))}
          </div>

          {aiNotice && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--accent-soft)] px-4 py-2 text-xs text-[var(--fg)]">
              <span>{t(aiNotice)}</span>
              <div className="flex items-center gap-2">
                {aiOffline && onOpenAgents && (
                  <button
                    type="button"
                    onClick={onOpenAgents}
                    className="font-medium text-[var(--accent)] underline"
                  >
                    {t('Copy-Paste-Prompt öffnen')}
                  </button>
                )}
                <button
                  type="button"
                  aria-label={t('Hinweis schließen')}
                  onClick={() => setAiNotice(null)}
                  className="text-[var(--fg-muted)] hover:text-[var(--fg)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {!aiNotice && aiOffline && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-amber-500/10 px-4 py-1.5 text-[11px] text-amber-200">
              <span>
                {t('Offline-Modus aktiv (ohne GEMINI_API_KEY): Tisch-Chat, Würfel, Bühne, HTML/SVG-Widgets & Audio laufen lokal.')}
              </span>
              {onOpenAgents && (
                <button
                  type="button"
                  onClick={onOpenAgents}
                  className="font-medium text-amber-100 underline whitespace-nowrap"
                >
                  {t('Copy-Paste-Prompt')}
                </button>
              )}
            </div>
          )}

          {/* Chat Feed */}
          <div
            data-testid="chat-feed"
            className="h-[235px] space-y-3 overflow-y-auto px-4 py-4"
          >
            {state.chat.map((msg) => {
              const style = ROLE_STYLES[msg.role] ?? ROLE_STYLES.system;
              const time = new Date(msg.timestamp).toLocaleTimeString(locale(), {
                hour: '2-digit',
                minute: '2-digit',
              });
              return (
                <div
                  key={msg.id}
                  className="border-b border-[var(--border)] pb-3 last:border-b-0 last:pb-0"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className={`font-semibold ${style.nameClass}`}>
                        {msg.speaker}
                      </span>
                      <span className="text-[var(--fg-subtle)]">·</span>
                      <span className="text-[var(--fg-subtle)]">{t(style.label)}</span>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-[var(--fg-subtle)]">
                      {time}
                    </span>
                  </div>
                  <p className={`mt-1 text-sm leading-relaxed ${style.bodyClass}`}>
                    {msg.directSpeechVerb && msg.directSpeechQuote ? (
                      <>
                        <strong className="font-semibold">{msg.directSpeechVerb}</strong>:{' '}
                        „{msg.directSpeechQuote}“
                      </>
                    ) : (
                      msg.text
                    )}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Speaker Pin Buttons + Chat Composer */}
          <div className="border-t border-[var(--border)] bg-[var(--bg)]/60 p-3.5">
            <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setSpeaker(state.agents.humanGmName || 'Spielleiter');
                  setSpeakerRole('gm');
                }}
                className={`rounded border px-2 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                  speakerRole === 'gm'
                    ? 'border-red-400/60 bg-red-500/15 text-red-300'
                    : 'border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                }`}
              >
                {t('Spielleiter')}
              </button>
              {activeChars.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSpeaker(c.name);
                    setSpeakerRole(c.category === 'pc' ? 'player' : 'npc');
                  }}
                  className={`rounded border px-2 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                    speaker === c.name
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>

            <form onSubmit={handleSendChat} className="flex items-center gap-2">
              <input
                type="text"
                aria-label={t('Nachricht im Hauptchat')}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder={t('Als {speaker} schreiben — direkte Rede in "Anführungszeichen"...', {
                  // Display only: the stored default speaker stays German.
                  speaker: speakerRole === 'gm' && speaker === 'Spielleiter' ? t('Spielleiter') : speaker,
                })}
                className="min-w-0 flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="button"
                aria-label={recording ? t('Aufnahme stoppen') : t('Spracheingabe starten')}
                onClick={handleToggleRecording}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition-colors ${
                  recording
                    ? 'border-red-500 bg-red-500/20 text-red-300'
                    : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                }`}
              >
                {recording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <button
                type="submit"
                className="flex h-9 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
              >
                <Send className="h-3.5 w-3.5" />
                {t('Senden')}
              </button>
            </form>
          </div>
        </div>

        {/* RIGHT COLUMN: Live Stage Preview + Quick Controls + Dice + Polls */}
        <div className="space-y-4 xl:col-span-5">
          {state.layout.showStagePreview && (
            <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="font-display text-sm font-semibold text-[var(--fg)]">
                  {t('Live-Bühnenvorschau')}
                </span>
                <div className="flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--bg)] p-0.5">
                  {(['scene', 'map', 'widget', 'item'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => dispatch({ type: 'stage.setMode', mode: m })}
                      className={`rounded px-2 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${
                        state.stage.mode === m
                          ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                          : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                      }`}
                    >
                      {m === 'scene' ? t('Szene') : m === 'map' ? t('Karte') : m === 'widget' ? 'Widget' : 'Item'}
                    </button>
                  ))}
                </div>
              </div>

              <StageRenderer
                state={state}
                compact
                onSelectLocation={(locId, view) =>
                  dispatch({ type: 'location.enter', locationId: locId, targetView: view })
                }
                onLeaveLocation={(locId) => dispatch({ type: 'location.leave', locationId: locId })}
              />

              {/* Day/Night + Lighting quick toggles */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'day', label: msg('Tag'), icon: Sun },
                      { id: 'dusk', label: msg('Dämmerung'), icon: Sunset },
                      { id: 'night', label: msg('Nacht'), icon: Moon },
                    ] as Array<{ id: DayPhase; label: string; icon: typeof Sun }>
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => dispatch({ type: 'stage.setDayPhase', dayPhase: id })}
                      className={`flex items-center gap-1 rounded border px-2 py-1 text-xs whitespace-nowrap shrink-0 ${
                        state.stage.dayPhase === id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t(label)}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'none', label: msg('Klar'), icon: Layers },
                      { id: 'storm', label: msg('Gewitter'), icon: Zap },
                      { id: 'torch', label: msg('Fackel'), icon: Flame },
                    ] as Array<{ id: LightEffectType; label: string; icon: typeof Zap }>
                  ).map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        dispatch({ type: 'stage.setLightEffect', lightEffect: id });
                        if (id === 'storm') triggerSfx('sfx_thunder', 'thunder');
                      }}
                      className={`flex items-center gap-1 rounded border px-2 py-1 text-xs whitespace-nowrap shrink-0 ${
                        state.stage.lightEffect === id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t(label)}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Quick Dice Roller */}
          <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-display text-sm font-semibold text-[var(--fg)]">
                <Dices className="h-4 w-4 text-[var(--accent)]" />
                {t('Würfelprobe')}
              </span>
              {state.stage.lastDiceRoll && (
                <span className="font-mono-tabular text-xs text-[var(--fg-muted)]">
                  {t('Letzter Wurf:')} <strong className="text-[var(--fg)]">{state.stage.lastDiceRoll.total}</strong> ({state.stage.lastDiceRoll.expression})
                </span>
              )}
            </div>
            <form onSubmit={handleDiceRoll} className="grid grid-cols-12 gap-2">
              <input
                type="text"
                aria-label={t('Würfelformel')}
                value={diceExpr}
                onChange={(e) => setDiceExpr(e.target.value)}
                placeholder="1W20+2"
                className="col-span-3 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 font-mono-tabular text-xs text-[var(--fg)]"
              />
              <input
                type="number"
                aria-label={t('Erfolgsschwelle')}
                value={diceThreshold}
                onChange={(e) => setDiceThreshold(e.target.value)}
                placeholder={t('Schwelle')}
                className="col-span-3 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 font-mono-tabular text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                aria-label={t('Proben-Bezeichnung')}
                value={diceLabel}
                onChange={(e) => setDiceLabel(e.target.value)}
                placeholder={t('Anlass...')}
                className="col-span-4 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <button
                type="submit"
                className="col-span-2 rounded bg-[var(--accent)] px-2 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] whitespace-nowrap"
              >
                {t('Würfeln')}
              </button>
            </form>
          </section>

          {/* Quick Sound Mixer */}
          {state.layout.showQuickMixer && (
            <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-display text-sm font-semibold text-[var(--fg)]">
                  <Volume2 className="h-4 w-4 text-[var(--accent)]" />
                  {t('Schnell-Mischpult')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.stopAmbient();
                    dispatch({ type: 'stage.setAmbient', soundId: undefined });
                  }}
                  className="text-xs text-[var(--fg-muted)] hover:text-[var(--fg)]"
                >
                  {t('Stille')}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeAmbientItems.map((amb) => {
                  const isPlaying = state.stage.activeAmbientId === amb.id;
                  return (
                    <button
                      key={amb.id}
                      type="button"
                      onClick={() => {
                        audioEngine.crossfadeAmbient(amb.id, amb.synthPreset, amb.src);
                        dispatch({
                          type: 'stage.setAmbient',
                          soundId: isPlaying ? undefined : amb.id,
                        });
                      }}
                      className={`rounded border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                        isPlaying
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                      }`}
                    >
                      {t('Loop: {name}', { name: amb.name })}
                    </button>
                  );
                })}
                {activeSfxItems.map((sfx) => (
                  <button
                    key={sfx.id}
                    type="button"
                    onClick={() => triggerSfx(sfx.id, sfx.synthPreset, sfx.src)}
                    className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)] whitespace-nowrap shrink-0"
                  >
                    SFX: {sfx.name}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Live Table Poll Controller */}
          {state.layout.showPollBar && (
            <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-display text-sm font-semibold text-[var(--fg)]">
                  <Vote className="h-4 w-4 text-[var(--accent)]" />
                  {t('Tisch-Abstimmung (Smartphones)')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowPollForm((v) => !v)}
                  className="flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t('Neue Abstimmung')}
                </button>
              </div>

              {showPollForm ? (
                <form onSubmit={handleCreatePoll} className="space-y-2">
                  <input
                    type="text"
                    aria-label={t('Abstimmungsfrage')}
                    value={pollQuestion}
                    onChange={(e) => setPollQuestion(e.target.value)}
                    placeholder={t('Frage an die Spieler...')}
                    className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
                  />
                  <textarea
                    rows={3}
                    aria-label={t('Antwortoptionen')}
                    value={pollOptionsText}
                    onChange={(e) => setPollOptionsText(e.target.value)}
                    placeholder={t('Eine Option pro Zeile')}
                    className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPollForm(false)}
                      className="rounded border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--fg-muted)]"
                    >
                      {t('Abbrechen')}
                    </button>
                    <button
                      type="submit"
                      className="rounded bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-[var(--accent-fg)]"
                    >
                      {t('Starten')}
                    </button>
                  </div>
                </form>
              ) : activePoll ? (
                <div>
                  <div className="text-xs font-medium text-[var(--fg)]">{activePoll.question}</div>
                  <div className="mt-2 space-y-1.5">
                    {activePoll.options.map((opt) => {
                      const count = Object.values(activePoll.votes).filter((v) => v === opt.id).length;
                      const total = Object.keys(activePoll.votes).length;
                      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                      return (
                        <div key={opt.id} className="text-xs">
                          <div className="flex justify-between text-[var(--fg-muted)]">
                            <span className="truncate pr-2">{opt.label}</span>
                            <span className="font-mono-tabular shrink-0">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full bg-[var(--accent)] transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-2.5 flex justify-end">
                    <button
                      type="button"
                      onClick={() => dispatch({ type: 'poll.close', pollId: activePoll.id })}
                      className="text-xs text-[var(--fg-muted)] hover:text-red-400"
                    >
                      {t('Abstimmung schließen')}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[var(--fg-muted)]">
                  {t('Keine aktive Abstimmung. Starte eine Umfrage für die Spieler-Smartphones.')}
                </p>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Double-click Inventory Modal */}
      {inventoryChar && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('Inventar von {name}', { name: inventoryChar.name })}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] p-5">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--fg)]">
                  {t('Inventar · {name}', { name: inventoryChar.name })}
                </h3>
                <p className="text-xs text-[var(--fg-muted)]">
                  {inventoryChar.dossier.profession} · {inventoryChar.needs.hp}/{inventoryChar.needs.maxHp} {state.rules.lifeUnitName}
                </p>
              </div>
              <button
                type="button"
                aria-label={t('Inventar schließen')}
                onClick={() => setInventoryCharId(null)}
                className="rounded p-1 text-[var(--fg-muted)] hover:text-[var(--fg)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5">
              {state.uniqueItems
                .filter((i) => i.ownerType === 'character' && i.ownerId === inventoryChar.id)
                .map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-2.5 last:border-b-0"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[var(--fg)]">{item.name}</div>
                      <div className="text-xs text-[var(--fg-muted)]">{item.functionText}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        dispatch({ type: 'stage.showItem', itemId: item.id });
                        setInventoryCharId(null);
                      }}
                      className="rounded border border-[var(--border-strong)] px-2 py-1 text-xs text-[var(--accent)] whitespace-nowrap shrink-0"
                    >
                      {t('Auf Bühne')}
                    </button>
                  </div>
                ))}
              {state.uniqueItems.filter(
                (i) => i.ownerType === 'character' && i.ownerId === inventoryChar.id
              ).length === 0 && (
                <p className="text-xs text-[var(--fg-muted)]">{t('Keine Unikat-Items im Besitz.')}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
