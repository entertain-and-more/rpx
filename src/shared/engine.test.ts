import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyStateAction,
  buildDeltaContext,
  calculateMapDistanceKm,
  calculateTravelPlan,
  computeDayPhase,
  countUnanalyzedTranscript,
  filterStateForViewer,
  formatDirectSpeech,
  isInterjectionAllowed,
  repairSubMaps,
  rollDice,
  sanitizeWidgetContent,
  sortMissions,
} from './engine.ts';
import { createSeedState } from './seed.ts';
import type { SessionState, SubMap } from './types.ts';
import { parseSafeJsonText } from '../utils/api.ts';
import { hashPin, issuePlayerToken, verifyPinHash, verifyPlayerToken } from '../../server/auth.ts';
import { PythonRunnerDisabledError, runSandboxedPython } from '../../server/pythonRunner.ts';

test('formatDirectSpeech selects contextual German verb and capitalizes quote', () => {
  const scared = formatDirectSpeech('"ich habe angst"', 'ruin');
  assert.equal(scared.directSpeechVerb, 'flüstert');
  assert.equal(scared.directSpeechQuote, 'Ich habe angst');
  assert.equal(scared.text, 'flüstert: „Ich habe angst“');

  const question = formatDirectSpeech('"wer ist da?"', 'tavern');
  assert.equal(question.directSpeechVerb, 'fragt');
  assert.equal(question.directSpeechQuote, 'Wer ist da?');

  const plainAction = formatDirectSpeech('Sie zieht den Umhang enger.', 'tavern');
  assert.equal(plainAction.directSpeechVerb, undefined);
  assert.equal(plainAction.text, 'Sie zieht den Umhang enger.');
});

test('rollDice computes deterministic totals and threshold evaluation', () => {
  const fixedRng = () => 0.5; // floor(0.5 * 20) + 1 = 11
  const res = rollDice('2W20+3', 'Karin Voss', { threshold: 25, rng: fixedRng });
  assert.deepEqual(res.rolls, [11, 11]);
  assert.equal(res.modifier, 3);
  assert.equal(res.total, 25);
  assert.equal(res.success, true);

  const fail = rollDice('1d20', 'Torben', { threshold: 15, rng: fixedRng });
  assert.equal(fail.total, 11);
  assert.equal(fail.success, false);
});

test('unique item transfers atomically without duplication', () => {
  const state = createSeedState();
  const initialCount = state.uniqueItems.length;

  const moved = applyStateAction(state, {
    type: 'item.transferUnique',
    itemId: 'item_logbook',
    ownerType: 'character',
    ownerId: 'char_karin',
  });

  assert.equal(moved.uniqueItems.length, initialCount);
  const logbook = moved.uniqueItems.find((i) => i.id === 'item_logbook');
  assert.ok(logbook);
  assert.equal(logbook.ownerType, 'character');
  assert.equal(logbook.ownerId, 'char_karin');
});

test('entering location fires firstEnter once and falls back when interior missing', () => {
  const state = createSeedState();
  const afterFirst = applyStateAction(state, {
    type: 'location.enter',
    locationId: 'loc_watchtower',
    targetView: 'interior',
  });

  assert.equal(afterFirst.stage.activeLocationId, 'loc_watchtower');
  assert.equal(afterFirst.stage.viewLevel, 'exterior');
  assert.equal(afterFirst.stage.lightEffect, 'storm');
  assert.ok(afterFirst.chat.some((m) => m.text.includes('keine eigene Innenansicht')));
  assert.ok(afterFirst.chat.some((m) => m.text.includes('[Trigger · Erstes Betreten]')));

  const firstTriggerCount = afterFirst.chat.filter((m) =>
    m.text.includes('[Trigger · Erstes Betreten]')
  ).length;
  assert.equal(firstTriggerCount, 1);

  const afterSecond = applyStateAction(afterFirst, {
    type: 'location.enter',
    locationId: 'loc_watchtower',
    targetView: 'exterior',
  });
  const secondTriggerCount = afterSecond.chat.filter((m) =>
    m.text.includes('[Trigger · Erstes Betreten]')
  ).length;
  assert.equal(secondTriggerCount, 1);
});

