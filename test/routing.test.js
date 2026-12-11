// Routing on 200 labelled requests written by a separate writer who never saw the rules (tools/routing.mjs).
// These floors stop a rule change from quietly making routing worse. Numbers: docs/CLAIMS.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { score, SETS } from '../tools/routing.mjs';
import { classifyByRules } from '../src/lib/classify.js';

const load = (file) => JSON.parse(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
const [set1, set2] = Object.values(SETS).map(load);

test('each labelled set has 100 requests, 20 per team, with emergencies in it', () => {
  for (const set of [set1, set2]) {
    assert.equal(set.length, 100);
    for (const team of ['it', 'hr', 'finance', 'legal', 'facilities']) assert.equal(set.filter((r) => r.team === team).length, 20, team);
    assert.ok(set.some((r) => r.urgency === 'emergency'));
  }
});

test('set 1 (used to improve the rules): at least 94 of 100 to the right team', () => {
  assert.ok(score(set1).rightTeam >= 94, `${score(set1).rightTeam}`);
});

test('set 2 (held out): at least 69 of 100 to the right team, as first measured', () => {
  assert.ok(score(set2).rightTeam >= 69, `${score(set2).rightTeam}`);
});

test('no emergency in either set is missed', () => {
  assert.equal(score(set1).emergencyMissed, 0);
  assert.equal(score(set2).emergencyMissed, 0);
});

test('emergencies are not raised by words that only contain a danger word', () => {
  for (const text of ['Necesito que me reembolsen los gastos del viaje a Madrid', 'Wir brauchen eine Geheimhaltungsvereinbarung', 'fire exit on ground floor blocked by boxes', 'smoke alarm battery beeping in the kitchen', 'Vegas offsite budget']) {
    assert.notEqual(classifyByRules(text).urgency, 'emergency', text);
  }
});

test('emergencies in other languages and plain words are caught', () => {
  for (const text of ['de la fumée sort de la prise', 'hay una persona atrapada en el ascensor', 'colleague fell down the stairs and is bleeding', 'someone slipped by reception and is hurt', 'water pouring through the ceiling', 'strong smell of gas near the cafe', '茶水间冒烟了']) {
    assert.equal(classifyByRules(text).urgency, 'emergency', text);
  }
});
