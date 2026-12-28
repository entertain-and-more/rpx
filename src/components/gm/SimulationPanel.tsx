import { useEffect, useState } from 'react';
import { Clock, Compass, Play, Pause, Swords, Zap } from 'lucide-react';
import type { SessionState, StateAction } from '../../shared/types';
import { calculateMapDistanceKm, calculateTravelPlan } from '../../shared/engine';
import { t, msg, formatDuration } from '../../i18n';

interface SimulationPanelProps {
  state: SessionState;
  dispatch: (action: StateAction) => Promise<SessionState | null>;
}

export function SimulationPanel({ state, dispatch }: SimulationPanelProps) {
  // Auto-clock toggle
  const [autoClock, setAutoClock] = useState(false);
  const [rollEventsOnTick, setRollEventsOnTick] = useState(true);

  // Combat resolver inputs
  const [attackerId, setAttackerId] = useState(state.characters[0]?.id ?? '');
  const [defenderId, setDefenderId] = useState(state.characters[1]?.id ?? state.characters[0]?.id ?? '');
  const [weaponId, setWeaponId] = useState(state.rules.weapons[0]?.id ?? '');
  const [armorId, setArmorId] = useState(state.rules.armors[0]?.id ?? '');
  const [bonusMod, setBonusMod] = useState(0);

  // Travel calculator inputs
  const [fromLocId, setFromLocId] = useState(state.locations[0]?.id ?? '');
  const [toLocId, setToLocId] = useState(state.locations[1]?.id ?? state.locations[0]?.id ?? '');
  const [customKm, setCustomKm] = useState('');
  const [vehicleId, setVehicleId] = useState(state.rules.vehicles[0]?.id ?? '');
  const [roadId, setRoadId] = useState(state.rules.roads[0]?.id ?? '');
  const [speedMode, setSpeedMode] = useState<'min' | 'avg' | 'max'>('avg');

  // Auto-clock: every 60 real seconds advance `realHourToGameHours` game-minutes
  useEffect(() => {
    if (!autoClock) return;
    const gameMinutesPerRealMin = Math.max(1, Math.round(state.rules.realHourToGameHours || 2));
    const timer = window.setInterval(() => {
      dispatch({
        type: 'sim.advanceTime',
        minutes: gameMinutesPerRealMin,
        rollEvents: false,
      });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [autoClock, state.rules.realHourToGameHours, dispatch]);

  const fromLoc = state.locations.find((l) => l.id === fromLocId);
  const toLoc = state.locations.find((l) => l.id === toLocId);
  const autoDistanceKm =
    fromLoc && toLoc && fromLoc.id !== toLoc.id && !fromLoc.mapId && !toLoc.mapId
      ? calculateMapDistanceKm(fromLoc, toLoc, state.rules.mapScaleKmPerCm)
      : state.rules.mapScaleKmPerCm * 3;
  const effectiveDistanceKm = customKm.trim() ? Math.max(0.5, Number(customKm) || autoDistanceKm) : autoDistanceKm;

  const selectedVehicle = state.rules.vehicles.find((v) => v.id === vehicleId);
  const selectedRoad = state.rules.roads.find((r) => r.id === roadId);

  const travelPlan = calculateTravelPlan({
    distanceKm: effectiveDistanceKm,
    vehicle: selectedVehicle,
    road: selectedRoad,
    wearSimulation: state.rules.wearSimulation,
    speedMode,
  });

  const lastSimMessage = [...state.chat]
    .reverse()
    .find((m) => m.role === 'system' && (m.text.startsWith('[Simulation]') || m.text.startsWith('[Kampf]')));

  const phaseLabels = { day: msg('Tag'), dusk: msg('Dämmerung'), night: msg('Nacht') } as const;

  return (
    <div className="space-y-3 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--fg)]">
          <Zap className="h-4 w-4 text-[var(--accent)]" />
          {t('Aktive Simulations-Engine (Zeit · Survival · Kampf · Reise)')}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono-tabular text-[var(--accent)]">
            {state.world.inGameTime} · {t(phaseLabels[state.stage.dayPhase])}
          </span>
          <button
            type="button"
            onClick={() => setAutoClock((v) => !v)}
            className={`flex items-center gap-1 rounded border px-2.5 py-0.5 text-xs font-medium ${
              autoClock
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
            }`}
          >
            {autoClock ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {autoClock ? t('Auto-Uhr aktiv (+{n}m/Min)', { n: state.rules.realHourToGameHours }) : t('Auto-Uhr starten')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3 text-xs">
        {/* 1. Time & Survival Ticker */}
        <div className="space-y-2.5 rounded border border-[var(--border)] bg-[var(--surface)] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-semibold text-[var(--fg)]">
              <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
              {t('Zeit & Survival-Tick')}
            </span>
            <label className="flex cursor-pointer items-center gap-1 text-[11px] text-[var(--fg-muted)]">
              <input
                type="checkbox"
                checked={rollEventsOnTick}
                onChange={(e) => setRollEventsOnTick(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              {t('Zufallsereignis')}
            </label>
          </div>
          <p className="text-[11px] leading-relaxed text-[var(--fg-muted)]">
            {t('Rückt Spielzeit & Tageslicht automatisch vor. Bei aktivem Survival steigen Hunger/Durst und sinkt Energie.')}
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              [15, msg('+15 Min')],
              [60, msg('+1 Std')],
              [360, msg('+6 Std')],
            ].map(([mins, label]) => (
              <button
                key={String(mins)}
                type="button"
                onClick={() =>
                  dispatch({
                    type: 'sim.advanceTime',
                    minutes: Number(mins),
                    rollEvents: rollEventsOnTick,
                  })
                }
                className="rounded border border-[var(--border-strong)] bg-[var(--bg)] py-1.5 font-mono-tabular font-semibold text-[var(--fg)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                {t(String(label))}
              </button>
            ))}
          </div>
        </div>

        {/* 2. Deterministic Combat Resolver */}
        <div className="space-y-2 rounded border border-[var(--border)] bg-[var(--surface)] p-3">
          <div className="flex items-center gap-1.5 font-semibold text-[var(--fg)]">
            <Swords className="h-3.5 w-3.5 text-[var(--accent)]" />
            {t('Kampf-Rechner')}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label={t('Angreifer')}
              value={attackerId}
              onChange={(e) => setAttackerId(e.target.value)}
              className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
            >
              {state.characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {t('Angr.: {name}', { name: c.name })}
                </option>
              ))}
            </select>
            <select
              aria-label={t('Verteidiger')}
              value={defenderId}
              onChange={(e) => setDefenderId(e.target.value)}
              className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
            >
              {state.characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {t('Ziel: {name} ({hp} {unit})', { name: c.name, hp: c.needs.hp, unit: state.rules.lifeUnitName.slice(0, 2) })}
                </option>
              ))}
            </select>
            <select
              aria-label={t('Waffe für Kampf')}
              value={weaponId}
              onChange={(e) => setWeaponId(e.target.value)}
              className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
            >
              <option value="">{t('Waffenlos (1–4)')}</option>
              {state.rules.weapons.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.minDamage}–{w.maxDamage})
                </option>
              ))}
            </select>
            <select
              aria-label={t('Rüstung des Ziels')}
              value={armorId}
              onChange={(e) => setArmorId(e.target.value)}
              className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
            >
              <option value="">{t('Keine Rüstung')}</option>
              {state.rules.armors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.minProtection}–{a.maxProtection})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              aria-label={t('Zusatzmodifikator Schaden')}
              value={bonusMod}
              onChange={(e) => setBonusMod(Number(e.target.value) || 0)}
              placeholder="Mod"
              className="w-16 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
            />
            <button
              type="button"
              onClick={() =>
                dispatch({
                  type: 'sim.resolveCombat',
                  attackerId,
                  defenderId,
                  weaponId: weaponId || undefined,
                  armorId: armorId || undefined,
                  bonusMod,
                })
              }
              className="flex-1 rounded bg-[var(--accent)] px-3 py-1 font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
            >
              {t('Angriff berechnen')}
            </button>
          </div>
        </div>

        {/* 3. Travel Time & Road Wear Calculator */}
        <div className="space-y-2 rounded border border-[var(--border)] bg-[var(--surface)] p-3">
          <div className="flex items-center gap-1.5 font-semibold text-[var(--fg)]">
            <Compass className="h-3.5 w-3.5 text-[var(--accent)]" />
            {t('Reisezeit-Rechner')}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label={t('Startort')}
              value={fromLocId}
              onChange={(e) => setFromLocId(e.target.value)}
              className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
            >
              {state.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {t('Von: {name}', { name: l.name })}
                </option>
              ))}
            </select>
            <select
              aria-label={t('Zielort')}
              value={toLocId}
              onChange={(e) => setToLocId(e.target.value)}
              className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
            >
              {state.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {t('Nach: {name}', { name: l.name })}
                </option>
              ))}
            </select>
            <select
              aria-label={t('Fahrzeug')}
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
            >
              <option value="">{t('Zu Fuß (4,5 km/h)')}</option>
              {state.rules.vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.avgSpeedKmh} km/h)
                </option>
              ))}
            </select>
            <select
              aria-label={t('Straße oder Weg')}
              value={roadId}
              onChange={(e) => setRoadId(e.target.value)}
              className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
            >
              <option value="">{t('Querfeldein (1,0×)')}</option>
              {state.rules.roads.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.rollingResistance}×)
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="number"
              step="0.5"
              aria-label={t('Eigene Distanz in km (optional)')}
              value={customKm}
              onChange={(e) => setCustomKm(e.target.value)}
              placeholder={t('Auto: {km} km', { km: autoDistanceKm })}
              className="w-28 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
            />
            <select
              aria-label={t('Reisetempo')}
              value={speedMode}
              onChange={(e) => setSpeedMode(e.target.value as 'min' | 'avg' | 'max')}
              className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
            >
              <option value="min">{t('Langsam')}</option>
              <option value="avg">{t('Normal')}</option>
              <option value="max">{t('Eilmarsch')}</option>
            </select>
            <button
              type="button"
              onClick={() =>
                dispatch({
                  type: 'sim.advanceTime',
                  minutes: travelPlan.durationMinutes,
                  rollEvents: rollEventsOnTick,
                })
              }
              className="flex-1 rounded border border-[var(--accent)] bg-[var(--accent-soft)] px-2 py-1 font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)] whitespace-nowrap"
            >
              {t('Reise starten')}
            </button>
          </div>
          <div className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-[11px] text-[var(--fg-muted)]">
            <span className="font-mono-tabular font-semibold text-[var(--fg)]">
              {travelPlan.distanceKm} km · {formatDuration(travelPlan.durationMinutes)} ({travelPlan.effectiveSpeedKmh} km/h)
            </span>
            <div className="truncate">{t(travelPlan.consumptionNote)}</div>
          </div>
        </div>
      </div>

      {lastSimMessage && (
        <div className="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--fg)]">
          <span className="font-semibold text-[var(--accent)]">{t('Letztes Ergebnis:')} </span>
          {lastSimMessage.text}
        </div>
      )}
    </div>
  );
}