test('turn management advances rounds and tracks player action count', () => {
  let state = createSeedState();
  state = applyStateAction(state, { type: 'turn.toggle', enabled: true });
  assert.equal(state.turns.enabled, true);
  assert.equal(state.turns.round, 1);
  assert.equal(state.turns.currentIndex, 0);

  state = applyStateAction(state, {
    type: 'chat.post',
    speaker: 'Karin Voss',
    role: 'player',
    text: 'Ich spähe aus dem Fenster.',
  });
  assert.equal(state.turns.actionsUsed, 1);

  state = applyStateAction(state, { type: 'turn.next' });
  assert.equal(state.turns.currentIndex, 1);
  assert.equal(state.turns.actionsUsed, 0);

  state = applyStateAction(state, { type: 'turn.next' });
  assert.equal(state.turns.currentIndex, 0);
  assert.equal(state.turns.round, 2);
});

test('poll voting is idempotent per voter and missions sort active first', () => {
  let state = createSeedState();
  state = applyStateAction(state, {
    type: 'poll.vote',
    pollId: 'poll_starter',
    voterId: 'char_karin',
    optionId: 'opt_1',
  });
  state = applyStateAction(state, {
    type: 'poll.vote',
    pollId: 'poll_starter',
    voterId: 'char_karin',
    optionId: 'opt_2',
  });
  const poll = state.polls.find((p) => p.id === 'poll_starter');
  assert.equal(poll?.votes['char_karin'], 'opt_2');
  assert.equal(Object.keys(poll?.votes ?? {}).length, 1);

  const sorted = sortMissions(state.missions);
  assert.equal(sorted[0].status, 'active');
  assert.equal(sorted[sorted.length - 1].status, 'completed');
});

test('delta context reduces token footprint and widget sanitizer blocks unsafe URLs', () => {
  const state = createSeedState();
  const delta = buildDeltaContext(state);
  assert.ok(delta.estimatedTokens < delta.fullHistoryTokens);
  assert.ok(delta.savedPercent > 40);

  assert.throws(() => sanitizeWidgetContent('image', 'javascript:alert(1)'));
  const safeHtml = sanitizeWidgetContent('html', '<a href="javascript:evil()">x</a>');
  assert.ok(!safeHtml.toLowerCase().includes('javascript:'));
});

test('transcript actions track Chronist analysis, AI decisions, and delta context', () => {
  let state = createSeedState();
  state = applyStateAction(state, {
    type: 'transcript.append',
    entry: {
      id: 'tr_1',
      text: 'Hauptmann Marek, hast du den Schlüssel noch bei dir?',
      source: 'mic',
      timestamp: '2026-12-03T20:00:00.000Z',
      analyzedByChronist: false,
    },
  });
  assert.equal(state.transcript.length, 1);
  assert.equal(countUnanalyzedTranscript(state.transcript), 1);

  const delta = buildDeltaContext(state);
  assert.ok(delta.briefingText.includes('Aktuelles Tisch-Transkript'));
  assert.ok(delta.briefingText.includes('Hauptmann Marek'));

  state = applyStateAction(state, {
    type: 'transcript.updateDecision',
    entryId: 'tr_1',
    aiDecision: 'npc',
    aiReason: 'Spieler spricht Hauptmann Marek direkt an.',
    markInterjected: true,
  });
  assert.equal(state.transcript[0].aiDecision, 'npc');
  assert.ok(state.agents.lastInterjectionAt);

  state = applyStateAction(state, { type: 'transcript.markAnalyzed', entryIds: ['tr_1'] });
  assert.equal(countUnanalyzedTranscript(state.transcript), 0);

  state = applyStateAction(state, { type: 'transcript.clear' });
  assert.equal(state.transcript.length, 0);
});

