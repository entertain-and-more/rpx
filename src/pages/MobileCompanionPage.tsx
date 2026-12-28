import { useState } from 'react';
import { Backpack, Compass, Dices, Heart, KeyRound, Lock, Send, ShieldCheck, User, Vote } from 'lucide-react';
import { useSessionSync } from '../hooks/useSessionSync';
import { sortMissions } from '../shared/engine';
import type { StateAction } from '../shared/types';
import { fetchJson } from '../utils/api';
import { t, msg } from '../i18n';
import { LanguageSwitch } from '../components/LanguageSwitch';

interface MobileCompanionPageProps {
  onNavigate: (path: string) => void;
}

type MobileTab = 'status' | 'inventory' | 'vote' | 'missions';

export function MobileCompanionPage({ onNavigate }: MobileCompanionPageProps) {
  const [tab, setTab] = useState<MobileTab>('status');
  const [selectedCharId, setSelectedCharId] = useState<string>('char_karin');
  const [whisperText, setWhisperText] = useState('');
  const [whisperSent, setWhisperSent] = useState(false);

  // In-memory only Bearer tokens per unlocked character (never stored in localStorage)
  const [authTokens, setAuthTokens] = useState<Record<string, string>>({});
  const { state, error } = useSessionSync({
    view: 'play',
    playerToken: authTokens[selectedCharId] ?? null,
    onPlayerAuthLost: (token) =>
      setAuthTokens((prev) =>
        Object.fromEntries(Object.entries(prev).filter(([, value]) => value !== token))
      ),
  });
  const [pinInput, setPinInput] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6 text-sm text-[var(--fg-muted)]">
        {error ? t('Fehler: {error}', { error: t(error) }) : t('Verbinde mit Spieltisch...')}
      </div>
    );
  }

  const playerChars = state.characters.filter((c) => c.category === 'pc' && c.active);
  const char =
    playerChars.find((c) => c.id === selectedCharId) ??
    playerChars[0] ??
    state.characters[0];

  const isLocked = Boolean(char?.hasPin && !authTokens[char.id]);
  const myItems = state.uniqueItems.filter(
    (i) => i.ownerType === 'character' && i.ownerId === char?.id
  );
  const activePoll = state.polls.find((p) => p.active);
  const myVote = activePoll && char ? activePoll.votes[char.id] : undefined;
  const totalVotes = activePoll ? Object.keys(activePoll.votes).length : 0;
  const visibleMissions = sortMissions(
    state.missions.filter((m) => m.scope === 'group' || m.assigneeId === char?.id)
  );

  async function handleUnlockPin(e: React.FormEvent) {
    e.preventDefault();
    if (!char || !pinInput.trim()) return;
    setPinBusy(true);
    setPinError(null);
    try {
      const res = await fetchJson<{ ok?: boolean; token?: string; error?: string }>(
        '/api/v1/play/auth',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ characterId: char.id, pin: pinInput.trim() }),
        }
      );
      if (!res.ok || !res.data?.token) {
        throw new Error(res.error || t('Falscher Spieler-PIN.'));
      }
      setAuthTokens((prev) => ({ ...prev, [char.id]: res.data!.token! }));
      // The preselected character may not exist in this campaign
      setSelectedCharId(char.id);
      setPinInput('');
      setActionError(null);
    } catch (err) {
      setPinError(err instanceof Error ? err.message : t('Anmeldung fehlgeschlagen.'));
    } finally {
      setPinBusy(false);
    }
  }

  async function dispatchPlayerAction(action: StateAction): Promise<boolean> {
    if (!char) return false;
    setActionError(null);
    const token = authTokens[char.id];
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetchJson<{ ok?: boolean; error?: string }>('/api/v1/play/action', {
      method: 'POST',
      headers,
      body: JSON.stringify({ characterId: char.id, action }),
    });
    if (!res.ok) {
      if (res.status === 401) {
        setAuthTokens((prev) => {
          const next = { ...prev };
          delete next[char.id];
          return next;
        });
      }
      setActionError(res.error || t('Spieler-Aktion fehlgeschlagen.'));
      return false;
    }
    return true;
  }

  async function handleWhisper(e: React.FormEvent) {
    e.preventDefault();
    if (!whisperText.trim() || !char) return;
    const ok = await dispatchPlayerAction({
      type: 'chat.post',
      speaker: char.name,
      role: 'whisper',
      text: whisperText.trim(),
      senderCharacterId: char.id,
      targetRecipient: 'Spielleiter',
      isPrivate: true,
    });
    if (ok) {
      setWhisperText('');
      setWhisperSent(true);
      window.setTimeout(() => setWhisperSent(false), 2000);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--fg)] pb-20">
      {/* Compact 52px Sticky Top Bar */}
      <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 backdrop-blur-md">
        <div className="min-w-0">
          <div className="truncate font-display text-sm font-semibold text-[var(--fg)]">
            {state.world.name}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label={t('Eigenen Charakter wählen')}
            value={char?.id ?? ''}
            onChange={(e) => {
              setSelectedCharId(e.target.value);
              setPinInput('');
              setPinError(null);
              setActionError(null);
            }}
            className="h-9 max-w-[168px] truncate rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 text-xs font-medium text-[var(--fg)]"
          >
            {playerChars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.hasPin ? '🔒 ' : ''}
                {c.name}
              </option>
            ))}
          </select>
          {char?.hasPin && authTokens[char.id] && (
            <button
              type="button"
              aria-label={t('Charakter sperren')}
              onClick={() => {
                setAuthTokens((prev) => {
                  const next = { ...prev };
                  delete next[char.id];
                  return next;
                });
              }}
              className="flex h-9 items-center gap-1 rounded-md border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 text-xs font-medium text-[var(--accent)]"
            >
              <Lock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('Sperren')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="hidden sm:inline-flex h-9 items-center rounded-md border border-[var(--border)] px-2.5 text-xs text-[var(--fg-muted)]"
          >
            {t('Regiepult')}
          </button>
          <LanguageSwitch />
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-4xl space-y-4 p-4">
        {actionError && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
            {t(actionError)}
          </div>
        )}

        {/* PIN LOCK SCREEN FOR PROTECTED CHARACTER */}
        {isLocked && char ? (
          <section
            data-testid="play-pin-gate"
            className="mx-auto mt-6 max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-6 space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]">
                <KeyRound className="h-6 w-6" />
              </div>
              <div>
                <div className="text-xs font-medium text-[var(--accent)]">{t('Spieler-Schutz aktiv')}</div>
                <h1 className="font-display text-lg font-bold text-[var(--fg)]">{char.name}</h1>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
              {t('Dieser Charakter ist vom Spielleiter mit einem persönlichen PIN geschützt. Gib deinen PIN ein, um Inventar, Abstimmungen und geheime Nachrichten zu entsperren.')}
            </p>
            <form onSubmit={handleUnlockPin} className="space-y-3">
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                aria-label={t('Spieler-PIN eingeben')}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder={t('Spieler-PIN...')}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-base tracking-widest text-[var(--fg)]"
              />
              {pinError && <div className="text-xs text-red-400">{t(pinError)}</div>}
              <button
                type="submit"
                disabled={pinBusy || !pinInput.trim()}
                className="min-h-[46px] w-full rounded-xl bg-[var(--accent)] font-semibold text-sm text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {pinBusy ? t('Prüfe PIN...') : t('Charakter entsperren')}
              </button>
            </form>
          </section>
        ) : (
          <>
            {/* TAB 1: STATUS */}
            {tab === 'status' && char && (
              <div className="space-y-4">
                <section className="flex items-center gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg)]">
                    {char.portrait ? (
                      <img
                        src={char.portrait}
                        alt={char.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-display text-lg font-semibold text-[var(--fg-muted)]">
                        {char.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h1 className="truncate font-display text-xl font-bold text-[var(--fg)]">
                        {char.name}
                      </h1>
                      {char.hasPin && (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <ShieldCheck className="h-3 w-3" />
                          {t('Entsperrt')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--fg-muted)]">
                      {char.dossier.profession} · {char.dossier.groupRole || t('Mitglied')}
                    </div>
                    <div className="mt-1 text-xs text-[var(--accent)]">
                      {char.dossier.statusNote || char.dossier.currentLocation}
                    </div>
                  </div>
                </section>

                {/* Metric Cards */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                    <div className="flex items-center gap-1.5 text-xs text-[var(--fg-muted)]">
                      <Heart className="h-3.5 w-3.5 text-emerald-400" />
                      {state.rules.lifeUnitName}
                    </div>
                    <div className="mt-1 font-mono-tabular text-2xl font-bold text-[var(--fg)]">
                      {char.needs.hp}
                      <span className="text-sm font-normal text-[var(--fg-muted)]">
                        /{char.needs.maxHp}
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full bg-emerald-500 transition-all"
                        style={{
                          width: `${Math.round((char.needs.hp / Math.max(1, char.needs.maxHp)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                    <div className="text-xs text-[var(--fg-muted)]">{t('Energie & Stimmung')}</div>
                    <div className="mt-1 font-mono-tabular text-2xl font-bold text-[var(--fg)]">
                      {char.needs.energy}%
                    </div>
                    <div className="mt-1.5 truncate text-xs text-[var(--fg-muted)]">
                      {t('Stimmung:')} <strong className="text-[var(--fg)]">{char.needs.mood}</strong>
                    </div>
                  </div>
                </div>

                {/* Attributes & Abilities */}
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
                  <h2 className="font-display text-sm font-semibold text-[var(--fg)]">
                    {t('Attribute & Fähigkeiten')}
                  </h2>
                  <div className="grid grid-cols-3 gap-2">
                    {Object.entries(char.customStats).map(([k, v]) => (
                      <div key={k} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 text-center">
                        <div className="text-[11px] text-[var(--fg-muted)]">{k}</div>
                        <div className="mt-0.5 font-mono-tabular text-base font-bold text-[var(--fg)]">{v}</div>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-[var(--border)] pt-3 text-xs leading-relaxed text-[var(--fg-muted)]">
                    <span className="font-semibold text-[var(--fg)]">{t('Fähigkeiten:')} </span>
                    {char.dossier.abilities.join(' · ') || t('Keine hinterlegt')}
                  </div>
                </section>
              </div>
            )}

            {/* TAB 2: INVENTORY */}
            {tab === 'inventory' && char && (
              <section className="space-y-3">
                <h1 className="font-display text-lg font-semibold text-[var(--fg)]">
                  {t('Inventar · {name}', { name: char.name })}
                </h1>
                {myItems.length === 0 ? (
                  <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--fg-muted)]">
                    {t('Du trägst aktuell keine Unikat-Gegenstände.')}
                  </div>
                ) : (
                  myItems.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs text-[var(--accent)]">{item.itemClass}</div>
                          <div className="font-display text-base font-semibold text-[var(--fg)]">
                            {item.name}
                          </div>
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--fg-muted)]">{item.description}</p>
                      <div className="text-xs text-[var(--fg)]">{t('Wirkung: {effect}', { effect: item.functionText })}</div>
                      <div className="flex items-center gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => dispatchPlayerAction({ type: 'stage.showItem', itemId: item.id })}
                          className="min-h-[44px] flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--fg)]"
                        >
                          {t('Allen auf Bühne zeigen')}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>
            )}

            {/* TAB 3: LIVE POLL, DICE & WHISPER */}
            {tab === 'vote' && char && (
              <div className="space-y-4">
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs text-[var(--accent)]">
                    <span>{t('Live-Abstimmung am Tisch')}</span>
                    <span className="font-mono-tabular">
                      {totalVotes} {totalVotes === 1 ? t('Stimme') : t('Stimmen')}
                    </span>
                  </div>
                  {activePoll ? (
                    <>
                      <h1 className="font-display text-base font-semibold text-[var(--fg)]">
                        {activePoll.question}
                      </h1>
                      <div className="space-y-2.5">
                        {activePoll.options.map((opt) => {
                          const count = Object.values(activePoll.votes).filter((v) => v === opt.id).length;
                          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                          const chosen = myVote === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                dispatchPlayerAction({
                                  type: 'poll.vote',
                                  pollId: activePoll.id,
                                  voterId: char.id,
                                  optionId: opt.id,
                                })
                              }
                              className={`min-h-[48px] w-full rounded-xl border p-3 text-left transition-colors ${
                                chosen
                                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                  : 'border-[var(--border-strong)] bg-[var(--bg)]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-sm font-medium text-[var(--fg)]">
                                <span>{opt.label}</span>
                                <span className="font-mono-tabular text-xs text-[var(--fg-muted)] shrink-0">
                                  {pct}%
                                </span>
                              </div>
                              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                                <div
                                  className="h-full bg-[var(--accent)] transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-[var(--fg-muted)]">
                      {t('Aktuell läuft keine Tisch-Abstimmung.')}
                    </p>
                  )}
                </section>

                {/* Quick Mobile Dice */}
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-[var(--fg)]">
                    <Dices className="h-4 w-4 text-[var(--accent)]" />
                    {t('Schnell würfeln (live auf Bühne)')}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {['1W20', '1W100', '2W6'].map((expr) => (
                      <button
                        key={expr}
                        type="button"
                        onClick={() =>
                          dispatchPlayerAction({ type: 'dice.roll', actor: char.name, expression: expr })
                        }
                        className="min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] font-mono-tabular text-sm font-semibold text-[var(--fg)] active:scale-[0.98]"
                      >
                        {expr}
                      </button>
                    ))}
                  </div>
                </section>

                {/* Secret Whisper to GM */}
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5">
                  <h2 className="font-display text-sm font-semibold text-[var(--fg)]">
                    {t('Geheime Nachricht an Spielleiter')}
                  </h2>
                  <form onSubmit={handleWhisper} className="flex gap-2">
                    <input
                      type="text"
                      value={whisperText}
                      onChange={(e) => setWhisperText(e.target.value)}
                      placeholder={t('Nur für den Spielleiter sichtbar...')}
                      className="min-h-[44px] flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--fg)]"
                    />
                    <button
                      type="submit"
                      aria-label={t('Geheim senden')}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-fg)]"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                  {whisperSent && (
                    <p className="text-xs text-emerald-400">
                      {t('Geheime Nachricht an den Spielleiter übermittelt.')}
                    </p>
                  )}
                </section>
              </div>
            )}

            {/* TAB 4: MISSIONS */}
            {tab === 'missions' && (
              <section className="space-y-3">
                <h1 className="font-display text-lg font-semibold text-[var(--fg)]">
                  {t('Aktive Missionen')}
                </h1>
                {visibleMissions.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-1.5"
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className={
                          m.status === 'active'
                            ? 'font-semibold text-emerald-400'
                            : 'text-[var(--fg-muted)]'
                        }
                      >
                        {m.status === 'active' ? t('Aktiv') : t('Erfüllt')}
                      </span>
                      <span className="text-[var(--fg-subtle)]">·</span>
                      <span className="text-[var(--fg-muted)]">
                        {m.scope === 'group' ? t('Gruppe') : t('Persönlich')}
                      </span>
                    </div>
                    <div className="font-display text-base font-semibold text-[var(--fg)]">
                      {m.title}
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--fg-muted)]">{m.description}</p>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </main>

      {/* Fixed Bottom Tab Bar (Thumb Zone, 64px height) */}
      <nav
        aria-label={t('Spieler-Navigation')}
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-md"
      >
        <div className="mx-auto grid h-16 max-w-4xl grid-cols-4 items-center">
          {(
            [
              { id: 'status', label: msg('Status'), icon: User },
              { id: 'inventory', label: msg('Inventar'), icon: Backpack },
              { id: 'vote', label: msg('Abstimmen'), icon: Vote },
              { id: 'missions', label: msg('Missionen'), icon: Compass },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--fg-muted)]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[11px] font-medium whitespace-nowrap">{t(label)}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
