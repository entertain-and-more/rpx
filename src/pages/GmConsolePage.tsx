import { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  BookOpen,
  Compass,
  FolderKanban,
  KeyRound,
  Lock,
  Map,
  MonitorPlay,
  Radio,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { useSessionSync } from '../hooks/useSessionSync';
import {
  fetchJson,
  onGmAuthRequired,
  setGmToken,
  type GmStatusInfo,
} from '../utils/api';
import { DirectorTab } from '../components/gm/DirectorTab';
import { WorldMapTab } from '../components/gm/WorldMapTab';
import { CharactersTab } from '../components/gm/CharactersTab';
import { MissionsRulesTab } from '../components/gm/MissionsRulesTab';
import { MixerWidgetsTab } from '../components/gm/MixerWidgetsTab';
import { AgentsApiTab } from '../components/gm/AgentsApiTab';
import { t, msg } from '../i18n';
import { LanguageSwitch } from '../components/LanguageSwitch';

interface GmConsolePageProps {
  onNavigate: (path: string) => void;
}

type GmNavId = 'director' | 'world' | 'characters' | 'rules' | 'mixer' | 'agents';

const NAV_ITEMS: Array<{ id: GmNavId; label: string; icon: typeof Radio }> = [
  { id: 'director', label: msg('Regie & Chat'), icon: Radio },
  { id: 'world', label: msg('Welt & Karte'), icon: Map },
  { id: 'characters', label: msg('Biograph & Figuren'), icon: BookOpen },
  { id: 'rules', label: msg('Missionen & Regeln'), icon: Sliders },
  { id: 'mixer', label: msg('Mischpult & Bühne'), icon: Volume2 },
  { id: 'agents', label: msg('KI & Schnittstelle'), icon: Bot },
];

export function GmConsolePage({ onNavigate }: GmConsolePageProps) {
  const { state, connected, error, clearError, refreshState, dispatch, triggerSfx } =
    useSessionSync();
  const [activeTab, setActiveTab] = useState<GmNavId>('director');
  const [gmStatus, setGmStatus] = useState<GmStatusInfo | null>(null);
  const [gmTokenInput, setGmTokenInput] = useState('');
  const [gmAuthBusy, setGmAuthBusy] = useState(false);
  const [gmAuthError, setGmAuthError] = useState<string | null>(null);

  const refreshGmStatus = useCallback(async () => {
    const res = await fetchJson<GmStatusInfo>('/api/v1/gm/status', undefined, { retries: 1 });
    if (res.ok && res.data) {
      setGmStatus(res.data);
      if (res.data.isLoopback && res.data.gmToken) {
        setGmToken(res.data.gmToken);
      }
    }
    return res.data ?? null;
  }, []);

  useEffect(() => {
    void refreshGmStatus();
    return onGmAuthRequired(() => {
      void refreshGmStatus();
    });
  }, [refreshGmStatus]);

  const handleCampaignChanged = useCallback(async () => {
    await refreshState();
    await refreshGmStatus();
  }, [refreshState, refreshGmStatus]);

  async function handleGmLogin(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = gmTokenInput.trim();
    if (!trimmed) return;
    setGmAuthBusy(true);
    setGmAuthError(null);
    try {
      const res = await fetchJson<{ ok?: boolean; error?: string }>('/api/v1/gm/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: trimmed }),
      });
      if (!res.ok) {
        throw new Error(res.error || t('Ungültiger GM-Zugangs-Token.'));
      }
      setGmToken(trimmed);
      setGmTokenInput('');
      await handleCampaignChanged();
    } catch (err) {
      setGmAuthError(err instanceof Error ? err.message : t('Anmeldung fehlgeschlagen.'));
    } finally {
      setGmAuthBusy(false);
    }
  }

  const activeCampaign = gmStatus?.campaigns.find((c) => c.id === gmStatus.activeCampaignId);
  const needsLanAuth = Boolean(gmStatus && !gmStatus.authorized);

  if (!state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6 text-sm text-[var(--fg-muted)]">
        {error ? t('Verbindungsfehler: {error}', { error: t(error) }) : t('Lade Chronik Studio...')}
      </div>
    );
  }

  const currentTabMeta = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--fg)] lg:h-screen lg:overflow-hidden">
      {/* Left Studio Sidebar (248px on desktop, collapsible top strip on narrow screens) */}
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)] lg:flex">
        <div className="flex h-14 items-center border-b border-[var(--border)] px-5">
          <span className="font-display text-lg font-bold tracking-tight text-[var(--fg)] whitespace-nowrap">
            Chronik Studio
          </span>
        </div>

        <nav aria-label={t('Hauptnavigation')} className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--fg-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--fg)]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t(label)}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Tabletop Views & Sync */}
        <div className="space-y-2 border-t border-[var(--border)] p-3.5 text-xs">
          <div className="text-[11px] font-medium text-[var(--fg-subtle)]">
            {t('Synchronisierte Ansichten')}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/stage')}
            className="flex w-full items-center justify-between rounded-md border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)]"
          >
            <span className="flex items-center gap-2">
              <MonitorPlay className="h-3.5 w-3.5 text-[var(--accent)]" />
              {t('Spieler-Bühne')}
            </span>
            <span className="font-mono-tabular text-[11px] text-[var(--fg-muted)]">/stage</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/play')}
            className="flex w-full items-center justify-between rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--fg-muted)] hover:border-[var(--border-strong)] hover:text-[var(--fg)]"
          >
            <span className="flex items-center gap-2">
              <Smartphone className="h-3.5 w-3.5" />
              {t('Smartphone-View')}
            </span>
            <span className="font-mono-tabular text-[11px] text-[var(--fg-subtle)]">/play</span>
          </button>
          <div className="flex items-center justify-between pt-1 text-[11px] text-[var(--fg-subtle)]">
            <span>{connected ? t('Echtzeit-Sync aktiv') : t('Verbinde neu...')}</span>
            <span className="font-mono-tabular">{state.world.inGameTime}</span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
        {/* Clean Contextual Top Header (Breadcrumb Left — Primary Action Right) */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface)] px-5">
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="font-display font-bold text-[var(--fg)] lg:hidden whitespace-nowrap">
              Chronik Studio
            </span>
            <span className="hidden text-[var(--fg-muted)] lg:inline truncate">
              {state.world.name}
            </span>
            <span className="text-[var(--fg-subtle)]" aria-hidden="true">/</span>
            <span className="font-medium text-[var(--fg)] truncate">{t(currentTabMeta.label)}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <LanguageSwitch />
            {gmStatus && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('world')}
                  title={t('Aktive Kampagne & Welt-Verwaltung')}
                  className="hidden md:flex items-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--fg)] hover:border-[var(--accent)] max-w-[200px]"
                >
                  <FolderKanban className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                  <span className="truncate">{activeCampaign?.name ?? state.world.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('agents')}
                  title={
                    gmStatus.offlineMode
                      ? t(gmStatus.hint ?? '') || t('Offline-Modus: ohne GEMINI_API_KEY lokal aktiv')
                      : t('Gemini-KI bereit ({model})', { model: gmStatus.models.text })
                  }
                  className={`hidden sm:flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                    gmStatus.offlineMode
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-200 hover:border-amber-400'
                      : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400'
                  }`}
                >
                  {gmStatus.offlineMode ? (
                    <>
                      <WifiOff className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('Offline-Modus · Lokal')}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      <span>{t('KI bereit')}</span>
                    </>
                  )}
                </button>
              </>
            )}
            <div className="hidden xl:flex items-center gap-2 text-xs text-[var(--fg-muted)]">
              <Compass className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span className="truncate max-w-[170px]">
                {state.locations.find((l) => l.id === state.stage.activeLocationId)?.name ?? t('Weltkarte')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/stage')}
              className="rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              {t('Bühne anzeigen')}
            </button>
          </div>
        </header>

        {/* Mobile/Tablet Horizontal Navigation Strip */}
        <div className="flex gap-1 overflow-x-auto border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2 lg:hidden">
          {NAV_ITEMS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                activeTab === id
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--fg-muted)]'
              }`}
            >
              {t(label)}
            </button>
          ))}
        </div>

        {error && (
          <div className="flex items-center justify-between border-b border-red-500/30 bg-red-950/40 px-5 py-2 text-xs text-red-200">
            <span>{t('Hinweis: {message}', { message: t(error) })}</span>
            <button type="button" onClick={clearError} className="underline">
              {t('Ausblenden')}
            </button>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-5 lg:p-6">
          <div className="mx-auto max-w-[1360px]">
            {activeTab === 'director' && (
              <DirectorTab
                state={state}
                dispatch={dispatch}
                triggerSfx={triggerSfx}
                aiOffline={Boolean(gmStatus?.offlineMode)}
                onOpenAgents={() => setActiveTab('agents')}
              />
            )}
            {activeTab === 'world' && (
              <WorldMapTab
                state={state}
                dispatch={dispatch}
                gmStatus={gmStatus}
                onCampaignChanged={handleCampaignChanged}
              />
            )}
            {activeTab === 'characters' && (
              <CharactersTab
                state={state}
                dispatch={dispatch}
                aiOffline={Boolean(gmStatus?.offlineMode)}
              />
            )}
            {activeTab === 'rules' && <MissionsRulesTab state={state} dispatch={dispatch} />}
            {activeTab === 'mixer' && (
              <MixerWidgetsTab
                state={state}
                dispatch={dispatch}
                triggerSfx={triggerSfx}
                aiOffline={Boolean(gmStatus?.offlineMode)}
                pythonRunnerEnabled={Boolean(gmStatus?.pythonRunnerEnabled)}
              />
            )}
            {activeTab === 'agents' && (
              <AgentsApiTab
                state={state}
                dispatch={dispatch}
                gmStatus={gmStatus}
                onRefreshStatus={refreshGmStatus}
              />
            )}
          </div>
        </main>
      </div>

      {/* LAN GM Token Login Modal (shown automatically when accessing Console from non-loopback LAN without valid session/token) */}
      {needsLanAuth && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('Spielleiter LAN-Anmeldung')}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] p-5 shadow-2xl space-y-4">
            <div className="flex justify-end">
              <LanguageSwitch />
            </div>
            <div className="flex items-start gap-3 border-b border-[var(--border)] pb-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[var(--accent-soft)] text-[var(--accent)]">
                <Lock className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                  {t('Spielleiter-Zugang im LAN schützen')}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                  {t('Du greifst über das Netzwerk auf das Regiepult zu. Bitte gib das GM-Token aus dem Server-Terminal (oder dem Tab „KI & Schnittstelle“ auf dem Host) ein.')}
                </p>
              </div>
            </div>

            <form onSubmit={handleGmLogin} className="space-y-3">
              <div>
                <label
                  htmlFor="gm-lan-token-input"
                  className="mb-1 flex items-center gap-1.5 text-xs font-medium text-[var(--fg)]"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {t('GM-Zugangs-Token')}
                </label>
                <input
                  id="gm-lan-token-input"
                  type="password"
                  required
                  autoFocus
                  value={gmTokenInput}
                  onChange={(e) => setGmTokenInput(e.target.value)}
                  placeholder={t('rpx-gm-token einfügen...')}
                  className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 font-mono-tabular text-xs text-[var(--fg)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              {gmAuthError && (
                <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                  {t(gmAuthError)}
                </div>
              )}
              <button
                type="submit"
                disabled={gmAuthBusy || !gmTokenInput.trim()}
                className="flex w-full items-center justify-center gap-1.5 rounded bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                {gmAuthBusy ? t('Prüfe Zugang...') : t('Regiepult freischalten')}
              </button>
            </form>

            <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs text-[var(--fg-muted)]">
              <span>{t('Als Spieler oder auf dem Beamer?')}</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('/stage')}
                  className="text-[var(--accent)] hover:underline"
                >
                  {t('Zur Bühne (/stage)')}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/play')}
                  className="text-[var(--accent)] hover:underline"
                >
                  Smartphone (/play)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
