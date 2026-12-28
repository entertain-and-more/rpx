import genericFantasy from './rulesets/generic-fantasy.json' with { type: 'json' };
import { createId } from './engine.ts';
import type { ArmorDef, RuleAdapters, SpellDef, WeaponDef } from './types.ts';

export const GENERIC_FANTASY: unknown = genericFantasy;

const MAX_ENTRIES = 200;
/** Unarmoured class in d20 systems; anything above it is what the armour adds. */
const BASE_ARMOR_CLASS = 10;

type Entry = Record<string, unknown>;

export interface RulesetImport {
  name: string;
  patch: Pick<RuleAdapters, 'weapons' | 'armors' | 'spells' | 'customFields'>;
  added: { weapons: number; armors: number; spells: number; attributes: number };
  skipped: number;
  convertedArmorClass: boolean;
}

function isRecord(value: unknown): value is Entry {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function number(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

/** RPX v1 stored shares (0.85), v2 uses percent (85). */
function percent(value: unknown, fallback: number): number {
  const isShare = typeof value === 'number' && value > 0 && value <= 1;
  return number(isShare ? value * 100 : value, fallback, 0, 100);
}

function entriesOf(section: unknown): Entry[] {
  const list = Array.isArray(section) ? section : isRecord(section) ? Object.values(section) : [];
  return list.filter((e): e is Entry => isRecord(e) && text(e.name, 120) !== '').slice(0, MAX_ENTRIES);
}

function toWeapon(entry: Entry): WeaponDef {
  const minDamage = number(entry.damage_min, 1, 0, 9999);
  const maxDamage = number(entry.damage_max, minDamage, minDamage, 9999);
  return {
    id: createId('w'),
    name: text(entry.name, 120),
    accuracy: percent(entry.accuracy, 80),
    minDamage,
    avgDamage: number(entry.damage_avg, (minDamage + maxDamage) / 2, minDamage, maxDamage),
    maxDamage,
  };
}

function toArmor(entry: Entry, isArmorClass: boolean): ArmorDef {
  const convert = (value: unknown, fallback: number) => {
    const raw = number(value, fallback, 0, 9999);
    // Shields are listed as a plain bonus (+2) even where armour uses a class.
    return isArmorClass && raw >= BASE_ARMOR_CLASS ? raw - BASE_ARMOR_CLASS : raw;
  };
  const minProtection = convert(entry.protection_min, 0);
  const maxProtection = Math.max(minProtection, convert(entry.protection_max, 0));
  const avg = convert(entry.protection_avg, 0);
  return {
    id: createId('a'),
    name: text(entry.name, 120),
    minProtection,
    avgProtection: Math.min(maxProtection, Math.max(minProtection, avg)),
    maxProtection,
    reliability: percent(entry.reliability, 85),
  };
}

function toSpell(entry: Entry): SpellDef {
  const target = text(entry.target_type, 40);
  const effect = text(entry.effect_type, 40);
  const affectsMany = target === 'area' || target.startsWith('all_');
  const details = [
    ['Wirkung', entry.effect_value],
    ['Mana', entry.mana_cost],
    ['ab Stufe', entry.required_level],
  ]
    .filter(([, value]) => typeof value === 'number' && value > 0)
    .map(([label, value]) => `${label} ${value}`);
  return {
    id: createId('s'),
    name: text(entry.name, 120),
    range: text(entry.range, 60) || 'offen',
    target: affectsMany ? 'area' : 'person',
    plurality: affectsMany ? 'multiple' : 'single',
    effectType:
      effect === 'damage'
        ? 'damage'
        : effect === 'debuff' || effect === 'manipulation'
          ? 'manipulation'
          : 'utility',
    description: [text(entry.description, 600), details.length ? `(${details.join(', ')})` : '']
      .filter(Boolean)
      .join(' '),
  };
}

/**
 * Adds a ruleset in the RPX v1 JSON format to the current rules. Existing entries stay
 * untouched; an entry whose name is already taken is skipped.
 */
export function importRuleset(current: RuleAdapters, input: unknown): RulesetImport {
  if (!isRecord(input)) {
    throw new Error('Die Datei enthält kein Regelwerk.');
  }
  const rawArmors = entriesOf(input.armors);
  // v2 subtracts protection from damage. Taken literally, armour classes of 11 to 18
  // would make every wearer invulnerable. Light armour in such systems starts at 11.
  const values = rawArmors.map((a) => number(a.protection_max, 0, 0, 9999));
  const convertedArmorClass =
    values.some((v) => v > BASE_ARMOR_CLASS) &&
    values.every((v) => v >= BASE_ARMOR_CLASS || v <= 3);

  const attributes = isRecord(input.attributes) ? input.attributes.primary : undefined;
  const fields = (Array.isArray(attributes) ? attributes : [])
    .map((name) => text(name, 60))
    .filter(Boolean)
    .slice(0, MAX_ENTRIES)
    .map((name) => ({ id: createId('cf'), key: name, label: name, defaultValue: '10' }));

  let skipped = 0;
  const append = <T>(existing: T[], incoming: T[], nameOf: (item: T) => string): T[] => {
    const taken = new Set(existing.map((item) => nameOf(item).toLowerCase()));
    const fresh = incoming.filter((item) => {
      const key = nameOf(item).toLowerCase();
      if (taken.has(key)) {
        skipped++;
        return false;
      }
      taken.add(key);
      return true;
    });
    return [...existing, ...fresh];
  };

  const patch = {
    weapons: append(current.weapons, entriesOf(input.weapons).map(toWeapon), (w) => w.name),
    armors: append(
      current.armors,
      rawArmors.map((a) => toArmor(a, convertedArmorClass)),
      (a) => a.name
    ),
    spells: append(current.spells, entriesOf(input.spells).map(toSpell), (s) => s.name),
    customFields: append(current.customFields, fields, (f) => f.key),
  };
  const added = {
    weapons: patch.weapons.length - current.weapons.length,
    armors: patch.armors.length - current.armors.length,
    spells: patch.spells.length - current.spells.length,
    attributes: patch.customFields.length - current.customFields.length,
  };
  if (skipped === 0 && Object.values(added).every((n) => n === 0)) {
    throw new Error('Keine Waffen, Rüstungen, Zauber oder Attribute gefunden.');
  }
  return {
    name: text(input.ruleset_name, 120) || 'Regelwerk',
    patch,
    added,
    skipped,
    convertedArmorClass,
  };
}
