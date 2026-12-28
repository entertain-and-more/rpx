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
        setRulesetMessage('Das Regelwerk konnte nicht gespeichert werden.');
        return;
      }
      const { weapons, armors, spells, attributes } = result.added;
      setRulesetMessage(
        [
          `${result.name}: ${weapons} Waffen, ${armors} Rüstungen, ${spells} Zauber und ${attributes} Attribute ergänzt.`,
          result.skipped > 0 ? `${result.skipped} gleichnamige Einträge übersprungen.` : '',
          result.convertedArmorClass
            ? 'Rüstungsklassen wurden in Schadensabzug umgerechnet (RK − 10).'
            : '',
        ]
          .filter(Boolean)
          .join(' ')
      );
    } catch (err) {
      setRulesetMessage(
        err instanceof SyntaxError
          ? 'Die Datei ist kein gültiges JSON.'
          : err instanceof Error
            ? err.message
            : 'Import fehlgeschlagen.'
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
      return `Figur: ${state.characters.find((c) => c.id === ownerId)?.name ?? ownerId}`;
    }
    return `Ort: ${state.locations.find((l) => l.id === ownerId)?.name ?? ownerId}`;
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
                Missionen &amp; Aufträge
              </h2>
            </div>
            <span className="text-xs text-[var(--fg-muted)]">Aktive immer oben</span>
          </div>

          <form onSubmit={handleAddMission} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              value={misTitle}
              onChange={(e) => setMisTitle(e.target.value)}
              placeholder="Missionstitel..."
              className="sm:col-span-5 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <select
              aria-label="Missionsumfang"
              value={misScope}
              onChange={(e) => setMisScope(e.target.value as 'group' | 'single')}
              className="sm:col-span-3 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--fg)]"
            >
              <option value="group">Gruppenquest</option>
              <option value="single">Einzelauftrag</option>
            </select>
            <input
              type="text"
              value={misDeadline}
              onChange={(e) => setMisDeadline(e.target.value)}
              placeholder="Frist (optional)"
              className="sm:col-span-4 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <input
              type="text"
              value={misDesc}
              onChange={(e) => setMisDesc(e.target.value)}
              placeholder="Ziel & Beschreibung..."
              className="sm:col-span-9 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <button
              type="submit"
              className="sm:col-span-3 flex items-center justify-center gap-1 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Anlegen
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
                      {m.status === 'active' ? 'Aktiv' : m.status === 'completed' ? 'Erfüllt' : 'Fehlgeschlagen'}
                    </span>
                    <span className="text-[var(--fg-subtle)]">·</span>
                    <span className="text-[var(--fg-muted)]">
                      {m.scope === 'group' ? 'Gruppe' : 'Einzelcharakter'}
                    </span>
                    {m.deadline && (
                      <>
                        <span className="text-[var(--fg-subtle)]">·</span>
                        <span className="text-[var(--fg-muted)]">Frist: {m.deadline}</span>
                      </>
                    )}
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-[var(--fg)]">{m.title}</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--fg-muted)]">{m.description}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={`Status von ${m.title} wechseln`}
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
                    aria-label={`Mission ${m.title} löschen`}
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
                Unikat-Item-Registry (Einzelinstanzen)
              </h2>
            </div>
            <span className="font-mono-tabular text-xs text-[var(--fg-muted)]">
              {state.uniqueItems.length} Unikate
            </span>
          </div>

          <form onSubmit={handleAddUniqueItem} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Unikat-Name..."
              className="sm:col-span-5 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <input
              type="text"
              value={itemClass}
              onChange={(e) => setItemClass(e.target.value)}
              placeholder="Klasse"
              className="sm:col-span-3 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <select
              aria-label="Startbesitzer"
              value={itemOwner}
              onChange={(e) => setItemOwner(e.target.value)}
              className="sm:col-span-4 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1.5 text-xs text-[var(--fg)]"
            >
              <optgroup label="Orte">
                {state.locations.map((l) => (
                  <option key={l.id} value={`location:${l.id}`}>
                    Ort: {l.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Charaktere">
                {state.characters.map((c) => (
                  <option key={c.id} value={`character:${c.id}`}>
                    Figur: {c.name}
                  </option>
                ))}
              </optgroup>
            </select>
            <input
              type="text"
              value={itemFunc}
              onChange={(e) => setItemFunc(e.target.value)}
              placeholder="Funktion / Wirkung..."
              className="sm:col-span-7 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
            />
            <input
              type="number"
              aria-label="Kampfkraft-Bonus"
              value={itemCombat}
              onChange={(e) => setItemCombat(Number(e.target.value))}
              placeholder="Kampf +"
              className="sm:col-span-2 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1.5 font-mono-tabular text-xs text-[var(--fg)]"
            />
            <button
              type="submit"
              className="sm:col-span-3 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)]"
            >
              Registrieren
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
                    aria-label={`Besitzer für ${item.name} ändern`}
                    value={`${item.ownerType}:${item.ownerId}`}
                    onChange={(e) => {
                      const [ownerType, ownerId] = e.target.value.split(':') as ['location' | 'character', string];
                      dispatch({ type: 'item.transferUnique', itemId: item.id, ownerType, ownerId });
                    }}
                    className="rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  >
                    <optgroup label="Orte">
                      {state.locations.map((l) => (
                        <option key={l.id} value={`location:${l.id}`}>
                          Ort: {l.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Charaktere">
                      {state.characters.map((c) => (
                        <option key={c.id} value={`character:${c.id}`}>
                          Figur: {c.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <button
                    type="button"
                    onClick={() => dispatch({ type: 'stage.showItem', itemId: item.id })}
                    className="rounded border border-[var(--border-strong)] px-2 py-1 text-xs text-[var(--accent)] hover:border-[var(--accent)] whitespace-nowrap"
                  >
                    Bühne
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
                Typische Massen-Items &amp; Ortsbestände
              </h2>
              <p className="text-xs text-[var(--fg-muted)]">
                Verwalte Vorräte, Werkzeuge, Fackeln oder Handelswaren an beliebigen Orten.
              </p>
            </div>
          </div>
          <span className="font-mono-tabular text-xs text-[var(--fg-muted)]">
            {state.typicalItems.length} Einträge
          </span>
        </div>

        <form onSubmit={handleAddTypicalItem} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
          <input
            type="text"
            aria-label="Name des Massen-Items"
            value={typName}
            onChange={(e) => setTypName(e.target.value)}
            placeholder="Item-Name (z.B. Fackel, Seil)..."
            className="sm:col-span-3 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
          />
          <input
            type="text"
            aria-label="Oberklasse"
            value={typSuper}
            onChange={(e) => setTypSuper(e.target.value)}
            placeholder="Oberklasse"
            className="sm:col-span-2 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
          />
          <input
            type="text"
            aria-label="Unterklasse"
            value={typSub}
            onChange={(e) => setTypSub(e.target.value)}
            placeholder="Unterklasse"
            className="sm:col-span-2 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
          />
          <select
            aria-label="Ort für Massen-Item"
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
            aria-label="Anfangsmenge"
            value={typQty}
            onChange={(e) => setTypQty(Number(e.target.value))}
            className="sm:col-span-1 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2 py-1.5 font-mono-tabular text-xs text-[var(--fg)]"
          />
          <button
            type="submit"
            className="sm:col-span-2 flex items-center justify-center gap-1 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Hinzufügen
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
                    aria-label={`${item.name} verringern`}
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
                    aria-label={`${item.name} erhöhen`}
                    onClick={() => dispatch({ type: 'item.updateTypicalQty', itemId: item.id, delta: 1 })}
                    className="rounded border border-[var(--border)] p-1 text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={`${item.name} löschen`}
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
                Modulare Regel-Adapter &amp; Simulations-Engine
              </h2>
              <p className="text-xs text-[var(--fg-muted)]">
                Schalte Simulationsmodule frei, berechne Zeit, Survival, Kämpfe &amp; Reisen deterministisch und pflege alle Regel-Kataloge direkt in der Oberfläche.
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
              Kampf &amp; Magie
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={state.rules.survivalEnabled}
                onChange={(e) => dispatch({ type: 'rules.update', patch: { survivalEnabled: e.target.checked } })}
                className="accent-[var(--accent)]"
              />
              Survival &amp; Zeit
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={state.rules.travelEnabled}
                onChange={(e) => dispatch({ type: 'rules.update', patch: { travelEnabled: e.target.checked } })}
                className="accent-[var(--accent)]"
              />
              Reisen &amp; Straßen
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={state.rules.nationsEnabled}
                onChange={(e) => dispatch({ type: 'rules.update', patch: { nationsEnabled: e.target.checked } })}
                className="accent-[var(--accent)]"
              />
              Nationen
            </label>
          </div>
        </div>

        {/* Live Simulation Controls */}
        <SimulationPanel state={state} dispatch={dispatch} />

        {/* Sub-Tabs for Adapters */}
        <div className="flex flex-wrap gap-1 border-b border-[var(--border)] pb-3">
          {(
            [
              ['combat', 'Waffen, Rüstung & Magie'],
              ['survival', 'Zeit, Hunger & Katastrophen'],
              ['travel', 'Fahrzeuge & Wege'],
              ['nations', 'Nationen & Regionen'],
              ['custom', 'Eigene LLM-Felder'],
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
              {label}
            </button>
          ))}
        </div>

        {adapterTab === 'combat' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--fg)]">Regelwerk ergänzen:</span>
            <button
              type="button"
              onClick={() => void addRuleset(async () => GENERIC_FANTASY)}
              className="rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 font-medium text-[var(--fg)] hover:border-[var(--accent)]"
            >
              Generische Fantasy
            </button>
            <label className="cursor-pointer rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 font-medium text-[var(--fg)] focus-within:border-[var(--accent)] hover:border-[var(--accent)]">
              Eigene JSON-Datei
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
                {rulesetMessage}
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
                Waffen ({state.rules.weapons.length})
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
                        aria-label={`Waffe ${w.name} löschen`}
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
                    Trefferquote {w.accuracy}% {w.speciesBonus ? `· ${w.speciesBonus}` : ''}
                  </div>
                </div>
              ))}
              <div className="space-y-1.5 rounded border border-dashed border-[var(--border-strong)] p-2">
                <input
                  type="text"
                  aria-label="Name neue Waffe"
                  value={weaponName}
                  onChange={(e) => setWeaponName(e.target.value)}
                  placeholder="Neue Waffe..."
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    aria-label="Trefferquote %"
                    value={weaponAcc}
                    onChange={(e) => setWeaponAcc(Number(e.target.value))}
                    placeholder="Quote %"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="number"
                    aria-label="Min Schaden"
                    value={weaponMin}
                    onChange={(e) => setWeaponMin(Number(e.target.value))}
                    placeholder="Min"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="number"
                    aria-label="Max Schaden"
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
                  + Waffe hinzufügen
                </button>
              </div>
            </div>

            {/* Armors */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--fg)]">
                <Shield className="h-3.5 w-3.5 text-[var(--accent)]" />
                Schutzgegenstände ({state.rules.armors.length})
              </div>
              {state.rules.armors.map((a) => (
                <div key={a.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="flex items-center justify-between gap-2 font-semibold text-[var(--fg)]">
                    <span>{a.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular">
                        Schutz {a.minProtection}–{a.maxProtection}
                      </span>
                      <button
                        type="button"
                        aria-label={`Rüstung ${a.name} löschen`}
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
                    Zuverlässigkeit {a.reliability}% · Median {a.avgProtection}
                  </div>
                </div>
              ))}
              <div className="space-y-1.5 rounded border border-dashed border-[var(--border-strong)] p-2">
                <input
                  type="text"
                  aria-label="Name neue Rüstung"
                  value={armorName}
                  onChange={(e) => setArmorName(e.target.value)}
                  placeholder="Neue Rüstung / Schild..."
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    aria-label="Min Schutz"
                    value={armorMin}
                    onChange={(e) => setArmorMin(Number(e.target.value))}
                    placeholder="Min"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="number"
                    aria-label="Max Schutz"
                    value={armorMax}
                    onChange={(e) => setArmorMax(Number(e.target.value))}
                    placeholder="Max"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="number"
                    aria-label="Zuverlässigkeit %"
                    value={armorRel}
                    onChange={(e) => setArmorRel(Number(e.target.value))}
                    placeholder="Zuverl. %"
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
                  + Rüstung hinzufügen
                </button>
              </div>
            </div>

            {/* Spells */}
            <div className="space-y-2">
              <div className="font-semibold text-[var(--fg)]">Zauber &amp; Magie ({state.rules.spells.length})</div>
              {state.rules.spells.map((s) => (
                <div key={s.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="flex items-center justify-between gap-2 font-semibold text-[var(--fg)]">
                    <span>{s.name}</span>
                    <button
                      type="button"
                      aria-label={`Zauber ${s.name} löschen`}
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
                    Reichweite: {s.range} · Ziel: {s.target} · {s.effectType} · {s.description}
                  </div>
                </div>
              ))}
              <div className="space-y-1.5 rounded border border-dashed border-[var(--border-strong)] p-2">
                <input
                  type="text"
                  aria-label="Name neuer Zauber"
                  value={spellName}
                  onChange={(e) => setSpellName(e.target.value)}
                  placeholder="Neuer Zauber / Ritual..."
                  className="w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="text"
                    aria-label="Reichweite Zauber"
                    value={spellRange}
                    onChange={(e) => setSpellRange(e.target.value)}
                    placeholder="Reichweite"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                  <select
                    aria-label="Ziel Zauber"
                    value={spellTarget}
                    onChange={(e) => setSpellTarget(e.target.value as SpellDef['target'])}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-1 text-xs text-[var(--fg)]"
                  >
                    <option value="person">Person</option>
                    <option value="item">Objekt</option>
                    <option value="area">Gebiet</option>
                  </select>
                  <select
                    aria-label="Wirkung Zauber"
                    value={spellEffect}
                    onChange={(e) => setSpellEffect(e.target.value as SpellDef['effectType'])}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-1 text-xs text-[var(--fg)]"
                  >
                    <option value="damage">Schaden</option>
                    <option value="utility">Nutzen</option>
                    <option value="manipulation">Manipulation</option>
                  </select>
                </div>
                <input
                  type="text"
                  aria-label="Beschreibung Zauber"
                  value={spellDesc}
                  onChange={(e) => setSpellDesc(e.target.value)}
                  placeholder="Wirkung kurz beschreiben..."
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
                  + Zauber hinzufügen
                </button>
              </div>
            </div>
          </div>
        )}

        {adapterTab === 'survival' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
            <div>
              <label className="mb-1 block text-[var(--fg-muted)]">Name der Lebenseinheit</label>
              <input
                type="text"
                value={state.rules.lifeUnitName}
                onChange={(e) => dispatch({ type: 'rules.update', patch: { lifeUnitName: e.target.value } })}
                className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-[var(--fg)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[var(--fg-muted)]">
                1 echte Stunde = Spielstunden ({state.rules.realHourToGameHours}h)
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
                Tageslänge / Tageslicht ({state.rules.dayLengthHours}h / {state.rules.daylightHours}h)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={6}
                  max={48}
                  aria-label="Tageslänge in Stunden"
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
                  aria-label="Tageslichtstunden"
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
                Katastrophen-Wahrscheinlichkeit ({state.rules.disasterProbability}%)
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
                Konflikt-/Kriegs-Wahrscheinlichkeit ({state.rules.warProbability}%)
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
                Hunger/Durst ≥ 85% kostet {state.rules.lifeUnitName}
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
                Straßen- &amp; Ausrüstungs-Verschleiß simulieren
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
                  Fahrzeuge ({state.rules.vehicles.length})
                </span>
                <label className="flex items-center gap-1.5 text-[var(--fg-muted)]">
                  <span>1 cm =</span>
                  <input
                    type="number"
                    min={0.5}
                    step={0.5}
                    aria-label="Kartenmaßstab km pro cm"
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
                      aria-label={`Fahrzeug ${v.name} löschen`}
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
                    {v.minSpeedKmh} / {v.avgSpeedKmh} / {v.maxSpeedKmh} km/h · {v.driveType} · Verbrauch: {v.consumptionPerKm}
                  </div>
                </div>
              ))}
              <div className="space-y-1.5 rounded border border-dashed border-[var(--border-strong)] p-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    aria-label="Name neues Fahrzeug"
                    value={vehName}
                    onChange={(e) => setVehName(e.target.value)}
                    placeholder="Neues Fahrzeug (z.B. Kutsche)..."
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                  <input
                    type="text"
                    aria-label="Kategorie Fahrzeug"
                    value={vehCategory}
                    onChange={(e) => setVehCategory(e.target.value)}
                    placeholder="Kategorie"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    aria-label="Durchschnittsgeschwindigkeit km/h"
                    value={vehAvg}
                    onChange={(e) => setVehAvg(Number(e.target.value))}
                    placeholder="Ø km/h"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="text"
                    aria-label="Antriebsart"
                    value={vehDrive}
                    onChange={(e) => setVehDrive(e.target.value)}
                    placeholder="Antrieb"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                  <input
                    type="text"
                    aria-label="Verbrauch"
                    value={vehConsumption}
                    onChange={(e) => setVehConsumption(e.target.value)}
                    placeholder="Verbrauch"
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
                  + Fahrzeug hinzufügen
                </button>
              </div>
            </div>

            {/* Roads */}
            <div className="space-y-2">
              <div className="font-semibold text-[var(--fg)]">
                Straßen &amp; Wegeigenschaften ({state.rules.roads.length})
              </div>
              {state.rules.roads.map((r) => (
                <div key={r.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-2.5">
                  <div className="flex items-center justify-between font-semibold text-[var(--fg)]">
                    <span>
                      {r.name} ({r.material})
                    </span>
                    <button
                      type="button"
                      aria-label={`Straße ${r.name} löschen`}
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
                    Breite {r.widthMeters}m · Verwitterung {r.weatheringPerYear}%/Jahr · Rollwiderstand {r.rollingResistance}
                  </div>
                </div>
              ))}
              <div className="space-y-1.5 rounded border border-dashed border-[var(--border-strong)] p-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    aria-label="Name neue Straße"
                    value={roadName}
                    onChange={(e) => setRoadName(e.target.value)}
                    placeholder="Neue Straße / Pfad..."
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                  <input
                    type="text"
                    aria-label="Straßenmaterial"
                    value={roadMaterial}
                    onChange={(e) => setRoadMaterial(e.target.value)}
                    placeholder="Material"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--fg)]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    aria-label="Breite in Metern"
                    value={roadWidth}
                    onChange={(e) => setRoadWidth(Number(e.target.value))}
                    placeholder="Breite m"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="number"
                    aria-label="Verwitterung %/Jahr"
                    value={roadWeathering}
                    onChange={(e) => setRoadWeathering(Number(e.target.value))}
                    placeholder="Verwitt. %"
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono-tabular text-xs text-[var(--fg)]"
                  />
                  <input
                    type="number"
                    step="0.1"
                    aria-label="Rollwiderstand"
                    value={roadResistance}
                    onChange={(e) => setRoadResistance(Number(e.target.value))}
                    placeholder="Widerst."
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
                  + Straße hinzufügen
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
                      aria-label={`Nation ${n.name} löschen`}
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
                    Völker: {n.peoples} · Klima: {n.climate}
                  </div>
                  <div className="text-[var(--fg-muted)]">
                    Verbündete: {n.allies} · Rivalen: {n.rivals}
                  </div>
                  <div className="pt-1 text-[var(--fg)]">
                    Untereinheiten: {n.subunits.join(' → ')}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2 rounded border border-dashed border-[var(--border-strong)] p-3 sm:grid-cols-3">
              <input
                type="text"
                aria-label="Name neue Nation"
                value={nationName}
                onChange={(e) => setNationName(e.target.value)}
                placeholder="Name der Nation / Fraktion..."
                className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                aria-label="Völker"
                value={nationPeoples}
                onChange={(e) => setNationPeoples(e.target.value)}
                placeholder="Völker (z.B. Küstenmenschen)"
                className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                aria-label="Klima"
                value={nationClimate}
                onChange={(e) => setNationClimate(e.target.value)}
                placeholder="Klima (z.B. Gemäßigt)"
                className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                aria-label="Verbündete"
                value={nationAllies}
                onChange={(e) => setNationAllies(e.target.value)}
                placeholder="Verbündete"
                className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                aria-label="Rivalen"
                value={nationRivals}
                onChange={(e) => setNationRivals(e.target.value)}
                placeholder="Rivalen"
                className="rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                aria-label="Untereinheiten"
                value={nationSubunits}
                onChange={(e) => setNationSubunits(e.target.value)}
                placeholder="Regionen (kommagetrennt)"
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
                + Nation / Region hinzufügen
              </button>
            </div>
          </div>
        )}

        {adapterTab === 'custom' && (
          <div className="space-y-3 text-xs">
            <p className="text-[var(--fg-muted)]">
              Definiere beliebige Zusatzattribute für deine Kampagne (z. B. Ruf, Wahnsinn, Munition, Cyberware) — sowohl du als auch angebundene LLMs können diese Felder direkt auslesen und fortschreiben.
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
                placeholder="Schlüssel (z.B. sanity)"
                className="w-1/3 rounded border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-1.5 font-mono-tabular text-xs text-[var(--fg)]"
              />
              <input
                type="text"
                value={cfLabel}
                onChange={(e) => setCfLabel(e.target.value)}
                placeholder="Anzeigename (z.B. Verstand)"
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
                Ergänzen
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