test('isInterjectionAllowed enforces off mode and cooldown window', () => {
  const state = createSeedState();
  const baseAgents = { ...state.agents, interjectionMode: 'role-fit' as const, interjectionCooldownSec: 15 };
  const now = Date.parse('2026-12-03T20:01:00.000Z');

  assert.equal(isInterjectionAllowed(baseAgents, now).allowed, true);
  assert.equal(isInterjectionAllowed({ ...baseAgents, interjectionMode: 'off' }, now).allowed, false);

  const duringCooldown = isInterjectionAllowed(
    { ...baseAgents, lastInterjectionAt: '2026-12-03T20:00:52.000Z' },
    now
  );
  assert.equal(duringCooldown.allowed, false);
  assert.ok(duringCooldown.reason?.includes('7s'));

  const afterCooldown = isInterjectionAllowed(
    { ...baseAgents, lastInterjectionAt: '2026-12-03T20:00:40.000Z' },
    now
  );
  assert.equal(afterCooldown.allowed, true);
});

test('parseSafeJsonText handles HTML responses without throwing raw JSON syntax errors', () => {
  const htmlRes = parseSafeJsonText('<!doctype html><html><body>SPA</body></html>', 200, 'text/html');
  assert.equal(htmlRes.ok, false);
  assert.equal(htmlRes.data, null);
  assert.ok(htmlRes.error && !htmlRes.error.includes('Unexpected token'));

  const okRes = parseSafeJsonText<{ ok: boolean }>('{"ok":true}', 200, 'application/json');
  assert.equal(okRes.ok, true);
  assert.equal(okRes.data?.ok, true);
});

test('sim.advanceTime updates clock, dayPhase, and survival stats with HP exhaustion penalty', () => {
  let state = createSeedState();
  state = applyStateAction(state, {
    type: 'rules.update',
    patch: { survivalEnabled: true, hungerThirstImpactsHp: true },
  });
  state = applyStateAction(state, {
    type: 'character.patch',
    characterId: 'char_karin',
    needsPatch: { thirst: 80, hp: 26 },
  });

  // Start time is "Tag 1, 19:40" -> +360 min (6h) = "Tag 2, 01:40" (night)
  const after = applyStateAction(state, { type: 'sim.advanceTime', minutes: 360, rollEvents: false });
  assert.equal(after.world.inGameTime, 'Tag 2, 01:40');
  assert.equal(after.stage.dayPhase, 'night');
  assert.equal(computeDayPhase(12, 24, 13), 'day');

  const karin = after.characters.find((c) => c.id === 'char_karin')!;
  assert.equal(karin.needs.thirst, 100);
  assert.ok(karin.needs.hunger > 25);
  assert.ok(karin.needs.energy < 82);
  assert.ok(karin.needs.hp < 26);
});

test('sim.resolveCombat computes deterministic hit, unique combatBonus, and armor mitigation', () => {
  const state = createSeedState();
  // Torben owns Nebelbrecher-Phiole (combatBonus = +1)
  const seq = [0.2, 0.5, 0.2, 0.5]; // hitRoll=21 <= 85, dmg=8 (+1 bonus = 9), armorRoll=21 <= 90, prot=3 -> final=6
  let idx = 0;
  const rng = () => seq[idx++ % seq.length];

  const initialHp = state.characters.find((c) => c.id === 'char_marek')!.needs.hp;
  const after = applyStateAction(
    state,
    {
      type: 'sim.resolveCombat',
      attackerId: 'char_torben',
      defenderId: 'char_marek',
      weaponId: 'w_1',
      armorId: 'a_1',
    },
    rng
  );
  const nextHp = after.characters.find((c) => c.id === 'char_marek')!.needs.hp;
  assert.equal(initialHp - nextHp, 6);
  assert.ok(after.chat[after.chat.length - 1].text.includes('[Kampf]'));
  assert.equal(after.stage.lastDiceRoll?.success, true);
});

