import { useEffect, useState } from 'react';
import { Compass, Dices, Sparkles, MapPin, Shield, Sword } from 'lucide-react';
import { subMapImageSrc } from '../shared/engine';
import type { SessionState } from '../shared/types';
import { t } from '../i18n';

interface StageRendererProps {
  state: SessionState;
  compact?: boolean;
  onSelectLocation?: (locationId: string, view: 'exterior' | 'interior') => void;
  onLeaveLocation?: (locationId: string) => void;
}

export function StageRenderer({
  state,
  compact = false,
  onSelectLocation,
  onLeaveLocation,
}: StageRendererProps) {
  const { stage, locations, widgets, uniqueItems, polls, characters } = state;
  const activeLocation = locations.find((l) => l.id === stage.activeLocationId);
  const activeWidget = widgets.find((w) => w.id === stage.activeWidgetId) ?? widgets[0];
  const activeItem = uniqueItems.find((i) => i.id === stage.activeItemId) ?? uniqueItems[0];
  const activePoll = polls.find((p) => p.active);
  const activeSubMap = state.world.subMaps?.find((m) => m.id === stage.activeMapId);

  const [blackout, setBlackout] = useState(false);

  // Brief blackout transition when switching scene / entering interior
  useEffect(() => {
    setBlackout(true);
    const t = window.setTimeout(() => setBlackout(false), 320);
    return () => window.clearTimeout(t);
  }, [stage.transitionNonce]);

  const showDayNightTint = stage.mode === 'scene' && stage.viewLevel === 'exterior';
  const dayNightClass =
    stage.dayPhase === 'night'
      ? 'bg-[#050814]/65'
      : stage.dayPhase === 'dusk'
        ? 'bg-[#1c1008]/35'
        : 'bg-[#fff7e0]/8';

  const colorWashClass =
    stage.lightEffect === 'crimson'
      ? 'bg-red-950/45'
      : stage.lightEffect === 'tavern'
        ? 'bg-amber-900/20'
        : stage.lightEffect === 'fog'
          ? 'bg-slate-400/20 backdrop-blur-[1px]'
          : '';

  const totalVotes = activePoll ? Object.keys(activePoll.votes).length : 0;

  return (
    <div
      data-testid="stage-renderer"
      data-stage-mode={stage.mode}
      className={`relative w-full overflow-hidden bg-[#080a0e] select-none ${
        compact ? 'aspect-video rounded-lg border border-[var(--border)]' : 'h-screen w-screen'
      }`}
      onContextMenu={(e) => {
        if (onLeaveLocation && activeLocation && stage.mode === 'scene') {
          e.preventDefault();
          onLeaveLocation(activeLocation.id);
        }
      }}
    >
      {/* MODE: SCENE */}
      {stage.mode === 'scene' && (
        <div className="relative h-full w-full">
          {stage.activeImageSrc ? (
            <img
              src={stage.activeImageSrc}
              alt={stage.activeImageTitle || activeLocation?.name || t('Aktuelle Szene')}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-700 ease-out"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--surface)] text-[var(--fg-muted)]">
              <Compass className="mb-3 h-10 w-10 opacity-40" />
              <p className="text-sm">{t('Kein Szenenbild geladen')}</p>
            </div>
          )}

          {/* Exterior Day/Night atmospheric layer */}
          {showDayNightTint && (
            <div className={`pointer-events-none absolute inset-0 transition-colors duration-700 ${dayNightClass}`} />
          )}

          {/* Lighting / Weather overlays */}
          {colorWashClass && <div className={`pointer-events-none absolute inset-0 ${colorWashClass}`} />}
          {stage.lightEffect === 'torch' && <div className="stage-torch-layer absolute inset-0" />}
          {stage.lightEffect === 'storm' && <div className="stage-lightning-layer absolute inset-0" />}

          {/* Measured bottom scrim for legibility */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

          {/* Bottom title & scene metadata */}
          <div
            className={`absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 ${
              compact ? 'p-3.5' : 'p-8 md:p-10'
            }`}
          >
            <div className="min-w-0 max-w-3xl">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-white/75">
                <span>{state.world.name}</span>
                <span aria-hidden="true">·</span>
                <span>{stage.viewLevel === 'interior' ? t('Innenansicht') : t('Außenansicht')}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {stage.dayPhase === 'day' ? t('Tag') : stage.dayPhase === 'dusk' ? t('Dämmerung') : t('Nacht')}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{state.world.inGameTime}</span>
              </div>
              <h2
                className={`font-stage-display font-semibold tracking-tight text-white ${
                  compact ? 'text-base' : 'text-3xl md:text-4xl'
                }`}
              >
                {stage.activeImageTitle || activeLocation?.name}
              </h2>
              {!compact && activeLocation?.summary && (
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/80">
                  {activeLocation.summary}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODE: WORLD MAP */}
      {stage.mode === 'map' && (
        <div className="relative h-full w-full">
          <img
            src={activeSubMap ? subMapImageSrc(activeSubMap) : state.world.mapImage}
            alt={activeSubMap ? t('Karte {name}', { name: activeSubMap.name }) : t('Weltkarte {name}', { name: state.world.name })}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-black/15" />

          {/* Location Pins */}
          {locations.filter((loc) => (loc.mapId || undefined) === activeSubMap?.id).map((loc) => {
            const isCurrent = loc.id === stage.activeLocationId;
            return (
              <button
                key={loc.id}
                type="button"
                aria-label={t('Ort {name} öffnen', { name: loc.name })}
                style={{ left: `${loc.x}%`, top: `${loc.y}%` }}
                onClick={() => onSelectLocation?.(loc.id, 'exterior')}
                onDoubleClick={() => onSelectLocation?.(loc.id, 'interior')}
                className={`group absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 rounded-md border px-2 py-1 text-left transition-transform duration-150 hover:scale-105 focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                  isCurrent
                    ? 'border-[var(--accent)] bg-black/85 text-[var(--accent)]'
                    : 'border-white/25 bg-black/75 text-white hover:border-white/60'
                }`}
              >
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                {!compact && (
                  <span className="max-w-[160px] truncate text-xs font-medium whitespace-nowrap">
                    {loc.name}
                  </span>
                )}
              </button>
            );
          })}

          {/* Character Tokens on Map */}
          {characters
            .filter(
              (c) =>
                c.active &&
                (c.mapId || undefined) === activeSubMap?.id &&
                typeof c.mapX === 'number' &&
                typeof c.mapY === 'number'
            )
            .map((char) => (
              <div
                key={char.id}
                style={{ left: `${char.mapX}%`, top: `${char.mapY}%` }}
                title={`${char.name} (${char.dossier.currentLocation})`}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--accent)] bg-[var(--surface)] text-[10px] font-semibold text-white shadow"
              >
                {char.portrait ? (
                  <img
                    src={char.portrait}
                    alt={char.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  char.name.slice(0, 2).toUpperCase()
                )}
              </div>
            ))}

          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4">
            <div className="flex items-center justify-between text-xs text-white/85">
              <span className="font-display font-semibold">
                {activeSubMap
                  ? `${activeSubMap.name} · ${state.world.name}`
                  : t('Weltkarte · {name} ({subtitle})', { name: state.world.name, subtitle: state.world.subtitle })}
              </span>
              {!activeSubMap && (
                <span className="font-mono-tabular">
                  {t('Maßstab 1 cm = {km} km', { km: state.rules.mapScaleKmPerCm })}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODE: SANDBOXED LLM / PYTHON WIDGET */}
      {stage.mode === 'widget' && activeWidget && (
        <div className="flex h-full w-full flex-col bg-[#0d1118]">
          <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              <span className="truncate font-display text-sm font-semibold text-[var(--fg)]">
                {activeWidget.title}
              </span>
            </div>
            <span className="text-xs text-[var(--fg-muted)] whitespace-nowrap shrink-0">
              {t('Quelle: {source} · {kind}', { source: activeWidget.source.toUpperCase(), kind: activeWidget.kind.toUpperCase() })}
            </span>
          </div>
          <div className="relative flex-1 overflow-hidden">
            {activeWidget.kind === 'image' ? (
              <img
                src={activeWidget.content}
                alt={activeWidget.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain p-4"
              />
            ) : (
              <iframe
                title={activeWidget.title}
                sandbox="allow-scripts"
                srcDoc={
                  activeWidget.kind === 'svg'
                    ? `<!doctype html><html><body style="margin:0;background:#0d1118;display:flex;align-items:center;justify-content:center;min-height:100vh;">${activeWidget.content}</body></html>`
                    : activeWidget.content
                }
                className="h-full w-full border-0 bg-[#0d1118]"
              />
            )}
          </div>
        </div>
      )}

      {/* MODE: UNIQUE ITEM SPOTLIGHT */}
      {stage.mode === 'item' && activeItem && (
        <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_center,_#1f2430_0%,_#090b10_75%)] p-8">
          <div className="w-full max-w-xl rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-6 md:p-8">
            <div className="text-xs text-[var(--accent)]">
              {t('Unikat-Gegenstand · {itemClass}', { itemClass: activeItem.itemClass })}
            </div>
            <h2 className="mt-2 font-stage-display text-2xl md:text-3xl font-semibold text-[var(--fg)]">
              {activeItem.name}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--fg-muted)]">
              {activeItem.description}
            </p>
            <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[var(--border)] pt-4 text-sm sm:grid-cols-2">
              <div>
                <div className="text-xs text-[var(--fg-subtle)]">{t('Funktion')}</div>
                <div className="mt-0.5 text-[var(--fg)]">{activeItem.functionText}</div>
              </div>
              <div>
                <div className="text-xs text-[var(--fg-subtle)]">{t('Besonderheit')}</div>
                <div className="mt-0.5 text-[var(--fg)]">{activeItem.specialNotes || t('Keine')}</div>
              </div>
            </div>
            {(activeItem.combatBonus !== 0 || activeItem.hpBonus !== 0) && (
              <div className="mt-4 flex items-center gap-5 border-t border-[var(--border)] pt-4 font-mono-tabular text-xs text-[var(--fg)]">
                {activeItem.combatBonus !== 0 && (
                  <span className="flex items-center gap-1.5">
                    <Sword className="h-3.5 w-3.5 text-[var(--accent)]" />
                    {t('Kampfkraft {bonus}', { bonus: activeItem.combatBonus > 0 ? `+${activeItem.combatBonus}` : activeItem.combatBonus })}
                  </span>
                )}
                {activeItem.hpBonus !== 0 && (
                  <span className="flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-[var(--accent)]" />
                    {state.rules.lifeUnitName} {activeItem.hpBonus > 0 ? `+${activeItem.hpBonus}` : activeItem.hpBonus}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TOP-RIGHT OVERLAY: LAST DICE ROLL */}
      {stage.lastDiceRoll && !compact && (
        <div
          data-testid="stage-dice-overlay"
          className="absolute right-6 top-6 flex items-center gap-3.5 rounded-lg border border-[var(--border-strong)] bg-black/80 px-4 py-3 backdrop-blur-md"
        >
          <Dices className="h-5 w-5 text-[var(--accent)]" />
          <div>
            <div className="text-xs text-white/70">
              {stage.lastDiceRoll.actor}
              {stage.lastDiceRoll.label ? ` · ${stage.lastDiceRoll.label}` : ''}
            </div>
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono-tabular text-2xl font-bold text-white">
                {stage.lastDiceRoll.total}
              </span>
              <span className="font-mono-tabular text-xs text-white/65">
                {stage.lastDiceRoll.expression} [{stage.lastDiceRoll.rolls.join(', ')}]
              </span>
              {typeof stage.lastDiceRoll.threshold === 'number' && (
                <span
                  className={`text-xs font-semibold ${
                    stage.lastDiceRoll.success ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {stage.lastDiceRoll.success ? t('Erfolg') : t('Fehlschlag')} (≥ {stage.lastDiceRoll.threshold})
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOP-LEFT OVERLAY: ACTIVE LIVE POLL (Full Stage only) */}
      {activePoll && !compact && (
        <div
          data-testid="stage-poll-overlay"
          className="absolute left-6 top-6 w-80 rounded-lg border border-[var(--border-strong)] bg-black/82 p-4 backdrop-blur-md"
        >
          <div className="text-xs font-medium text-[var(--accent)]">
            {totalVotes === 1
 ? t('Tisch-Abstimmung · {n} Stimme', { n: totalVotes })
 : t('Tisch-Abstimmung · {n} Stimmen', { n: totalVotes })}
          </div>
          <div className="mt-1 text-sm font-semibold text-white">{activePoll.question}</div>
          <div className="mt-3 space-y-2">
            {activePoll.options.map((opt) => {
              const count = Object.values(activePoll.votes).filter((v) => v === opt.id).length;
              const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
              return (
                <div key={opt.id}>
                  <div className="flex items-center justify-between text-xs text-white/85">
                    <span className="truncate pr-2">{opt.label}</span>
                    <span className="font-mono-tabular shrink-0">{pct}%</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUBTITLE STRIP FOR AI NPC SPEECH */}
      {stage.activeSubtitle && !compact && (
        <div className="pointer-events-none absolute inset-x-0 bottom-24 flex justify-center px-8">
          <div className="max-w-3xl rounded-lg bg-black/80 px-5 py-2.5 text-center text-base text-white backdrop-blur-sm">
            <span className="font-semibold text-[var(--accent)]">{stage.activeSubtitle.speaker}: </span>
            <span>{stage.activeSubtitle.text}</span>
          </div>
        </div>
      )}

      {/* TRANSITION BLACKOUT LAYER */}
      <div
        className={`pointer-events-none absolute inset-0 bg-black transition-opacity duration-300 ${
          blackout ? 'opacity-85' : 'opacity-0'
        }`}
      />
    </div>
  );
}
