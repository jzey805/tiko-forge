import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trail, waited } from '../src/lib/trail.js';

const H = (at, type, by, note = null) => ({ at, type, by, note });

test('trail: a process shows who did each step and when, and who has it now and for how long', () => {
  const t = {
    key: 'HELP-70', stage: 'dispatched', createdAt: '2026-12-14T01:00:00Z', reporterName: 'Ava',
    steps: [
      { id: 's1', title: 'Legal reads it', owner: 'team', team: 'legal', assignee: { displayName: 'Lee' }, status: 'confirmed', openedAt: '2026-12-14T01:00:00Z' },
      { id: 's2', title: 'Finance approves', owner: 'person', assignee: { displayName: 'Ana' }, status: 'open', openedAt: '2026-12-14T02:10:00Z' },
      { id: 's3', title: 'Ava signs', owner: 'requester', status: 'waiting', openedAt: null },
    ],
    history: [
      H('2026-12-14T01:00:00Z', 'reported', 'Ava', 'Please check this contract'),
      H('2026-12-14T01:00:05Z', 'triaged', 'tiko', 'Process: Supplier contract'),
      H('2026-12-14T02:10:00Z', 'step_done', 'Lee', 'Legal reads it'),
      H('2026-12-14T02:10:01Z', 'handed_off', 'tiko', 'Finance approves → Ana'),
    ],
  };
  const tr = trail(t, new Date('2026-12-14T05:22:00Z'), { viewerIsRequester: true });
  assert.equal(tr.reference, 'HELP-70');
  assert.deepEqual(tr.rows.map((r) => `${r.who} · ${r.what}`), ['You · Raised it', 'Lee · Done: Legal reads it', 'Tiko · Passed on: Finance approves → Ana']);
  assert.deepEqual(tr.waiting, [{ who: 'Ana', what: 'Finance approves', since: '2026-12-14T02:10:00Z', waited: '3 h 12 min' }]);
});

test('trail: a plain request waits on the person who asked once it is said to be done, and on nobody once confirmed', () => {
  const t = { key: 'HELP-71', stage: 'awaiting_requester', createdAt: '2026-12-14T01:00:00Z', fixedAt: '2026-12-14T03:00:00Z', reporterName: 'Ben', technician: { displayName: 'Kai' }, history: [H('2026-12-14T03:00:00Z', 'technician_fixed', 'Kai')] };
  assert.deepEqual(trail(t, new Date('2026-12-14T03:45:00Z')).waiting.map((w) => `${w.who} ${w.what} ${w.waited}`), ['Ben to confirm 45 min']);
  assert.deepEqual(trail({ ...t, stage: 'verified' }).waiting, []);
  assert.equal(waited(3 * 86400000 + 2 * 3600000), '3 days 2 h');
});