test('calculateTravelPlan and typical item CRUD work deterministically', () => {
  const state = createSeedState();
  const dist = calculateMapDistanceKm(state.locations[0], state.locations[1], state.rules.mapScaleKmPerCm);
  assert.ok(dist > 10);

  const plan = calculateTravelPlan({
    distanceKm: 24,
    vehicle: state.rules.vehicles[0],
    road: state.rules.roads[0],
    wearSimulation: true,
    speedMode: 'avg',
  });
  assert.ok(plan.effectiveSpeedKmh < state.rules.vehicles[0].avgSpeedKmh);
  assert.ok(plan.durationMinutes > 60);

  let next = applyStateAction(state, {
    type: 'item.updateTypicalQty',
    itemId: 'typ_1',
    delta: -5,
  });
  assert.equal(next.typicalItems.find((t) => t.id === 'typ_1')?.quantity, 7);

  next = applyStateAction(next, { type: 'item.deleteTypical', itemId: 'typ_1' });
  assert.equal(next.typicalItems.some((t) => t.id === 'typ_1'), false);
});

test('scrypt PIN hashing and in-memory player Bearer tokens verify securely', () => {
  const rec = hashPin('4829');
  assert.equal(verifyPinHash('4829', { ...rec, updatedAt: '' }), true);
  assert.equal(verifyPinHash('0000', { ...rec, updatedAt: '' }), false);

  const token = issuePlayerToken('char_karin');
  assert.equal(verifyPlayerToken(token, 'char_karin'), true);
  assert.equal(verifyPlayerToken(token, 'char_torben'), false);
});

test('Python runner stays disabled by default and blocks unsafe imports when opted in', async () => {
  const state = createSeedState();
  const prevFlag = process.env.RPX_ENABLE_PYTHON_RUNNER;
  delete process.env.RPX_ENABLE_PYTHON_RUNNER;
  try {
    await assert.rejects(
      () => runSandboxedPython('OUTPUT_SVG = "<svg></svg>"', state),
      (err: unknown) => err instanceof PythonRunnerDisabledError
    );

    process.env.RPX_ENABLE_PYTHON_RUNNER = '1';
    const okRes = await runSandboxedPython(
      `name = SESSION["world"]["name"]\nOUTPUT_SVG = f'<svg viewBox="0 0 200 60"><text x="10" y="30">{name}</text></svg>'`,
      state
    );
    assert.equal(okRes.ok, true);
    assert.equal(okRes.kind, 'svg');
    assert.ok(okRes.content.includes('Nebelmark'));

    await assert.rejects(() => runSandboxedPython('import os\nprint(os.listdir("."))', state), /nicht erlaubt/i);
    await assert.rejects(() => runSandboxedPython('print((1).__class__.__mro__)', state), /nicht erlaubt/i);
  } finally {
    if (prevFlag === undefined) {
      delete process.env.RPX_ENABLE_PYTHON_RUNNER;
    } else {
      process.env.RPX_ENABLE_PYTHON_RUNNER = prevFlag;
    }
  }
});

test('filterStateForViewer isolates private whispers for GM, authenticated players, and stage', () => {
  let state = createSeedState();
  state = applyStateAction(state, {
    type: 'chat.post',
    speaker: 'Spielleiter',
    role: 'gm',
    text: 'Öffentliche Ansage im Hafen.',
  });
  state = applyStateAction(state, {
    type: 'chat.post',
    speaker: 'Karin Voss',
    role: 'whisper',
    targetRecipient: 'Spielleiter',
    text: 'Karin Flüstern geheim',
  });
  state = applyStateAction(state, {
    type: 'chat.post',
    speaker: 'Spielleiter',
    role: 'whisper',
    targetRecipient: 'char_torben',
    isPrivate: true,
    text: 'GM Flüstern an Torben',
  });

  // role='whisper' must normalize isPrivate=true
  assert.equal(state.chat.find((m) => m.text.includes('Karin Flüstern'))?.isPrivate, true);

  const gmView = filterStateForViewer(state, { role: 'gm' });
  assert.equal(gmView.chat.some((m) => m.text.includes('Öffentliche Ansage')), true);
  assert.equal(gmView.chat.some((m) => m.text.includes('Karin Flüstern geheim')), true);
  assert.equal(gmView.chat.some((m) => m.text.includes('GM Flüstern an Torben')), true);

  const stageView = filterStateForViewer(state, { role: 'stage' });
  assert.equal(stageView.chat.some((m) => m.text.includes('Öffentliche Ansage')), true);
  assert.equal(stageView.chat.some((m) => m.text.includes('Karin Flüstern')), false);
  assert.equal(stageView.chat.some((m) => m.text.includes('GM Flüstern')), false);

  const karinView = filterStateForViewer(state, { role: 'player', characterId: 'char_karin' });
  assert.equal(karinView.chat.some((m) => m.text.includes('Öffentliche Ansage')), true);
  assert.equal(karinView.chat.some((m) => m.text.includes('Karin Flüstern geheim')), true);
  assert.equal(karinView.chat.some((m) => m.text.includes('GM Flüstern an Torben')), false);

  const torbenView = filterStateForViewer(state, { role: 'player', characterId: 'char_torben' });
  assert.equal(torbenView.chat.some((m) => m.text.includes('Öffentliche Ansage')), true);
  assert.equal(torbenView.chat.some((m) => m.text.includes('GM Flüstern an Torben')), true);
  assert.equal(torbenView.chat.some((m) => m.text.includes('Karin Flüstern geheim')), false);

  // Private whispers stay excluded from delta briefings too
  const delta = buildDeltaContext(state, { sinceIndex: 0 });
  assert.equal(delta.briefingText.includes('Karin Flüstern'), false);
  assert.equal(delta.briefingText.includes('GM Flüstern'), false);
});

