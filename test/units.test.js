// Smaller pieces: the dashboard numbers, who closed a request, AI output parsing, places and languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../src/lib/flow.js';
import { parseTriageJson, extractLocation, detectLanguage } from '../src/lib/classify.js';
import { parseItems, tally } from '../src/lib/contract.js';
import { askRequester } from '../src/lib/messages.js';

const t = (over) => ({ stage: 'dispatched', attempts: 1, history: [], triage: { team: 'it', urgency: 'routine' }, ...over });

test('dashboard: confirmed-after-done can never pass 100%, even when requesters confirm before Done', () => {
  const tickets = [
    t({ stage: 'verified', history: [{ type: 'technician_fixed' }] }),
    t({ stage: 'verified' }), // the requester confirmed before anyone pressed Done
    t({ stage: 'awaiting_requester', history: [{ type: 'technician_fixed' }] }),
  ];
  const m = F.metrics(tickets);
  assert.equal(m.technicianSaidFixed, 2);
  assert.equal(m.confirmedByRequester, 2);
  assert.equal(m.verifiedRate, 50);
  assert.ok(m.verifiedRate <= 100);
});

test('dashboard: AI-agent closes are counted, and those the requester sent back are split out', () => {
  const m = F.metrics([
    t({ stage: 'verified', closedEarly: { kind: 'agent' } }),
    t({ stage: 'reopened', attempts: 2, closedEarly: { kind: 'agent', sentBack: true } }),
    t({ stage: 'dispatched', closedEarly: { kind: 'person' } }),
    t({ stage: 'not_request' }),
  ]);
  assert.deepEqual([m.agentClosed, m.agentConfirmed, m.agentSentBack, m.closedEarly, m.reported], [2, 1, 1, 3, 3]);
});

test('who closed it: any app account is an agent; the reporter is the requester; anyone else is a person', () => {
  const ticket = { reporterId: 'emp-1' };
  assert.equal(F.closerKind(ticket, { actorType: 'app', actorId: 'x' }), 'agent');
  assert.equal(F.closerKind(ticket, { actorId: 'emp-1' }), 'requester');
  assert.equal(F.closerKind(ticket, { actorId: 'lead-1' }), 'person');
});

test('AI triage output: unknown team and urgency fall back safely, confidence is clamped, prose around JSON is ignored', () => {
  const r = parseTriageJson('Sure! {"team":"marketing","urgency":"panic","confidence":7,"category":"x"} hope that helps');
  assert.deepEqual([r.team, r.urgency, r.confidence, r.source], ['general', 'routine', 1, 'llm']);
  assert.equal(parseTriageJson('no json here'), null);
  assert.equal(parseTriageJson('{broken'), null);
});

test('places and languages are picked out of one sentence', () => {
  assert.equal(extractLocation('The screen in meeting room 3 is off'), 'meeting room 3');
  assert.equal(extractLocation('Leak on level 2 near the lifts'), 'level 2');
  assert.equal(extractLocation('3楼靠窗那边空调太热了'), '3楼');
  assert.equal(detectLanguage('我想查一下年假'), 'zh');
  assert.equal(detectLanguage('VPN is down'), 'en');
});

test('contract results: pipe lines and loose "Warning:" lines both parse and tally', () => {
  const items = parseItems('ok | Parties named | both full names\nWarning: Amounts match. 40,000 vs 45,000\nmissing | Confidentiality | none found');
  assert.deepEqual(tally(items), { ok: 1, warn: 1, missing: 1 });
  assert.equal(items[1].check, 'Amounts match');
});

test('the requester is asked in their own language, and the attempt number is shown after a send-back', () => {
  assert.match(askRequester({ key: 'XL-5', assigneeName: 'Ana', attempt: 2, language: 'en' }), /Ana says XL-5 is done \(attempt 2\)/);
  assert.match(askRequester({ key: 'XL-6', attempt: 1, language: 'zh' }), /真的好了吗/);
});

test('dashboard: the confirmed card agrees with the banner and counts early confirmations apart', async () => {
  const { confirmedSub } = await import('../src/frontend/confirmed.js');
  const tickets = [
    t({ stage: 'verified', history: [{ type: 'technician_fixed' }] }),
    t({ stage: 'verified' }), // confirmed before anyone pressed Done
    t({ stage: 'awaiting_requester', history: [{ type: 'technician_fixed' }] }),
  ];
  const m = F.metrics(tickets);
  assert.equal(m.doneThenConfirmed, 1); // the card's big number, same as the banner's "confirmed 1 of them"
  assert.equal(confirmedSub(m), 'of 2 marked done (50%) · 1 more confirmed before done');
  assert.equal(confirmedSub(F.metrics([tickets[0]])), 'of 1 marked done (100%)');
  assert.equal(confirmedSub(F.metrics([])), null);
});
