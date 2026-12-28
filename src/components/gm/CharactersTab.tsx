import { useState } from 'react';
import { BookOpen, Lock, LockOpen, Plus, Sparkles, Trash2, Volume2 } from 'lucide-react';
import type { Character, CharacterCategory, ControllerType, SessionState, StateAction } from '../../shared/types';
import { countUnanalyzedTranscript, createId } from '../../shared/engine';
import { audioEngine } from '../../utils/audioEngine';
import { fetchJson } from '../../utils/api';
import { t, msg, locale } from '../../i18n';

interface CharactersTabProps {
  state: SessionState;
  dispatch: (action: StateAction) => Promise<SessionState | null>;
  aiOffline?: boolean;
}

const CONTROLLER_LABELS: Record<ControllerType, string> = {
  human: msg('Mensch'),
  'gm-ai': msg('Spielleiter-KI'),
  'solo-ai-1': msg('Einzelrollen-KI 1'),
  'solo-ai-2': msg('Einzelrollen-KI 2'),
  external: msg('Externer Agent'),
};

export function CharactersTab({ state, dispatch, aiOffline = false }: CharactersTabProps) {
  const [filter, setFilter] = useState<'all' | CharacterCategory>('all');
  const [selectedId, setSelectedId] = useState<string>(state.characters[0]?.id ?? '');
  const [newFact, setNewFact] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPlayer, setNewPlayer] = useState('');
  const [newCategory, setNewCategory] = useState<CharacterCategory>('pc');
  const [newProfession, setNewProfession] = useState('');
  const [bioBusy, setBioBusy] = useState(false);
  const [bioMessage, setBioMessage] = useState<string | null>(null);
  const [ttsBusy, setTtsBusy] = useState(false);
  const [pinDraft, setPinDraft] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinNotice, setPinNotice] = useState<string | null>(null);

  const filteredChars = state.characters.filter((c) => (filter === 'all' ? true : c.category === filter));
  const selected = state.characters.find((c) => c.id === selectedId) ?? filteredChars[0];

  async function handleSaveCharacterPin(charId: string, pinValue: string) {
    setPinBusy(true);
    setPinNotice(null);
    try {
      const res = await fetchJson<{ ok?: boolean; hasPin?: boolean; error?: string }>(
        `/api/v1/characters/${encodeURIComponent(charId)}/pin`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: pinValue }),
        }
      );
      if (!res.ok) throw new Error(res.error || t('PIN konnte nicht aktualisiert werden.'));
      setPinDraft('');
      setPinNotice(
        res.data?.hasPin
          ? t('Spieler-PIN sicher gespeichert (Smartphones müssen nun entsperren).')
          : t('Spieler-PIN entfernt (Charakter wieder frei wählbar).')
      );
    } catch (err) {
      setPinNotice(err instanceof Error ? err.message : t('Fehler beim Speichern des PINs.'));
    } finally {
      setPinBusy(false);
    }
  }

  async function handleAddCharacter(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    const char: Character = {
      id: createId('char'),
      name: newName.trim(),
      playerName: newPlayer.trim() || undefined,
      category: newCategory,
      controller: newCategory === 'pc' ? 'human' : 'gm-ai',
      active: true,
      groupId: state.groups[0]?.id,
      needs: { hp: 25, maxHp: 25, energy: 80, hunger: 20, thirst: 20, mood: 'Gefasst' },
      dossier: {
        age: 'Unbekannt',
        gender: 'Unbekannt',
        species: 'Mensch',
        profession: newProfession.trim() || 'Abenteurer',
        appearance: 'Wird im Spielverlauf ergänzt.',
        temperament: 'Noch offen',
        abilities: [],
        strengths: [],
        weaknesses: [],
        preferences: '',
        motivations: '',
        background: '',
        currentLocation: state.locations.find((l) => l.id === state.stage.activeLocationId)?.name ?? 'Unbekannt',
        statusNote: 'Neu eingetroffen',
        groupRole: '',
        discoveredFacts: [],
      },
      customStats: {},
    };
    await dispatch({ type: 'character.add', character: char });
    setSelectedId(char.id);
    setNewName('');
    setNewPlayer('');
    setNewProfession('');
    setShowAddForm(false);
  }

  async function handleRunBiograph() {
    setBioBusy(true);
    setBioMessage(null);
    try {
      const res = await fetchJson<{ summary?: string; error?: string }>('/api/v1/ai/biograph', {
        method: 'POST',
      });
      if (!res.ok) throw new Error(res.error || t('Chronist-Fehler'));
      setBioMessage(res.data?.summary || t('Chronist aktualisiert.'));
    } catch (err) {
      setBioMessage(err instanceof Error ? err.message : t('Fehler bei Chronist-Analyse'));
    } finally {
      setBioBusy(false);
    }
  }

  async function handleTestVoice(char: Character) {
    setTtsBusy(true);
    try {
      const sample = `Hier spricht ${char.name}. ${char.dossier.statusNote || 'Ich bin bereit.'}`;
      const res = await fetchJson<{ audioBase64?: string; error?: string }>('/api/v1/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: sample, voiceName: char.voiceName ?? 'Charon' }),
      });
      if (res.ok && res.data?.audioBase64) {
        audioEngine.playBase64Wav(res.data.audioBase64, state.agents.ttsVolume);
      } else {
        setBioMessage(res.error || t('Sprachausgabe nicht verfügbar.'));
      }
    } finally {
      setTtsBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* LEFT: Roster & Album Filter */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-3 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[var(--fg)]">{t('Charakteralbum')}</h2>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="flex items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-fg)] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('Figur')}
          </button>
        </div>

        <div className="flex flex-wrap gap-1 rounded border border-[var(--border)] bg-[var(--bg)] p-0.5">
          {(
            [
              ['all', msg('Alle')],
              ['pc', msg('Spieler')],
              ['main-npc', msg('Haupt-NSC')],
              ['side-npc', msg('Nebenrollen')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`flex-1 rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                filter === id
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
              }`}
            >
              {t(label)}
            </button>
          ))}
        </div>

        {showAddForm && (
          <form onSubmit={handleAddCharacter} className="space-y-2 rounded border border-[var(--accent)] bg-[var(--bg)] p-2.5">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('Charaktername')}
              className="w-full rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <input
              type="text"
              value={newPlayer}
              onChange={(e) => setNewPlayer(e.target.value)}
              placeholder={t('Spielername (optional)')}
              className="w-full rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <select
                aria-label={t('Kategorie')}
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as CharacterCategory)}
                className="rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--fg)]"
              >
                <option value="pc">{t('Spieler (SC)')}</option>
                <option value="main-npc">{t('Haupt-NSC')}</option>
                <option value="side-npc">{t('Nebenrolle')}</option>
              </select>
              <input
                type="text"
                value={newProfession}
                onChange={(e) => setNewProfession(e.target.value)}
                placeholder={t('Beruf / Klasse')}
                className="rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--fg)]"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded bg-[var(--accent)] py-1.5 text-xs font-semibold text-[var(--accent-fg)]"
            >
              {t('Anlegen')}
            </button>
          </form>
        )}

        <div className="space-y-1.5">
          {filteredChars.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              className={`flex w-full items-center gap-2.5 rounded-md border p-2 text-left transition-colors ${
                selected?.id === c.id
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded border border-[var(--border)] bg-[var(--surface-elevated)]">
                {c.portrait ? (
                  <img
                    src={c.portrait}
                    alt={c.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-[var(--fg-muted)]">
                    {c.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-semibold text-[var(--fg)]">{c.name}</span>
                  <span className="font-mono-tabular text-[11px] text-[var(--fg-muted)]">
                    {c.needs.hp}/{c.needs.maxHp}
                  </span>
                </div>
                <div className="truncate text-[11px] text-[var(--fg-muted)]">
                  {t(CONTROLLER_LABELS[c.controller])} · {c.active ? t('Aktiv') : t('Inaktiv')}
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* CENTER: Progressive Biograph Dossier */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-5">
        {selected ? (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3.5">
              <div className="flex items-center gap-3">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg)]">
                  {selected.portrait ? (
                    <img
                      src={selected.portrait}
                      alt={selected.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-display text-lg font-semibold text-[var(--fg-muted)]">
                      {selected.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                </div>
                <div>
                  <h3 className="font-display text-lg font-semibold text-[var(--fg)]">
                    {selected.name}
                  </h3>
                  <div className="text-xs text-[var(--fg-muted)]">
                    {t('{species} · {profession} · Alter {age}', { species: selected.dossier.species, profession: selected.dossier.profession, age: selected.dossier.age })}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-[var(--fg-muted)]">
                  <input
                    type="checkbox"
                    checked={selected.active}
                    onChange={(e) =>
                      dispatch({
                        type: 'character.patch',
                        characterId: selected.id,
                        patch: { active: e.target.checked },
                      })
                    }
                    className="accent-[var(--accent)]"
                  />
                  {t('Aktiv')}
                </label>
                <button
                  type="button"
                  aria-label={t('Figur {name} löschen', { name: selected.name })}
                  onClick={() => dispatch({ type: 'character.delete', characterId: selected.id })}
                  className="rounded p-1 text-[var(--fg-subtle)] hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Controller & Voice Assignment */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-[var(--fg-muted)]">{t('Steuerung')}</label>
                <select
                  value={selected.controller}
                  onChange={(e) =>
                    dispatch({
                      type: 'character.patch',
                      characterId: selected.id,
                      patch: { controller: e.target.value as ControllerType },
                    })
                  }
                  className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
                >
                  {Object.entries(CONTROLLER_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {t(lbl)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[var(--fg-muted)]">{t('KI-Stimme (direkte Rede)')}</label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={selected.voiceName ?? 'Charon'}
                    onChange={(e) =>
                      dispatch({
                        type: 'character.patch',
                        characterId: selected.id,
                        patch: {
                          voiceName: e.target.value as Character['voiceName'],
                          voiceEnabled: true,
                        },
                      })
                    }
                    className="flex-1 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--fg)]"
                  >
                    <option value="Charon">{t('Charon (Tief)')}</option>
                    <option value="Kore">{t('Kore (Klar)')}</option>
                    <option value="Puck">{t('Puck (Lebhaft)')}</option>
                    <option value="Fenrir">{t('Fenrir (Rau)')}</option>
                    <option value="Zephyr">{t('Zephyr (Sanft)')}</option>
                  </select>
                  <button
                    type="button"
                    disabled={ttsBusy}
                    onClick={() => handleTestVoice(selected)}
                    aria-label={t('Stimme testen')}
                    className="flex h-8 w-8 items-center justify-center rounded border border-[var(--border-strong)] bg-[var(--bg)] text-[var(--accent)] hover:border-[var(--accent)] disabled:opacity-50"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Smartphone Companion Player PIN Protection */}
            <div className="rounded border border-[var(--border)] bg-[var(--bg)] p-3 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-[var(--fg)]">
                  {selected.hasPin ? (
                    <Lock className="h-3.5 w-3.5 text-[var(--accent)]" />
                  ) : (
                    <LockOpen className="h-3.5 w-3.5 text-[var(--fg-muted)]" />
                  )}
                  {t('Smartphone-Zugang (/play)')}
                </span>
                <span
                  className={`font-medium ${
                    selected.hasPin ? 'text-[var(--accent)]' : 'text-[var(--fg-muted)]'
                  }`}
                >
                  {selected.hasPin ? t('PIN-Schutz aktiv') : t('Freie Auswahl (kein PIN)')}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  aria-label={t('Spieler-PIN festlegen')}
                  value={pinDraft}
                  onChange={(e) => setPinDraft(e.target.value)}
                  placeholder={t('Neuer PIN (4–16 Zeichen)')}
                  className="min-w-[160px] flex-1 rounded border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
                />
                <button
                  type="button"
                  disabled={pinBusy || pinDraft.trim().length < 4}
                  onClick={() => handleSaveCharacterPin(selected.id, pinDraft.trim())}
                  className="rounded bg-[var(--accent)] px-3 py-1.5 font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-45"
                >
                  {t('PIN setzen')}
                </button>
                {selected.hasPin && (
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={() => handleSaveCharacterPin(selected.id, '')}
                    className="rounded border border-[var(--border-strong)] px-2.5 py-1.5 text-[var(--fg-muted)] hover:border-red-400 hover:text-red-300"
                  >
                    {t('Entfernen')}
                  </button>
                )}
              </div>
              {pinNotice && <div className="text-[11px] text-[var(--accent)]">{t(pinNotice)}</div>}
            </div>

            {/* Vital Needs Sliders */}
            <div className="grid grid-cols-2 gap-3 rounded border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
              <div>
                <div className="flex justify-between">
                  <span className="text-[var(--fg-muted)]">{state.rules.lifeUnitName}</span>
                  <span className="font-mono-tabular font-semibold text-[var(--fg)]">
                    {selected.needs.hp} / {selected.needs.maxHp}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={selected.needs.maxHp}
                  value={selected.needs.hp}
                  onChange={(e) =>
                    dispatch({
                      type: 'character.patch',
                      characterId: selected.id,
                      needsPatch: { hp: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full accent-[var(--accent)]"
                />
              </div>
              <div>
                <div className="flex justify-between">
                  <span className="text-[var(--fg-muted)]">{t('Energie')}</span>
                  <span className="font-mono-tabular font-semibold text-[var(--fg)]">
                    {selected.needs.energy}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={selected.needs.energy}
                  onChange={(e) =>
                    dispatch({
                      type: 'character.patch',
                      characterId: selected.id,
                      needsPatch: { energy: Number(e.target.value) },
                    })
                  }
                  className="mt-1 w-full accent-[var(--accent)]"
                />
              </div>
              <div>
                <label className="text-[var(--fg-muted)]">{t('Aktuelle Stimmung')}</label>
                <input
                  type="text"
                  value={selected.needs.mood}
                  onChange={(e) =>
                    dispatch({
                      type: 'character.patch',
                      characterId: selected.id,
                      needsPatch: { mood: e.target.value },
                    })
                  }
                  className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--fg)]"
                />
              </div>
              <div>
                <label className="text-[var(--fg-muted)]">{t('Status / Aufenthaltsort')}</label>
                <input
                  type="text"
                  value={selected.dossier.statusNote}
                  onChange={(e) =>
                    dispatch({
                      type: 'character.patch',
                      characterId: selected.id,
                      dossierPatch: { statusNote: e.target.value },
                    })
                  }
                  className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--fg)]"
                />
              </div>
            </div>

            {/* Progressive Dossier Details */}
            <div className="space-y-2.5 text-xs">
              <div>
                <span className="font-semibold text-[var(--fg)]">{t('Motivation & Ziele:')} </span>
                <span className="text-[var(--fg-muted)]">{selected.dossier.motivations || t('Noch nicht enthüllt')}</span>
              </div>
              <div>
                <span className="font-semibold text-[var(--fg)]">{t('Fähigkeiten:')} </span>
                <span className="text-[var(--fg-muted)]">
                  {selected.dossier.abilities.join(' · ') || t('Keine verzeichnet')}
                </span>
              </div>
              <div>
                <span className="font-semibold text-[var(--fg)]">{t('Stärken / Schwächen:')} </span>
                <span className="text-[var(--fg-muted)]">
                  {selected.dossier.strengths.join(', ') || '—'} / {selected.dossier.weaknesses.join(', ') || '—'}
                </span>
              </div>
            </div>

            {/* Discovered Facts (Progressive Discovery) */}
            <div className="border-t border-[var(--border)] pt-3">
              <div className="mb-1.5 text-xs font-semibold text-[var(--fg)]">
                {t('Im Spielverlauf entdeckte Fakten (Biograph)')}
              </div>
              <ul className="space-y-1 text-xs text-[var(--fg-muted)]">
                {selected.dossier.discoveredFacts.map((f, idx) => (
                  <li key={idx}>· {f}</li>
                ))}
                {selected.dossier.discoveredFacts.length === 0 && (
                  <li className="text-[var(--fg-subtle)]">{t('Noch keine neuen Entdeckungen eingetragen.')}</li>
                )}
              </ul>
              <div className="mt-2 flex gap-1.5">
                <input
                  type="text"
                  value={newFact}
                  onChange={(e) => setNewFact(e.target.value)}
                  placeholder={t('Neuen entdeckten Fakt ergänzen...')}
                  className="flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--fg)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newFact.trim()) return;
                    dispatch({
                      type: 'character.patch',
                      characterId: selected.id,
                      dossierPatch: {
                        discoveredFacts: [...selected.dossier.discoveredFacts, newFact.trim()],
                      },
                    });
                    setNewFact('');
                  }}
                  className="rounded border border-[var(--border-strong)] px-2.5 py-1 text-xs font-medium text-[var(--fg)]"
                >
                  {t('Merken')}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-[var(--fg-muted)]">{t('Keine Figur ausgewählt.')}</p>
        )}
      </section>

      {/* RIGHT: Biograph Timeline & Extraction */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-4 space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="font-display text-base font-semibold text-[var(--fg)]">
              {t('Chronist & Biograph · Verlauf')}
            </h3>
          </div>
          <button
            type="button"
            disabled={bioBusy}
            onClick={handleRunBiograph}
            className="flex items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {bioBusy ? t('Analysiert...') : t('Jetzt auswerten')}
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
          {t('Der Chronist liest Chat-Ereignisse und das Live-Transkript aus dem Dauerzuhörmodus mit, fasst Meilensteine zusammen und ergänzt neu enthüllte Charakter-Fakten im Album.')}
        </p>

        {aiOffline && (
          <div className="rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
            {t('Offline-Modus: Manuelle Fakten und manuelle Dossier-Pflege funktionieren direkt lokal. Für die automatische Chronist-Analyse nutze GEMINI_API_KEY oder den Copy-Paste-Prompt unter „KI & Schnittstelle“.')}
          </div>
        )}

        {(state.transcript?.length ?? 0) > 0 && (
          <div className="flex items-center justify-between rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs">
            <span className="text-[var(--fg-muted)]">
              {t('Tisch-Transkript:')} <strong className="text-[var(--fg)]">{state.transcript.length}</strong> {t('Einträge')}
            </span>
            <span className="font-mono-tabular text-[11px] text-[var(--accent)]">
              {t('{n} neu für Chronist', { n: countUnanalyzedTranscript(state.transcript) })}
            </span>
          </div>
        )}

        {bioMessage && (
          <div className="rounded border border-[var(--accent)] bg-[var(--accent-soft)] p-2.5 text-xs text-[var(--fg)]">
            {t(bioMessage)}
          </div>
        )}

        <div className="space-y-3 pt-1">
          {state.plotLog.map((ev) => (
            <div key={ev.id} className="border-b border-[var(--border)] pb-2.5 last:border-b-0">
              <div className="flex items-center justify-between text-[11px] text-[var(--fg-subtle)]">
                <span className="capitalize">{ev.category}</span>
                <span className="font-mono-tabular">
                  {new Date(ev.timestamp).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <div className="mt-0.5 text-sm font-semibold text-[var(--fg)]">{ev.title}</div>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--fg-muted)]">{ev.summary}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