test('filterStateForViewer authorizes whispers strictly by unique characterId even when display names collide', () => {
  const base = createSeedState();
  const baseChar = base.characters[0];
  let state: SessionState = {
    ...base,
    characters: [
      { ...baseChar, id: 'char_aldric_1', name: 'Aldric', playerName: 'Spieler 1' },
      { ...baseChar, id: 'char_aldric_2', name: 'Aldric', playerName: 'Spieler 2' },
    ],
  };

  state = applyStateAction(state, {
    type: 'chat.post',
    speaker: 'Spielleiter',
    role: 'whisper',
    recipientCharacterId: 'char_aldric_1',
    targetRecipient: 'Aldric',
    isPrivate: true,
    text: 'Geheimnis nur fuer Aldric Eins',
  });
  state = applyStateAction(state, {
    type: 'chat.post',
    speaker: 'Aldric',
    role: 'whisper',
    senderCharacterId: 'char_aldric_1',
    targetRecipient: 'Spielleiter',
    isPrivate: true,
    text: 'Antwort von Aldric Eins',
  });
  // Ambiguous display name without recipientCharacterId must fail closed for both Aldrics
  state = applyStateAction(state, {
    type: 'chat.post',
    speaker: 'Spielleiter',
    role: 'whisper',
    targetRecipient: 'Aldric',
    isPrivate: true,
    text: 'Unaufgeloeste Nachricht ohne ID',
  });

  const gmChat = filterStateForViewer(state, { role: 'gm' }).chat.map((m) => m.text).join('\n');
  assert.ok(gmChat.includes('Geheimnis nur fuer Aldric Eins'));
  assert.ok(gmChat.includes('Antwort von Aldric Eins'));
  assert.ok(gmChat.includes('Unaufgeloeste Nachricht ohne ID'));

  const aldric1Chat = filterStateForViewer(state, {
    role: 'player',
    characterId: 'char_aldric_1',
  }).chat.map((m) => m.text).join('\n');
  assert.ok(aldric1Chat.includes('Geheimnis nur fuer Aldric Eins'));
  assert.ok(aldric1Chat.includes('Antwort von Aldric Eins'));
  assert.equal(aldric1Chat.includes('Unaufgeloeste Nachricht ohne ID'), false);

  const aldric2Chat = filterStateForViewer(state, {
    role: 'player',
    characterId: 'char_aldric_2',
  }).chat.map((m) => m.text).join('\n');
  assert.equal(aldric2Chat.includes('Geheimnis nur fuer Aldric Eins'), false);
  assert.equal(aldric2Chat.includes('Antwort von Aldric Eins'), false);
  assert.equal(aldric2Chat.includes('Unaufgeloeste Nachricht ohne ID'), false);
});

