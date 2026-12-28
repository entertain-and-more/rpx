import test from 'node:test';
import assert from 'node:assert/strict';
import { applyStateAction } from './engine.ts';
import { GENERIC_FANTASY, importRuleset } from './rulesets.ts';
import { createSeedState } from './seed.ts';

test('the bundled fantasy ruleset is added without touching existing rules', () => {
  const state = createSeedState();
  const result = importRuleset(state.rules, GENERIC_FANTASY);
  assert.deepEqual(result.added, { weapons: 10, armors: 5, spells: 10, attributes: 6 });
  assert.equal(result.convertedArmorClass, false);
  assert.deepEqual(result.patch.weapons.slice(0, state.rules.weapons.length), state.rules.weapons);

  const next = applyStateAction(state, { type: 'rules.update', patch: result.patch });
  const dagger = next.rules.weapons.find((w) => w.name === 'Dolch')!;
  assert.deepEqual([dagger.accuracy, dagger.minDamage, dagger.maxDamage], [90, 1, 4]);
  assert.equal(next.rules.survivalEnabled, state.rules.survivalEnabled);

  const again = importRuleset(next.rules, GENERIC_FANTASY);
  assert.deepEqual(again.added, { weapons: 0, armors: 0, spells: 0, attributes: 0 });
  assert.equal(again.skipped, 31);
});

test('armour classes become protection, so plate does not make its wearer invulnerable', () => {
  const { rules } = createSeedState();
  const ruleset = {
    armors: {
      plate: { name: 'Platte', protection_min: 18, protection_max: 18, protection_avg: 18, reliability: 0.8 },
      none: { name: 'Ungerüstet', protection_min: 10, protection_max: 10, protection_avg: 10, reliability: 1 },
      shield: { name: 'Schild', protection_min: 2, protection_max: 2, protection_avg: 2, reliability: 0.95 },
    },
  };
  const { patch, convertedArmorClass } = importRuleset(rules, ruleset);
  assert.equal(convertedArmorClass, true);
  assert.equal(patch.armors.find((a) => a.name === 'Platte')!.maxProtection, 8);
  assert.equal(patch.armors.find((a) => a.name === 'Schild')!.maxProtection, 2);
  assert.equal(patch.armors.find((a) => a.name === 'Ungerüstet')!.maxProtection, 0);
});

test('broken ruleset files are rejected or reduced to usable values', () => {
  const { rules } = createSeedState();
  for (const bad of [null, 'x', [], {}, { weapons: { a: { damage_min: 1 } } }]) {
    assert.throws(() => importRuleset(rules, bad));
  }
  const { patch } = importRuleset(rules, {
    weapons: [{ name: 'Kaputt', damage_min: 9, damage_max: -5, accuracy: 'viel', damage_avg: NaN }],
  });
  const weapon = patch.weapons.at(-1)!;
  assert.deepEqual(
    [weapon.accuracy, weapon.minDamage, weapon.avgDamage, weapon.maxDamage],
    [80, 9, 9, 9]
  );
});
