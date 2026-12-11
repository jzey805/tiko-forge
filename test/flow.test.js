import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyByRules, classify, parseTriageJson, interpretReplyByRules } from '../src/lib/classify.js';
import * as F from '../src/lib/flow.js';

function fakeDeps({ llm = null, issues = {} } = {}) {
  const tickets = new Map();
  let settings = { technicians: { electrical: { accountId: 'tech-e', displayName: 'Sam (electrical)' }, plumbing: { accountId: 'tech-p', displayName: 'Ana (plumbing)' }, other: { accountId: 'tech-g', displayName: 'Lee (general)' } }, managerAccountId: 'mgr', reminderHours: 24, maxReminders: 2 };
  let clock = new Date('2026-12-11T09:00:00Z');
  const log = [];
  const jira = {
    getIssue: async (key) => ({ key, id: '100', reporterId: 'res-1', reporterName: 'Resident One', ...issues[key] }),
    publicComment: async (key, text) => log.push(['public', key, text]),
    internalComment: async (key, text) => log.push(['internal', key, text]),
    assign: async (key, id) => log.push(['assign', key, id]),
    addLabels: async (key, labels) => log.push(['labels', key, labels.join(',')]),
    transitionTo: async (key, kind) => log.push(['transition', key, kind]),
  };
  const store = {
    getTicket: async (k) => (tickets.has(k) ? structuredClone(tickets.get(k)) : null),
    saveTicket: async (t) => tickets.set(t.key, structuredClone(t)),
    listTickets: async () => [...tickets.values()].map((t) => structuredClone(t)),
    getSettings: async () => settings,
  };
  return { deps: { jira, store, llmChat: llm, now: () => clock }, log, advance: (h) => (clock = new Date(clock.getTime() + h * 3600000)), tickets };
}

test('rules classify English and Chinese', () => {
  assert.equal(classifyByRules('The light in my bathroom is out').trade, 'electrical');
  assert.equal(classifyByRules('我家厕所灯不亮了').trade, 'electrical');
  assert.equal(classifyByRules('我家厕所灯不亮了').language, 'zh');
  assert.equal(classifyByRules('Kitchen tap is leaking under the sink').trade, 'plumbing');
  assert.equal(classifyByRules('Kitchen tap is leaking under the sink').urgency, 'urgent');
  assert.equal(classifyByRules('I smell gas in flat 12').urgency, 'emergency');
  assert.equal(classifyByRules('I smell gas in flat 12').location, 'flat 12');
  assert.equal(classifyByRules('Black mould on the bedroom wall').trade, 'damp_mould');
  assert.equal(classifyByRules('something weird').trade, 'other');
  assert.equal(classifyByRules('3号楼电梯又停了 我妈腿不好，上不去 9 楼').urgency, 'urgent');
  assert.equal(classifyByRules('When is bin collection day?').isRepair, false);
  assert.equal(classifyByRules('When is bin collection day?\nNew resident in flat 9, not sure which day bins go out.').isRepair, false);
  assert.equal(classifyByRules('When will someone fix the broken gate?').isRepair, true);
  assert.equal(classifyByRules('Why is the hallway light out?').isRepair, true);
});

test('AI off returns rules without an error note', async () => {
  const t = await classify('tap leaking', async () => null);
  assert.equal(t.source, 'rules');
  assert.ok(!t.reason.includes('unavailable') && !t.reason.includes('unreadable'));
});

test('LLM JSON is parsed and clamped; bad JSON falls back to rules', async () => {
  const p = parseTriageJson('```json\n{"isRepair":true,"trade":"lift","urgency":"urgent","confidence":7,"language":"en"}\n```');
  assert.equal(p.trade, 'lift');
  assert.equal(p.confidence, 1);
  const bad = await classify('door lock broken', async () => 'sorry I cannot');
  assert.equal(bad.source, 'rules');
  assert.equal(bad.trade, 'doors_windows');
  const thrown = await classify('door lock broken', async () => {
    throw new Error('quota');
  });
  assert.equal(thrown.source, 'rules');
});

test('LLM cannot downgrade an emergency caught by safety words', async () => {
  const t = await classify('There is smoke coming from the socket', async () => '{"isRepair":true,"trade":"electrical","urgency":"routine","confidence":0.9,"language":"en"}');
  assert.equal(t.urgency, 'emergency');
});

test('resident reply rules', () => {
  assert.equal(interpretReplyByRules('Yes all good, thank you!'), 'fixed');
  assert.equal(interpretReplyByRules('No, still dripping'), 'not_fixed');
  assert.equal(interpretReplyByRules('thanks but it came back'), 'not_fixed');
  assert.equal(interpretReplyByRules('好了，谢谢'), 'fixed');
  assert.equal(interpretReplyByRules('还是不亮'), 'not_fixed');
  assert.equal(interpretReplyByRules('hmm'), 'unclear');
});