test('sub maps keep places and tokens in step and stay hidden from players until shown', () => {
  let state = createSeedState();
  const act = (action: Parameters<typeof applyStateAction>[1]) => {
    state = applyStateAction(state, action);
  };
  const place = { ...state.locations[0], id: 'loc_crypt', name: 'Krypta', mapId: 'map_crypt' };
  act({ type: 'map.save', map: { id: 'map_crypt', name: 'Verlies', image: 'data:image/png;base64,AA==' } });
  for (const image of ['https://example.org/karte.png', 'javascript:alert(1)', '']) {
    act({ type: 'map.save', map: { id: 'map_foreign', name: 'Fremd', image } });
  }
  assert.deepEqual(state.world.subMaps?.map((m) => m.id), ['map_crypt']);
  act({ type: 'location.add', location: place });
  act({ type: 'character.moveOnMap', characterId: 'char_karin', x: 40, y: 40, mapId: 'map_crypt' });
  const karin = () => state.characters.find((c) => c.id === 'char_karin')!;
  assert.equal(karin().mapId, 'map_crypt');

  const publicView = () => filterStateForViewer(state, { role: 'stage' });
  act({ type: 'stage.showMap' });
  assert.deepEqual(publicView().world.subMaps, []);
  assert.ok(!JSON.stringify(publicView()).includes('map_crypt'), 'no trace of the hidden map');
  assert.equal(publicView().characters.find((c) => c.id === 'char_karin')!.mapX, undefined);
  assert.ok(!publicView().locations.some((l) => l.id === 'loc_crypt'));

  act({ type: 'stage.showMap', mapId: 'map_crypt' });
  assert.equal(publicView().world.subMaps?.length, 1);
  assert.ok(publicView().locations.some((l) => l.id === 'loc_crypt'));

  // Leaving a place leads back to the map it lies on
  act({ type: 'stage.showMap' });
  act({ type: 'location.enter', locationId: 'loc_crypt', targetView: 'exterior' });
  assert.ok(publicView().locations.some((l) => l.id === 'loc_crypt'), 'the current place is public');
  act({ type: 'stage.showMap' });
  assert.ok(!JSON.stringify(publicView()).includes('map_crypt'));
  assert.ok(publicView().locations.find((l) => l.id === 'loc_crypt')!.mapId, 'not a place of the world map');
  act({ type: 'location.leave', locationId: 'loc_crypt' });
  assert.equal(state.stage.activeMapId, 'map_crypt');

  // A plain move keeps the map, an unknown map falls back to the world map
  act({ type: 'character.moveOnMap', characterId: 'char_karin', x: 41, y: 40 });
  assert.equal(karin().mapId, 'map_crypt');
  act({ type: 'world.update', patch: { name: 'Neu', subMaps: [] } });
  assert.equal(state.world.subMaps?.length, 1);

  // Places on an unknown map would be invisible, so they go to the world map
  act({ type: 'location.update', locationId: 'loc_crypt', patch: { mapId: 'map_gone' } });
  assert.equal(state.locations.find((l) => l.id === 'loc_crypt')!.mapId, undefined);
  act({ type: 'location.update', locationId: 'loc_crypt', patch: { mapId: 'map_crypt' } });

  const damaged = (subMaps: unknown) =>
    repairSubMaps({ ...state, world: { ...state.world, subMaps: subMaps as SubMap[] } });
  for (const subMaps of [{}, 'x', [null, { id: 'map_crypt', name: 'Ohne Bild' }]]) {
    const repaired = damaged(subMaps);
    assert.ok(!repaired.world.subMaps?.length);
    assert.equal(repaired.locations.find((l) => l.id === 'loc_crypt')!.mapId, undefined);
    assert.equal(repaired.stage.activeMapId, undefined);
  }

  act({ type: 'map.delete', mapId: 'map_crypt' });
  assert.equal(state.stage.activeMapId, undefined);
  assert.equal(state.locations.find((l) => l.id === 'loc_crypt')!.mapId, undefined);
  assert.equal(karin().mapX, undefined);
  act({ type: 'character.moveOnMap', characterId: 'char_karin', x: 41, y: 40, mapId: 'map_crypt' });
  assert.equal(karin().mapId, undefined);
});
