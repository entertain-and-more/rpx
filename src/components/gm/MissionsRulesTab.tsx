import { useState } from 'react';
import {
  ArrowRightLeft,
  Boxes,
  CheckCircle2,
  Compass,
  Minus,
  Package,
  Plus,
  Shield,
  Sliders,
  Sword,
  Trash2,
} from 'lucide-react';
import type { Mission, SessionState, SpellDef, StateAction, TypicalItemEntry, UniqueItem } from '../../shared/types';
import { createId, sortMissions } from '../../shared/engine';
import { GENERIC_FANTASY, importRuleset } from '../../shared/rulesets';
import { SimulationPanel } from './SimulationPanel';
import { t, msg } from '../../i18n';

interface MissionsRulesTabProps {
  state: SessionState;
  dispatch: (action: StateAction) => Promise<SessionState | null>;
}

export function MissionsRulesTab({ state, dispatch }: MissionsRulesTabProps) {
  // Mission form
  const [misTitle, setMisTitle] = useState('');
  const [misDesc, setMisDesc] = useState('');
  const [misScope, setMisScope] = useState<'group' | 'single'>('group');
  const [misDeadline, setMisDeadline] = useState('');

  // Unique Item form
  const [itemName, setItemName] = useState('');
  const [itemClass, setItemClass] = useState('Relikt');
  const [itemFunc, setItemFunc] = useState('');
  const [itemOwner, setItemOwner] = useState(`location:${state.locations[0]?.id ?? 'loc_tavern'}`);
  const [itemCombat, setItemCombat] = useState(0);

  // Typical / Mass Item form
  const [typName, setTypName] = useState('');
  const [typSuper, setTypSuper] = useState('Reisebedarf');
  const [typSub, setTypSub] = useState('Ausrüstung');
  const [typLocId, setTypLocId] = useState(state.locations[0]?.id ?? 'loc_tavern');
  const [typQty, setTypQty] = useState(5);

  // Rule Adapter sub-tab
  const [adapterTab, setAdapterTab] = useState<'combat' | 'survival' | 'travel' | 'nations' | 'custom'>('combat');

  const [rulesetMessage, setRulesetMessage] = useState<string | null>(null);

  async function addRuleset(load: () => Promise<unknown>) {
    try {
      const result = importRuleset(state.rules, await load());
      const saved = await dispatch({ type: 'rules.update', patch: result.patch });
      if (!saved) {
        setRulesetMessage(t('Das Regelwerk konnte nicht gespeichert werden.'));
        return;
      }
      const { weapons, armors, spells, attributes } = result.added;
      setRulesetMessage(
        [
          t('{name}: {weapons} Waffen, {armors} Rüstungen, {spells} Zauber und {attributes} Attribute ergänzt.', { name: result.name, weapons, armors, spells, attributes }),
          result.skipped > 0 ? t('{n} gleichnamige Einträge übersprungen.', { n: result.skipped }) : '',
          result.convertedArmorClass
            ? t('Rüstungsklassen wurden in Schadensabzug umgerechnet (RK − 10).')
            : '',
        ]
          .filter(Boolean)
          .join(' ')
      );
    } catch (err) {
      setRulesetMessage(
        err instanceof SyntaxError
          ? t('Die Datei ist kein gültiges JSON.')
          : err instanceof Error
            ? err.message
            : t('Import fehlgeschlagen.')
      );
    }
  }

  // New Weapon form
  const [weaponName, setWeaponName] = useState('');
  const [weaponAcc, setWeaponAcc] = useState(80);
  const [weaponMin, setWeaponMin] = useState(3);
  const [weaponMax, setWeaponMax] = useState(10);

  // New Armor form
  const [armorName, setArmorName] = useState('');
  const [armorMin, setArmorMin] = useState(1);
  const [armorMax, setArmorMax] = useState(4);
  const [armorRel, setArmorRel] = useState(85);

  // New Spell form
  const [spellName, setSpellName] = useState('');
  const [spellRange, setSpellRange] = useState('10 Meter');
  const [spellTarget, setSpellTarget] = useState<SpellDef['target']>('person');
  const [spellEffect, setSpellEffect] = useState<SpellDef['effectType']>('utility');
  const [spellDesc, setSpellDesc] = useState('');

  // New Vehicle form
  const [vehName, setVehName] = useState('');
  const [vehCategory, setVehCategory] = useState('Landfahrzeug');
  const [vehAvg, setVehAvg] = useState(18);
  const [vehDrive, setVehDrive] = useState('Zugpferde');
  const [vehConsumption, setVehConsumption] = useState('1 Tagesration / 30 km');

  // New Road form
  const [roadName, setRoadName] = useState('');
  const [roadMaterial, setRoadMaterial] = useState('Schotter');
  const [roadWidth, setRoadWidth] = useState(3);
  const [roadWeathering, setRoadWeathering] = useState(4);
  const [roadResistance, setRoadResistance] = useState(1.3);

  // New Nation form
  const [nationName, setNationName] = useState('');
  const [nationPeoples, setNationPeoples] = useState('');
  const [nationClimate, setNationClimate] = useState('');
  const [nationAllies, setNationAllies] = useState('');
  const [nationRivals, setNationRivals] = useState('');
  const [nationSubunits, setNationSubunits] = useState('');

  // New Custom Field
  const [cfKey, setCfKey] = useState('');
  const [cfLabel, setCfLabel] = useState('');

  const sortedMissions = sortMissions(state.missions);

  async function handleAddMission(e: React.FormEvent) {
    e.preventDefault();
    if (!misTitle.trim()) return;
    const mission: Mission = {
      id: createId('mis'),
      title: misTitle.trim(),
      description: misDesc.trim() || 'Missionsdetails folgen im Spielverlauf.',
      scope: misScope,
      deadline: misDeadline.trim() || undefined,
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    await dispatch({ type: 'mission.add', mission });
    setMisTitle('');
    setMisDesc('');
    setMisDeadline('');
  }

  async function handleAddUniqueItem(e: React.FormEvent) {
    e.preventDefault();
    if (!itemName.trim()) return;
    const [ownerType, ownerId] = itemOwner.split(':') as ['location' | 'character', string];
    const item: UniqueItem = {
      id: createId('item'),
      name: itemName.trim(),
      itemClass: itemClass.trim() || 'Unikat',
      description: itemFunc.trim() || 'Einzigartiger Gegenstand der Welt.',
      functionText: itemFunc.trim() || 'Freie Rollenspiel-Wirkung',
      specialNotes: 'Einzelinstanz (existiert genau einmal).',
      combatBonus: Number(itemCombat) || 0,
      hpBonus: 0,
      ownerType,
      ownerId,
    };
    await dispatch({ type: 'item.addUnique', item });
    setItemName('');
    setItemFunc('');
    setItemCombat(0);
  }

  async function handleAddTypicalItem(e: React.FormEvent) {
    e.preventDefault();
    if (!typName.trim()) return;
    const entry: TypicalItemEntry = {
      id: createId('typ'),
      name: typName.trim(),
      superClass: typSuper.trim() || 'Allgemein',
      subClass: typSub.trim() || 'Objekt',
      locationId: typLocId || state.locations[0]?.id || 'loc_tavern',
      quantity: Math.max(1, Number(typQty) || 1),
    };
    await dispatch({ type: 'item.spawnTypical', entry });
    setTypName('');
    setTypQty(5);
  }

  function resolveOwnerLabel(ownerType: 'location' | 'character', ownerId: string): string {
    if (ownerType === 'character') {
      return t('Figur: {name}', { name: state.characters.find((c) => c.id === ownerId)?.name ?? ownerId });
    }
    return t('Ort: {name}', { name: state.locations.find((l) => l.id === ownerId)?.name ?? ownerId });
  }

  return (
    <div className="space-y-6">
      {/* Top Row: Missions & Unique Item Registry */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* MISSIONS */}
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-[var(--accent)]" />
              <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('Missionen & Aufträge')}
              </h2>
            </div>
            <span className="text-xs text-[var(--fg-muted)]">{t('Aktive immer oben')}</span>
          </div>

          <form onSubmit={handleAddMission} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              value={misTitle}
              onChange={(e) => setMisTitle(e.target.value)}
              placeholder={t('Missionstitel...')}
              className="sm:col-span-5 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <select
              aria-label={t('Missionsumfang')}
              value={misScope}
              onChange={(e) => setMisScope(e.target.value as 'group' | 'single')}
              className="sm:col-span-3 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--fg)]"
            >
              <option value="group">{t('Gruppenquest')}</option>
              <option value="single">{t('Einzelauftrag')}</option>
            </select>
            <input
              type="text"
              value={misDeadline}
              onChange={(e) => setMisDeadline(e.target.value)}
              placeholder={t('Frist (optional)')}
              className="sm:col-span-4 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <input
              type="text"
              value={misDesc}
              onChange={(e) => setMisDesc(e.target.value)}
              placeholder={t('Ziel & Beschreibung...')}
              className="sm:col-span-9 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <button
              type="submit"
              className="sm:col-span-3 flex items-center justify-center gap-1 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)]"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('Anlegen')}
            </button>
          </form>

          <div className="space-y-2.5">
            {sortedMissions.map((m) => (
              <div
                key={m.id}
                className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        m.status === 'active'
                          ? 'text-emerald-400'
                          : m.status === 'completed'
                            ? 'text-[var(--fg-muted)]'
                            : 'text-red-400'
                      }`}
                    >
                      {m.status === 'active' ? t('Aktiv') : m.status === 'completed' ? t('Erfüllt') : t('Fehlgeschlagen')}
                    </span>
                    <span className="text-[var(--fg-subtle)]">·</span>
                    <span className="text-[var(--fg-muted)]">
                      {m.scope === 'group' ? t('Gruppe') : t('Einzelcharakter')}
                    </span>
                    {m.deadline && (
                      <>
                        <span className="text-[var(--fg-subtle)]">·</span>
                        <span className="text-[var(--fg-muted)]">{t('Frist: {deadline}', { deadline: m.deadline })}</span>
                      </>
                    )}
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-[var(--fg)]">{m.title}</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--fg-muted)]">{m.description}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={t('Status von {title} wechseln', { title: m.title })}
                    onClick={() =>
                      dispatch({
                        type: 'mission.setStatus',
                        missionId: m.id,
                        status: m.status === 'active' ? 'completed' : 'active',
                      })
                    }
                    className="rounded border border-[var(--border-strong)] p-1.5 text-[var(--fg-muted)] hover:border-[var(--accent)] hover:text-emerald-400"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={t('Mission {title} löschen', { title: m.title })}
                    onClick={() => dispatch({ type: 'mission.delete', missionId: m.id })}
                    className="rounded border border-[var(--border)] p-1.5 text-[var(--fg-subtle)] hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* UNIQUE ITEM REGISTRY */}
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-[var(--accent)]" />
              <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('Unikat-Item-Registry (Einzelinstanzen)')}
              </h2>
            </div>
            <span className="font-mono-tabular text-xs text-[var(--fg-muted)]">
              {t('{n} Unikate', { n: state.uniqueItems.length })}
            </span>
          </div>

          <form onSubmit={handleAddUniqueItem} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder={t('Unikat-Name...')}
              className="sm:col-span-5 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <input
              type="text"
              value={itemClass}
              onChange={(e) => setItemClass(e.target.value)}
              placeholder={t('Klasse')}
              className="sm:col-span-3 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <select
              aria-label={t('Startbesitzer')}
              value={itemOwner}
              onChange={(e) => setItemOwner(e.target.value)}
              className="sm:col-span-4 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--fg)]"
            >
              <optgroup label={t('Orte')}>
                {state.locations.map((l) => (
                  <option key={l.id} value={`location:${l.id}`}>
                    {t('Ort: {name}', { name: l.name })}
                  </option>
                ))}
              </optgroup>
              <optgroup label={t('Charaktere')}>
                {state.characters.map((c) => (
                  <option key={c.id} value={`character:${c.id}`}>
                    {t('Figur: {name}', { name: c.name })}
                  </option>
                ))}
              </optgroup>
            </select>
            <input
              type="text"
              value={itemFunc}
              onChange={(e) => setItemFunc(e.target.value)}
              placeholder={t('Funktion / Wirkung...')}
              className="sm:col-span-7 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <input
              type="number"
              aria-label={t('Kampfkraft-Bonus')}
              value={itemCombat}
              onChange={(e) => setItemCombat(Number(e.target.value))}
              placeholder={t('Kampf +')}
              className="sm:col-span-2 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1.5 font-mono-tabular text-xs text-[var(--fg)]"
            />
            <button
              type="submit"
              className="sm:col-span-3 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)]"
            >
              {t('Registrieren')}
            </button>
          </form>

          <div className="space-y-2.5">
            {state.uniqueItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-2 border-b border-[var(--border)] pb-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--fg)]">{item.name}</span>
                    <span className="text-xs text-[var(--fg-muted)]">· {item.itemClass}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--fg-muted)]">
                    {resolveOwnerLabel(item.ownerType, item.ownerId)} — {item.functionText}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <ArrowRightLeft className="h-3.5 w-3.5 text-[var(--fg-subtle)]" />
                  <select
                    aria-label={t('Besitzer für {name} ändern', { name: item.name })}
                    value={`${item.ownerType}:${item.ownerId}`}
                    onChange={(e) => {
                      const [ownerType, ownerId] = e.target.value.split(':') as ['location' | 'character', string];
                      dispatch({ type: 'item.transferUnique', itemId: item.id, ownerType, ownerId });
                    }}
                    className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  >
                    <optgroup label={t('Orte')}>
                      {state.locations.map((l) => (
                        <option key={l.id} value={`location:${l.id}`}>
                          {t('Ort: {name}', { name: l.name })}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={t('Charaktere')}>
                      {state.characters.map((c) => (
                        <option key={c.id} value={`character:${c.id}`}>
                          {t('Figur: {name}', { name: c.name })}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <button
                    type="button"
                    onClick={() => dispatch({ type: 'stage.showItem', itemId: item.id })}
                    className="rounded border border-[var(--border-strong)] px-2 py-1 text-xs text-[var(--accent)] hover:border-[var(--accent)] whitespace-nowrap"
                  >
                    {t('Bühne')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* TYPICAL MASS ITEMS (ORSTBESTÄNDE) */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <Boxes className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('Typische Massen-Items & Ortsbestände')}
              </h2>
              <p className="text-xs text-[var(--fg-muted)]">
                {t('Verwalte Vorräte, Werkzeuge, Fackeln oder Handelswaren an beliebigen Orten.')}
              </p>
            </div>
          </div>
          <span className="font-mono-tabular text-xs text-[var(--fg-muted)]">
            {t('{n} Einträge', { n: state.typicalItems.length })}
          </span>
        </div>

        <form onSubmit={handleAddTypicalItem} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <input
            type="text"
            aria-label={t('Name des Massen-Items')}
            value={typName}
            onChange={(e) => setTypName(e.target.value)}
            placeholder={t('Item-Name (z.B. Fackel, Seil)...')}
            className="sm:col-span-3 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
          />
          <input
            type="text"
            aria-label={t('Oberklasse')}
            value={typSuper}
            onChange={(e) => setTypSuper(e.target.value)}
            placeholder={t('Oberklasse')}
            className="sm:col-span-2 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
          />
          <input
            type="text"
            aria-label={t('Unterklasse')}
            value={typSub}
            onChange={(e) => setTypSub(e.target.value)}
            placeholder={t('Unterklasse')}
            className="sm:col-span-2 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
          />
          <select
            aria-label={t('Ort für Massen-Item')}
            value={typLocId}
            onChange={(e) => setTypLocId(e.target.value)}
            className="sm:col-span-2 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--fg)]"
          >
            {state.locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            aria-label={t('Anfangsmenge')}
            value={typQty}
            onChange={(e) => setTypQty(Number(e.target.value))}
            className="sm:col-span-1 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1.5 font-mono-tabular text-xs text-[var(--fg)]"
          />
          <button
            type="submit"
            className="sm:col-span-2 flex items-center justify-center gap-1 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)]"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('Hinzufügen')}
          </button>
        </form>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {state.typicalItems.map((item) => {
            const locName = state.locations.find((l) => l.id === item.locationId)?.name ?? item.locationId;
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-[var(--fg)]">{item.name}</div>
                  <div className="truncate text-[11px] text-[var(--fg-muted)]">
                    {item.superClass} / {item.subClass} · {locName}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={t('{name} verringern', { name: item.name })}
                    onClick={() => dispatch({ type: 'item.updateTypicalQty', itemId: item.id, delta: -1 })}
                    className="rounded border border-[var(--border)] p-1 text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-7 text-center font-mono-tabular font-semibold text-[var(--accent)]">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    aria-label={t('{name} erhöhen', { name: item.name })}
                    onClick={() => dispatch({ type: 'item.updateTypicalQty', itemId: item.id, delta: 1 })}
                    className="rounded border border-[var(--border)] p-1 text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={t('{name} löschen', { name: item.name })}
                    onClick={() => dispatch({ type: 'item.deleteTypical', itemId: item.id })}
                    className="ml-1 rounded p-1 text-[var(--fg-subtle)] hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Modular Rule Adapters & Live Deterministic Simulation Engine */}
      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="font-display text-base font-semibold text-[var(--fg)]">
                {t('Modulare Regel-Adapter & Simulations-Engine')}
              </h2>
              <p className="text-xs text-[var(--fg-muted)]">
                {t('Schalte Simulationsmodule frei, berechne Zeit, Survival, Kämpfe & Reisen deterministisch und pflege alle Regel-Kataloge direkt in der Oberfläche.')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--fg)]">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={state.rules.combatEnabled}
                onChange={(e) => dispatch({ type: 'rules.update', patch: { combatEnabled: e.target.checked } })}
                className="accent-[var(--accent)]"
              />
              {t('Kampf & Magie')}
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={state.rules.survivalEnabled}
                onChange={(e) => dispatch({ type: 'rules.update', patch: { survivalEnabled: e.target.checked } })}
                className="accent-[var(--accent)]"
              />
              {t('Survival & Zeit')}
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={state.rules.travelEnabled}
                onChange={(e) => dispatch({ type: 'rules.update', patch: { travelEnabled: e.target.checked } })}
                className="accent-[var(--accent)]"
              />
              {t('Reisen & Straßen')}
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={state.rules.nationsEnabled}
                onChange={(e) => dispatch({ type: 'rules.update', patch: { nationsEnabled: e.target.checked } })}
                className="accent-[var(--accent)]"
              />
              {t('Nationen')}
            </label>
          </div>
        </div>

        {/* Live Simulation Controls */}
        <SimulationPanel state={state} dispatch={dispatch} />

        {/* Sub-Tabs for Adapters */}
        <div className="flex flex-wrap gap-1 border-b border-[var(--border)] pb-3">
          {(
            [
              ['combat', msg('Waffen, Rüstung & Magie')],
              ['survival', msg('Zeit, Hunger & Katastrophen')],
              ['travel', msg('Fahrzeuge & Wege')],
              ['nations', msg('Nationen & Regionen')],
              ['custom', msg('Eigene LLM-Felder')],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setAdapterTab(id)}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                adapterTab === id
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
              }`}
            >
              {t(label)}
            </button>
          ))}
        </div>

        {adapterTab === 'combat' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--fg)]">{t('Regelwerk ergänzen:')}</span>
            <button
              type="button"
              onClick={() => void addRuleset(async () => GENERIC_FANTASY)}
              className="rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 font-medium text-[var(--fg)] hover:border-[var(--accent)]"
            >
              {t('Generische Fantasy')}
            </button>
            <label className="cursor-pointer rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 font-medium text-[var(--fg)] focus-within:border-[var(--accent)] hover:border-[var(--accent)]">
              {t('Eigene JSON-Datei')}
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void addRuleset(async () => JSON.parse(await file.text()) as unknown);
                }}
              />
            </label>
            {rulesetMessage && (
              <span role="status" className="text-[var(--fg-muted)]">
                {t(rulesetMessage)}
              </span>
            )}
          </div>
        )}

        {adapterTab === 'combat' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 text-xs">
            {/* Weapons */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--fg)]">
                <Sword className="h-3.5 w-3.5 text-[var(--accent)]" />
                {t('Waffen ({n})', { n: state.rules.weapons.length })}
              </div>
              {state.rules.weapons.map((w) => (
                <div key={w.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="flex items-center justify-between gap-2 font-semibold text-[var(--fg)]">
                    <span>{w.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-[var(--accent)]">
                        {w.minDamage}–{w.maxDamage} (Ø {w.avgDamage})
                      </span>
                      <button
                        type="button"
                        aria-label={t('Waffe {name} löschen', { name: w.name })}
                        onClick={() =>
                          dispatch({
                            type: 'rules.update',
                            patch: { weapons: state.rules.weapons.filter((x) => x.id !== w.id) },
                          })
                        }
                        className="text-[var(--fg-subtle)] hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-0.5 text-[var(--fg-muted)]">
                    {t('Trefferquote {percent}%', { percent: w.accuracy })} {w.speciesBonus ? `· ${w.speciesBonus}` : ''}
                  </div>
                </div>
              ))}
              <div className="space-y-1.5 rounded border border-dashed border-[var(--border-strong)] p-2">
                <input
                  type="text"
                  aria-label={t('Name neue Waffe')}
                  value={weaponName}
                  onChange={(e) => setWeaponName(e.target.value)}
                  placeholder={t('Neue Waffe...')}
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    aria-label={t('Trefferquote %')}
                    value={weaponAcc}
                    onChange={(e) => setWeaponAcc(Number(e.target.value))}
                    placeholder={t('Quote %')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="number"
                    aria-label={t('Min Schaden')}
                    value={weaponMin}
                    onChange={(e) => setWeaponMin(Number(e.target.value))}
                    placeholder="Min"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="number"
                    aria-label={t('Max Schaden')}
                    value={weaponMax}
                    onChange={(e) => setWeaponMax(Number(e.target.value))}
                    placeholder="Max"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!weaponName.trim()) return;
                    const minD = Math.max(0, weaponMin);
                    const maxD = Math.max(minD, weaponMax);
                    dispatch({
                      type: 'rules.update',
                      patch: {
                        weapons: [
                          ...state.rules.weapons,
                          {
                            id: createId('w'),
                            name: weaponName.trim(),
                            accuracy: Math.max(10, Math.min(100, weaponAcc)),
                            minDamage: minD,
                            avgDamage: Math.round((minD + maxD) / 2),
                            maxDamage: maxD,
                          },
                        ],
                      },
                    });
                    setWeaponName('');
                  }}
                  className="w-full rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] py-1 font-medium text-[var(--fg)] hover:border-[var(--accent)]"
                >
                  {t('+ Waffe hinzufügen')}
                </button>
              </div>
            </div>

            {/* Armors */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--fg)]">
                <Shield className="h-3.5 w-3.5 text-[var(--accent)]" />
                {t('Schutzgegenstände ({n})', { n: state.rules.armors.length })}
              </div>
              {state.rules.armors.map((a) => (
                <div key={a.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="flex items-center justify-between gap-2 font-semibold text-[var(--fg)]">
                    <span>{a.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular">
                        {t('Schutz {min}–{max}', { min: a.minProtection, max: a.maxProtection })}
                      </span>
                      <button
                        type="button"
                        aria-label={t('Rüstung {name} löschen', { name: a.name })}
                        onClick={() =>
                          dispatch({
                            type: 'rules.update',
                            patch: { armors: state.rules.armors.filter((x) => x.id !== a.id) },
                          })
                        }
                        className="text-[var(--fg-subtle)] hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-0.5 text-[var(--fg-muted)]">
                    {t('Zuverlässigkeit {percent}% · Median {median}', { percent: a.reliability, median: a.avgProtection })}
                  </div>
                </div>
              ))}
              <div className="space-y-1.5 rounded border border-dashed border-[var(--border-strong)] p-2">
                <input
                  type="text"
                  aria-label={t('Name neue Rüstung')}
                  value={armorName}
                  onChange={(e) => setArmorName(e.target.value)}
                  placeholder={t('Neue Rüstung / Schild...')}
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    aria-label={t('Min Schutz')}
                    value={armorMin}
                    onChange={(e) => setArmorMin(Number(e.target.value))}
                    placeholder="Min"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="number"
                    aria-label={t('Max Schutz')}
                    value={armorMax}
                    onChange={(e) => setArmorMax(Number(e.target.value))}
                    placeholder="Max"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="number"
                    aria-label={t('Zuverlässigkeit %')}
                    value={armorRel}
                    onChange={(e) => setArmorRel(Number(e.target.value))}
                    placeholder={t('Zuverl. %')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!armorName.trim()) return;
                    const minP = Math.max(0, armorMin);
                    const maxP = Math.max(minP, armorMax);
                    dispatch({
                      type: 'rules.update',
                      patch: {
                        armors: [
                          ...state.rules.armors,
                          {
                            id: createId('a'),
                            name: armorName.trim(),
                            minProtection: minP,
                            avgProtection: Math.round((minP + maxP) / 2),
                            maxProtection: maxP,
                            reliability: Math.max(10, Math.min(100, armorRel)),
                          },
                        ],
                      },
                    });
                    setArmorName('');
                  }}
                  className="w-full rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] py-1 font-medium text-[var(--fg)] hover:border-[var(--accent)]"
                >
                  {t('+ Rüstung hinzufügen')}
                </button>
              </div>
            </div>

            {/* Spells */}
            <div className="space-y-2">
              <div className="font-semibold text-[var(--fg)]">{t('Zauber & Magie ({n})', { n: state.rules.spells.length })}</div>
              {state.rules.spells.map((s) => (
                <div key={s.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="flex items-center justify-between gap-2 font-semibold text-[var(--fg)]">
                    <span>{s.name}</span>
                    <button
                      type="button"
                      aria-label={t('Zauber {name} löschen', { name: s.name })}
                      onClick={() =>
                        dispatch({
                          type: 'rules.update',
                          patch: { spells: state.rules.spells.filter((x) => x.id !== s.id) },
                        })
                      }
                      className="text-[var(--fg-subtle)] hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-0.5 text-[var(--fg-muted)]">
                    {t('Reichweite: {range} · Ziel: {target} · {effect} · {description}', { range: s.range, target: t(s.target), effect: t(s.effectType), description: s.description })}
                  </div>
                </div>
              ))}
              <div className="space-y-1.5 rounded border border-dashed border-[var(--border-strong)] p-2">
                <input
                  type="text"
                  aria-label={t('Name neuer Zauber')}
                  value={spellName}
                  onChange={(e) => setSpellName(e.target.value)}
                  placeholder={t('Neuer Zauber / Ritual...')}
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="text"
                    aria-label={t('Reichweite Zauber')}
                    value={spellRange}
                    onChange={(e) => setSpellRange(e.target.value)}
                    placeholder={t('Reichweite')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                  <select
                    aria-label={t('Ziel Zauber')}
                    value={spellTarget}
                    onChange={(e) => setSpellTarget(e.target.value as SpellDef['target'])}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-1 text-xs text-[var(--fg)]"
                  >
                    <option value="person">{t('Person')}</option>
                    <option value="item">{t('Objekt')}</option>
                    <option value="area">{t('Gebiet')}</option>
                  </select>
                  <select
                    aria-label={t('Wirkung Zauber')}
                    value={spellEffect}
                    onChange={(e) => setSpellEffect(e.target.value as SpellDef['effectType'])}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-1 text-xs text-[var(--fg)]"
                  >
                    <option value="damage">{t('Schaden')}</option>
                    <option value="utility">{t('Nutzen')}</option>
                    <option value="manipulation">{t('Manipulation')}</option>
                  </select>
                </div>
                <input
                  type="text"
                  aria-label={t('Beschreibung Zauber')}
                  value={spellDesc}
                  onChange={(e) => setSpellDesc(e.target.value)}
                  placeholder={t('Wirkung kurz beschreiben...')}
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!spellName.trim()) return;
                    dispatch({
                      type: 'rules.update',
                      patch: {
                        spells: [
                          ...state.rules.spells,
                          {
                            id: createId('s'),
                            name: spellName.trim(),
                            range: spellRange.trim() || 'Berührung',
                            target: spellTarget,
                            plurality: spellTarget === 'area' ? 'multiple' : 'single',
                            effectType: spellEffect,
                            description: spellDesc.trim() || 'Magischer Effekt.',
                          },
                        ],
                      },
                    });
                    setSpellName('');
                    setSpellDesc('');
                  }}
                  className="w-full rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] py-1 font-medium text-[var(--fg)] hover:border-[var(--accent)]"
                >
                  {t('+ Zauber hinzufügen')}
                </button>
              </div>
            </div>
          </div>
        )}

        {adapterTab === 'survival' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
            <div>
              <label className="mb-1 block text-[var(--fg-muted)]">{t('Name der Lebenseinheit')}</label>
              <input
                type="text"
                value={state.rules.lifeUnitName}
                onChange={(e) => dispatch({ type: 'rules.update', patch: { lifeUnitName: e.target.value } })}
                className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-[var(--fg)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[var(--fg-muted)]">
                {t('1 echte Stunde = Spielstunden ({hours}h)', { hours: state.rules.realHourToGameHours })}
              </label>
              <input
                type="number"
                min={1}
                max={24}
                value={state.rules.realHourToGameHours}
                onChange={(e) =>
                  dispatch({ type: 'rules.update', patch: { realHourToGameHours: Number(e.target.value) || 1 } })
                }
                className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 font-mono-tabular text-[var(--fg)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[var(--fg-muted)]">
                {t('Tageslänge / Tageslicht ({day}h / {light}h)', { day: state.rules.dayLengthHours, light: state.rules.daylightHours })}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={6}
                  max={48}
                  aria-label={t('Tageslänge in Stunden')}
                  value={state.rules.dayLengthHours}
                  onChange={(e) =>
                    dispatch({ type: 'rules.update', patch: { dayLengthHours: Number(e.target.value) || 24 } })
                  }
                  className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 font-mono-tabular text-[var(--fg)]"
                />
                <input
                  type="number"
                  min={2}
                  max={40}
                  aria-label={t('Tageslichtstunden')}
                  value={state.rules.daylightHours}
                  onChange={(e) =>
                    dispatch({ type: 'rules.update', patch: { daylightHours: Number(e.target.value) || 12 } })
                  }
                  className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 font-mono-tabular text-[var(--fg)]"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[var(--fg-muted)]">
                {t('Katastrophen-Wahrscheinlichkeit ({percent}%)', { percent: state.rules.disasterProbability })}
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={state.rules.disasterProbability}
                onChange={(e) =>
                  dispatch({ type: 'rules.update', patch: { disasterProbability: Number(e.target.value) } })
                }
                className="mt-2 w-full accent-[var(--accent)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[var(--fg-muted)]">
                {t('Konflikt-/Kriegs-Wahrscheinlichkeit ({percent}%)', { percent: state.rules.warProbability })}
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={state.rules.warProbability}
                onChange={(e) =>
                  dispatch({ type: 'rules.update', patch: { warProbability: Number(e.target.value) } })
                }
                className="mt-2 w-full accent-[var(--accent)]"
              />
            </div>
            <div className="flex flex-col justify-center gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-[var(--fg)]">
                <input
                  type="checkbox"
                  checked={state.rules.hungerThirstImpactsHp}
                  onChange={(e) =>
                    dispatch({ type: 'rules.update', patch: { hungerThirstImpactsHp: e.target.checked } })
                  }
                  className="accent-[var(--accent)]"
                />
                {t('Hunger/Durst ≥ 85% kostet {unit}', { unit: state.rules.lifeUnitName })}
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-[var(--fg)]">
                <input
                  type="checkbox"
                  checked={state.rules.wearSimulation}
                  onChange={(e) =>
                    dispatch({ type: 'rules.update', patch: { wearSimulation: e.target.checked } })
                  }
                  className="accent-[var(--accent)]"
                />
                {t('Straßen- & Ausrüstungs-Verschleiß simulieren')}
              </label>
            </div>
          </div>
        )}

        {adapterTab === 'travel' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
            {/* Vehicles */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--fg)]">
                  {t('Fahrzeuge ({n})', { n: state.rules.vehicles.length })}
                </span>
                <label className="flex items-center gap-1.5 text-[var(--fg-muted)]">
                  <span>1 cm =</span>
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    aria-label={t('Kartenmaßstab km pro cm')}
                    value={state.rules.mapScaleKmPerCm}
                    onChange={(e) =>
                      dispatch({ type: 'rules.update', patch: { mapScaleKmPerCm: Number(e.target.value) || 1 } })
                    }
                    className="w-16 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-0.5 font-mono-tabular text-[var(--fg)]"
                  />
                  <span>km</span>
                </label>
              </div>
              {state.rules.vehicles.map((v) => (
                <div key={v.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="flex items-center justify-between font-semibold text-[var(--fg)]">
                    <span>
                      {v.name} ({v.category})
                    </span>
                    <button
                      type="button"
                      aria-label={t('Fahrzeug {name} löschen', { name: v.name })}
                      onClick={() =>
                        dispatch({
                          type: 'rules.update',
                          patch: { vehicles: state.rules.vehicles.filter((x) => x.id !== v.id) },
                        })
                      }
                      className="text-[var(--fg-subtle)] hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-[var(--fg-muted)]">
                    {v.minSpeedKmh} / {v.avgSpeedKmh} / {v.maxSpeedKmh} km/h · {v.driveType} · {t('Verbrauch: {value}', { value: v.consumptionPerKm })}
                  </div>
                </div>
              ))}
              <div className="space-y-1.5 rounded border border-dashed border-[var(--border-strong)] p-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    aria-label={t('Name neues Fahrzeug')}
                    value={vehName}
                    onChange={(e) => setVehName(e.target.value)}
                    placeholder={t('Neues Fahrzeug (z.B. Kutsche)...')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                  <input
                    type="text"
                    aria-label={t('Kategorie Fahrzeug')}
                    value={vehCategory}
                    onChange={(e) => setVehCategory(e.target.value)}
                    placeholder={t('Kategorie')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    aria-label={t('Durchschnittsgeschwindigkeit km/h')}
                    value={vehAvg}
                    onChange={(e) => setVehAvg(Number(e.target.value))}
                    placeholder={t('Ø km/h')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="text"
                    aria-label={t('Antriebsart')}
                    value={vehDrive}
                    onChange={(e) => setVehDrive(e.target.value)}
                    placeholder={t('Antrieb')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                  <input
                    type="text"
                    aria-label={t('Verbrauch')}
                    value={vehConsumption}
                    onChange={(e) => setVehConsumption(e.target.value)}
                    placeholder={t('Verbrauch')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!vehName.trim()) return;
                    const avg = Math.max(2, vehAvg);
                    dispatch({
                      type: 'rules.update',
                      patch: {
                        vehicles: [
                          ...state.rules.vehicles,
                          {
                            id: createId('v'),
                            name: vehName.trim(),
                            category: vehCategory.trim() || 'Fahrzeug',
                            minSpeedKmh: Math.max(1, Math.round(avg * 0.5)),
                            avgSpeedKmh: avg,
                            maxSpeedKmh: Math.round(avg * 1.45),
                            driveType: vehDrive.trim() || 'Standard',
                            fuelType: vehDrive.trim() || 'Kraftstoff',
                            consumptionPerKm: vehConsumption.trim() || 'Normal',
                          },
                        ],
                      },
                    });
                    setVehName('');
                  }}
                  className="w-full rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] py-1 font-medium text-[var(--fg)] hover:border-[var(--accent)]"
                >
                  {t('+ Fahrzeug hinzufügen')}
                </button>
              </div>
            </div>

            {/* Roads */}
            <div className="space-y-2">
              <div className="font-semibold text-[var(--fg)]">
                {t('Straßen & Wegeigenschaften ({n})', { n: state.rules.roads.length })}
              </div>
              {state.rules.roads.map((r) => (
                <div key={r.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="flex items-center justify-between font-semibold text-[var(--fg)]">
                    <span>
                      {r.name} ({r.material})
                    </span>
                    <button
                      type="button"
                      aria-label={t('Straße {name} löschen', { name: r.name })}
                      onClick={() =>
                        dispatch({
                          type: 'rules.update',
                          patch: { roads: state.rules.roads.filter((x) => x.id !== r.id) },
                        })
                      }
                      className="text-[var(--fg-subtle)] hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-[var(--fg-muted)]">
                    {t('Breite {width}m · Verwitterung {weathering}%/Jahr · Rollwiderstand {resistance}', { width: r.widthMeters, weathering: r.weatheringPerYear, resistance: r.rollingResistance })}
                  </div>
                </div>
              ))}
              <div className="space-y-1.5 rounded border border-dashed border-[var(--border-strong)] p-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    aria-label={t('Name neue Straße')}
                    value={roadName}
                    onChange={(e) => setRoadName(e.target.value)}
                    placeholder={t('Neue Straße / Pfad...')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                  <input
                    type="text"
                    aria-label={t('Straßenmaterial')}
                    value={roadMaterial}
                    onChange={(e) => setRoadMaterial(e.target.value)}
                    placeholder={t('Material')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    aria-label={t('Breite in Metern')}
                    value={roadWidth}
                    onChange={(e) => setRoadWidth(Number(e.target.value))}
                    placeholder={t('Breite m')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="number"
                    aria-label={t('Verwitterung %/Jahr')}
                    value={roadWeathering}
                    onChange={(e) => setRoadWeathering(Number(e.target.value))}
                    placeholder={t('Verwitt. %')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="number"
                    step="0.1"
                    aria-label={t('Rollwiderstand')}
                    value={roadResistance}
                    onChange={(e) => setRoadResistance(Number(e.target.value))}
                    placeholder={t('Widerst.')}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!roadName.trim()) return;
                    dispatch({
                      type: 'rules.update',
                      patch: {
                        roads: [
                          ...state.rules.roads,
                          {
                            id: createId('r'),
                            name: roadName.trim(),
                            material: roadMaterial.trim() || 'Erde',
                            widthMeters: Math.max(1, roadWidth),
                            weatheringPerYear: Math.max(0, roadWeathering),
                            rollingResistance: Math.max(0.5, roadResistance),
                          },
                        ],
                      },
                    });
                    setRoadName('');
                  }}
                  className="w-full rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] py-1 font-medium text-[var(--fg)] hover:border-[var(--accent)]"
                >
                  {t('+ Straße hinzufügen')}
                </button>
              </div>
            </div>
          </div>
        )}

        {adapterTab === 'nations' && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {state.rules.nations.map((n) => (
                <div key={n.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--fg)]">{n.name}</span>
                    <button
                      type="button"
                      aria-label={t('Nation {name} löschen', { name: n.name })}
                      onClick={() =>
                        dispatch({
                          type: 'rules.update',
                          patch: { nations: state.rules.nations.filter((x) => x.id !== n.id) },
                        })
                      }
                      className="text-[var(--fg-subtle)] hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="text-[var(--fg-muted)]">
                    {t('Völker: {peoples} · Klima: {climate}', { peoples: n.peoples, climate: n.climate })}
                  </div>
                  <div className="text-[var(--fg-muted)]">
                    {t('Verbündete: {allies} · Rivalen: {rivals}', { allies: n.allies, rivals: n.rivals })}
                  </div>
                  <div className="pt-1 text-[var(--fg)]">
                    {t('Untereinheiten: {list}', { list: n.subunits.join(' → ') })}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2 rounded border border-dashed border-[var(--border-strong)] p-3 sm:grid-cols-3">
              <input
                type="text"
                aria-label={t('Name neue Nation')}
                value={nationName}
                onChange={(e) => setNationName(e.target.value)}
                placeholder={t('Name der Nation / Fraktion...')}
                className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                aria-label={t('Völker')}
                value={nationPeoples}
                onChange={(e) => setNationPeoples(e.target.value)}
                placeholder={t('Völker (z.B. Küstenmenschen)')}
                className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                aria-label={t('Klima')}
                value={nationClimate}
                onChange={(e) => setNationClimate(e.target.value)}
                placeholder={t('Klima (z.B. Gemäßigt)')}
                className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                aria-label={t('Verbündete')}
                value={nationAllies}
                onChange={(e) => setNationAllies(e.target.value)}
                placeholder={t('Verbündete')}
                className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                aria-label={t('Rivalen')}
                value={nationRivals}
                onChange={(e) => setNationRivals(e.target.value)}
                placeholder={t('Rivalen')}
                className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                aria-label={t('Untereinheiten')}
                value={nationSubunits}
                onChange={(e) => setNationSubunits(e.target.value)}
                placeholder={t('Regionen (kommagetrennt)')}
                className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!nationName.trim()) return;
                  dispatch({
                    type: 'rules.update',
                    patch: {
                      nations: [
                        ...state.rules.nations,
                        {
                          id: createId('nation'),
                          name: nationName.trim(),
                          peoples: nationPeoples.trim() || 'Gemischt',
                          climate: nationClimate.trim() || 'Gemäßigt',
                          allies: nationAllies.trim() || 'Keine',
                          rivals: nationRivals.trim() || 'Keine',
                          subunits: nationSubunits
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        },
                      ],
                    },
                  });
                  setNationName('');
                  setNationPeoples('');
                  setNationClimate('');
                  setNationAllies('');
                  setNationRivals('');
                  setNationSubunits('');
                }}
                className="sm:col-span-3 rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] py-1.5 font-semibold text-[var(--fg)] hover:border-[var(--accent)]"
              >
                {t('+ Nation / Region hinzufügen')}
              </button>
            </div>
          </div>
        )}

        {adapterTab === 'custom' && (
          <div className="space-y-3 text-xs">
            <p className="text-[var(--fg-muted)]">
              {t('Definiere beliebige Zusatzattribute für deine Kampagne (z. B. Ruf, Wahnsinn, Munition, Cyberware) — sowohl du als auch angebundene LLMs können diese Felder direkt auslesen und fortschreiben.')}
            </p>
            <div className="flex flex-wrap gap-2">
              {state.rules.customFields.map((cf) => (
                <div
                  key={cf.id}
                  className="flex items-center gap-2 rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5"
                >
                  <span className="font-mono-tabular text-[var(--accent)]">{cf.key}</span>
                  <span className="text-[var(--fg)]">{cf.label}</span>
                  <button
                    type="button"
                    onClick={() =>
                      dispatch({
                        type: 'rules.update',
                        patch: {
                          customFields: state.rules.customFields.filter((x) => x.id !== cf.id),
                        },
                      })
                    }
                    className="text-[var(--fg-subtle)] hover:text-red-400"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2 max-w-md">
              <input
                type="text"
                value={cfKey}
                onChange={(e) => setCfKey(e.target.value)}
                placeholder={t('Schlüssel (z.B. sanity)')}
                className="w-1/3 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 font-mono-tabular text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                value={cfLabel}
                onChange={(e) => setCfLabel(e.target.value)}
                placeholder={t('Anzeigename (z.B. Verstand)')}
                className="flex-1 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!cfKey.trim() || !cfLabel.trim()) return;
                  dispatch({
                    type: 'rules.update',
                    patch: {
                      customFields: [
                        ...state.rules.customFields,
                        { id: createId('cf'), key: cfKey.trim(), label: cfLabel.trim(), defaultValue: '0' },
                      ],
                    },
                  });
                  setCfKey('');
                  setCfLabel('');
                }}
                className="rounded bg-[var(--accent)] px-3 py-1.5 font-semibold text-[var(--accent-fg)]"
              >
                {t('Ergänzen')}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
