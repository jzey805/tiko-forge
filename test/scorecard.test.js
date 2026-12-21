// The AI report card: whose "done" held up, graded by the people who asked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reportCard, agentClaims, heldUp, notAnswered, cardLine } from '../src/lib/scorecard.js';
import * as F from '../src/lib/flow.js';

const claim = (by, refused = true) => ({ type: 'closed_in_jira', by, note: refused ? 'AI agent / automation tried to close it; Jira refused' : 'AI agent / automation' });
const yes = { type: 'requester_confirmed', by: 'Mia', note: 'portal' };
const no = { type: 'requester_reopened', by: 'Mia', note: 'still broken' };
const quiet = { type: 'closed_unconfirmed', by: 'tiko' };
const t = (...history) => ({ stage: 'dispatched', attempts: 1, triage: { team: 'it', urgency: 'routine' }, history });

test('report card: one row per agent, every "done" counted with the answer it got', () => {
  const { rows, total } = reportCard([
    t(claim('Request Resolver'), no, claim('Request Resolver'), yes), // wrong, then right: both count
    t(claim('Request Resolver', false), yes),
    t(claim('Automation for Jira')),
    t(claim('Automation for Jira'), quiet),
  ]);
  assert.deepEqual(rows[0], { name: 'Request Resolver', saidDone: 3, refused: 2, confirmed: 2, sentBack: 1, silent: 0, waiting: 0 });
  assert.deepEqual(rows[1], { name: 'Automation for Jira', saidDone: 2, refused: 2, confirmed: 0, sentBack: 0, silent: 1, waiting: 1 });
  assert.equal(total.saidDone, total.confirmed + total.sentBack + total.silent + total.waiting);
});

test('report card: people are never graded, and an answer to a person is not credited to an agent', () => {
  const person = { type: 'closed_in_jira', by: 'Lee', note: 'tried to close it; Jira refused' };
  assert.deepEqual(reportCard([t(person, no), t({ type: 'technician_fixed', by: 'Sam' }, yes)]).rows, []);
  const after = agentClaims(t(claim('Bot'), no, { type: 'technician_fixed', by: 'Sam' }, yes));
  assert.deepEqual(after.map((c) => c.outcome), ['sentBack']);
});

test('report card: silence is never a yes, and a late "not yet" replaces it', () => {
  assert.equal(agentClaims(t(claim('Bot'), quiet))[0].outcome, 'silent');
  assert.equal(agentClaims(t(claim('Bot'), quiet, no))[0].outcome, 'sentBack');
});

test('report card: the same agent pressing Done again while the requester is being asked is one claim', () => {
  assert.equal(agentClaims(t(claim('Bot', false), claim('Bot'))).length, 1);
});

test('report card: wording, with no percentage on a handful of answers', () => {
  const r = { confirmed: 3, sentBack: 1, waiting: 0, silent: 2 };
  assert.equal(heldUp(r), '3 of 4');
  assert.equal(heldUp({ confirmed: 13, sentBack: 7 }), '13 of 20 (65%)');
  assert.equal(heldUp({ confirmed: 0, sentBack: 0 }), 'No answers yet');
  assert.equal(notAnswered(r), '2 never answered');
  assert.equal(notAnswered({ waiting: 0, silent: 0 }), '—');
});

test('report card: the banner and tile use the same totals as the table', () => {
  const m = F.metrics([t(claim('Bot'), no, claim('Bot'), yes), t(claim('Rule'))]);
  assert.deepEqual([m.agentClosed, m.agentConfirmed, m.agentSentBack], [3, 1, 1]);
  assert.equal(m.reportCard.reduce((n, r) => n + r.saidDone, 0), m.agentClosed);
});

test('report card: one line for the Rovo agent, nothing when no agent has said done', () => {
  assert.equal(cardLine([]), '');
  assert.equal(cardLine(reportCard([t(claim('Bot'), no)]).rows), ' AI report card, graded by the people who asked: Bot said done 1×, held up 0 of 1.');
});