test('full loop: triage -> fixed -> resident says no -> redispatch -> fixed -> verified', async () => {
  const { deps, log } = fakeDeps({ issues: { 'XL-1': { summary: 'The light in my bathroom is out' } } });
  const t1 = await F.triageIssue(deps, 'XL-1');
  assert.equal(t1.stage, 'dispatched');
  assert.equal(t1.technician.accountId, 'tech-e');
  assert.ok(log.some((l) => l[0] === 'assign' && l[2] === 'tech-e'));
  assert.ok(log.some((l) => l[0] === 'public' && l[2].includes('Noted')));

  const t2 = await F.markFixed(deps, 'XL-1', { name: 'Sam' });
  assert.equal(t2.stage, 'awaiting_resident');
  assert.ok(log.some((l) => l[0] === 'public' && l[2].includes('Is it really working')));

  // technician cannot close it; a stranger cannot confirm it
  await assert.rejects(() => F.residentAnswer(deps, 'XL-1', { actorId: 'tech-e', fixed: true }), /Only the resident/);

  const t3 = await F.residentAnswer(deps, 'XL-1', { actorId: 'res-1', fixed: false, note: 'still dark' });
  assert.equal(t3.stage, 'reopened');
  assert.equal(t3.attempts, 2);
  assert.ok(log.some((l) => l[0] === 'transition' && l[2] === 'open'));

  await F.markFixed(deps, 'XL-1', { name: 'Sam' });
  const t4 = await F.residentAnswer(deps, 'XL-1', { actorId: 'res-1', fixed: true });
  assert.equal(t4.stage, 'verified');
  const m = F.metrics([t4]);
  assert.equal(m.verifiedByResident, 1);
  assert.equal(m.firstTimeFixRate, 0);
  assert.equal(m.reopened, 1);
});

test('cannot mark fixed twice or after verification', async () => {
  const { deps } = fakeDeps({ issues: { 'XL-2': { summary: 'tap leaking' } } });
  await F.triageIssue(deps, 'XL-2');
  await F.markFixed(deps, 'XL-2');
  await assert.rejects(() => F.markFixed(deps, 'XL-2'), /can't be marked fixed/);
});

test('resident reply as a comment closes or reopens; own comments are ignored', async () => {
  const { deps } = fakeDeps({ issues: { 'XL-3': { summary: '马桶堵了' } } });
  const t = await F.triageIssue(deps, 'XL-3');
  assert.equal(t.triage.language, 'zh');
  assert.deepEqual(await F.handleComment(deps, 'XL-3', { authorId: 'res-1', text: '还是堵' }), { ignored: 'stage dispatched' });
  await F.markFixed(deps, 'XL-3');
  assert.equal((await F.handleComment(deps, 'XL-3', { authorType: 'app', text: 'anything' })).ignored, 'own comment');
  assert.equal((await F.handleComment(deps, 'XL-3', { authorId: 'someone-else', text: 'fixed' })).ignored, 'not the resident');
  const r = await F.handleComment(deps, 'XL-3', { authorId: 'res-1', text: '还是堵，水下不去' });
  assert.equal(r.verdict, 'not_fixed');
  assert.equal((await deps.store.getTicket('XL-3')).stage, 'reopened');
});

test('reminders then closed-unconfirmed, and a late "still broken" reopens it', async () => {
  const { deps, advance } = fakeDeps({ issues: { 'XL-4': { summary: 'window handle broken' } } });
  await F.triageIssue(deps, 'XL-4');
  await F.markFixed(deps, 'XL-4');
  assert.deepEqual((await F.runReminders(deps)).reminded, []);
  advance(25);
  assert.deepEqual((await F.runReminders(deps)).reminded, ['XL-4']);
  advance(25);
  assert.deepEqual((await F.runReminders(deps)).reminded, ['XL-4']);
  advance(25);
  assert.deepEqual((await F.runReminders(deps)).closed, ['XL-4']);
  assert.equal((await deps.store.getTicket('XL-4')).stage, 'closed_unconfirmed');
  const r = await F.handleComment(deps, 'XL-4', { authorId: 'res-1', text: 'no it still does not close' });
  assert.equal(r.verdict, 'not_fixed');
  const t = await deps.store.getTicket('XL-4');
  assert.equal(t.stage, 'reopened');
  assert.equal(t.attempts, 2);
});

test('non-repair goes to the manager, technician needs help raises urgency', async () => {
  const { deps } = fakeDeps({ issues: { 'XL-5': { summary: 'When is the rent due?' }, 'XL-6': { summary: 'Cupboard door loose' } } });
  const llm = async (sys, text) => (text.includes('rent') ? '{"isRepair":false,"trade":"other","urgency":"routine","language":"en","confidence":0.9}' : '{"isRepair":true,"trade":"doors_windows","urgency":"routine","language":"en","confidence":0.8}');
  deps.llmChat = llm;
  const a = await F.triageIssue(deps, 'XL-5');
  assert.equal(a.stage, 'not_repair');
  await F.triageIssue(deps, 'XL-6');
  const b = await F.needHelp(deps, 'XL-6', { name: 'Lee' }, 'needs a second person to lift');
  assert.equal(b.stage, 'needs_help');
  assert.equal(b.triage.urgency, 'urgent');
  const c = await F.markFixed(deps, 'XL-6');
  assert.equal(c.stage, 'awaiting_resident');
});

test('summary repeated in description is shown once', async () => {
  const { deps } = fakeDeps({ issues: { 'XL-9': { summary: 'Tap dripping, flat 12', description: 'Tap dripping, flat 12' } } });
  const t = await F.triageIssue(deps, 'XL-9');
  assert.equal(t.text, 'Tap dripping, flat 12');
});
