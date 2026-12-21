import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyByRules, classify, parseTriageJson, interpretReplyByRules } from '../src/lib/classify.js';
import * as F from '../src/lib/flow.js';
import { SAMPLE_PACKS } from '../src/lib/samples.js';
import { TEMPLATES, normalizeProcess } from '../src/lib/playbooks.js';

function fakeDeps({ llm = null, issues = {}, settings: extra = {} } = {}) {
  const tickets = new Map();
  const settings = {
    technicians: {
      it: { accountId: 'it-1', displayName: 'Sam (IT)' },
      hr: { accountId: 'hr-1', displayName: 'Ana (People)' },
      facilities: { accountId: 'fac-1', displayName: 'Lee (Facilities)' },
      general: { accountId: 'desk-1', displayName: 'Service desk' },
    },
    managerAccountId: 'lead',
    reminderHours: 24,
    maxReminders: 2,
    ...extra,
  };
  let clock = new Date('2026-12-11T09:00:00Z');
  const log = [];
  const jira = {
    getIssue: async (key) => ({ key, id: '100', reporterId: 'emp-1', reporterName: 'Mia', ...issues[key] }),
    publicComment: async (key, text) => log.push(['public', key, text]),
    internalComment: async (key, text) => log.push(['internal', key, text]),
    assign: async (key, id) => log.push(['assign', key, id]),
    addLabels: async (key, labels) => log.push(['labels', key, labels.join(',')]),
    transitionTo: async (key, kind) => log.push(['transition', key, kind]),
    letRulesRun: async () => log.push(['wait-for-rules']),
    mentionNote: async (key, text, ids) => log.push(['mention', key, ids.join(','), text]),
  };
  const store = {
    getTicket: async (k) => (tickets.has(k) ? structuredClone(tickets.get(k)) : null),
    saveTicket: async (t) => tickets.set(t.key, structuredClone(t)),
    listTickets: async () => [...tickets.values()].map((t) => structuredClone(t)),
    getSettings: async () => settings,
    getGate: async () => null,
    setGate: async (key, v) => log.push(['gate', key, v.allowed]),
  };
  return { deps: { jira, store, llmChat: llm, now: () => clock }, log, settings, advance: (h) => (clock = new Date(clock.getTime() + h * 3600000)) };
}

test('rules route requests to the right team, in English and Chinese', () => {
  const r = (t) => classifyByRules(t);
  assert.equal(r("VPN won't connect and I have a client call at 9 tomorrow").team, 'it');
  assert.equal(r("VPN won't connect and I have a client call at 9 tomorrow").urgency, 'urgent');
  assert.equal(r('Locked out of my account after the password reset').team, 'it');
  assert.equal(r('New starter joins on Monday and has no laptop or badge yet').team, 'hr');
  assert.equal(r("My payslip is missing last month's overtime").team, 'hr');
  assert.equal(r('我想查一下今年还剩几天年假').team, 'hr');
  assert.equal(r('我想查一下今年还剩几天年假').language, 'zh');
  assert.equal(r('Please reimburse my taxi receipts from the Melbourne trip').team, 'finance');
  assert.equal(r('Can legal review this customer contract before Friday?').team, 'legal');
  assert.equal(r("The screen in meeting room 3 won't turn on").team, 'facilities');
  assert.equal(r("The screen in meeting room 3 won't turn on").location.toLowerCase(), 'meeting room 3');
  assert.equal(r('Kitchen tap on level 2 is leaking').team, 'facilities');
  assert.equal(r('Burning smell from a power socket near desk 14').urgency, 'emergency');
  assert.equal(r('3楼靠窗那边空调太热了').team, 'facilities');
  assert.equal(r('something weird').team, 'general');
  assert.equal(r("The screen in meeting room 3 won't turn on\nWe have a board meeting there at 2pm.").urgency, 'urgent');
  assert.equal(r('Can legal review this customer contract before Friday?').urgency, 'urgent');
  assert.equal(r('Supplier says invoice INV-2207 is 30 days overdue').urgency, 'urgent');
  assert.equal(r('Need a purchase order for 20 office chairs').urgency, 'routine');
});

test('every example pack request is routed to its own team by the rules', () => {
  for (const [team, pack] of Object.entries(SAMPLE_PACKS)) {
    for (const s of pack.requests) {
      const got = classifyByRules(`${s.summary}\n${s.description}`).team;
      assert.equal(got, team, `"${s.summary}" went to ${got}, expected ${team}`);
    }
  }
});

test('AI off returns rules without an error note', async () => {
  const t = await classify('VPN is down', async () => null);
  assert.equal(t.source, 'rules');
  assert.ok(!t.reason.includes('unavailable') && !t.reason.includes('unreadable'));
});

test('LLM JSON is parsed and clamped; bad JSON falls back to rules', async () => {
  const p = parseTriageJson('```json\n{"isRequest":true,"team":"legal","category":"Contracts & NDAs","urgency":"urgent","confidence":7,"language":"en"}\n```');
  assert.equal(p.team, 'legal');
  assert.equal(p.category, 'Contracts & NDAs');
  assert.equal(p.confidence, 1);
  assert.equal(parseTriageJson('{"team":"marketing"}').team, 'general');
  const bad = await classify('expense my receipts', async () => 'sorry I cannot');
  assert.equal(bad.source, 'rules');
  assert.equal(bad.team, 'finance');
  const thrown = await classify('expense my receipts', async () => {
    throw new Error('quota');
  });
  assert.equal(thrown.source, 'rules');
});

test('LLM cannot downgrade an emergency caught by safety words', async () => {
  const t = await classify('There is smoke coming from the socket', async () => '{"isRequest":true,"team":"facilities","urgency":"routine","confidence":0.9,"language":"en"}');
  assert.equal(t.urgency, 'emergency');
});

test('requester reply rules', () => {
  assert.equal(interpretReplyByRules('Yes all good, thank you!'), 'fixed');
  assert.equal(interpretReplyByRules('Laptop arrived, thanks'), 'fixed');
  assert.equal(interpretReplyByRules('No, still no badge'), 'not_fixed');
  assert.equal(interpretReplyByRules("thanks but the overtime is still missing"), 'not_fixed');
  assert.equal(interpretReplyByRules('好了，谢谢'), 'fixed');
  assert.equal(interpretReplyByRules('钱还没收到'), 'not_fixed');
  assert.equal(interpretReplyByRules('hmm'), 'unclear');
});

test('full loop: route -> done -> requester says not yet -> back to team -> done -> confirmed', async () => {
  const { deps, log } = fakeDeps({ issues: { 'XL-1': { summary: "My payslip is missing last month's overtime" } } });
  const t1 = await F.triageIssue(deps, 'XL-1');
  assert.equal(t1.stage, 'dispatched');
  assert.equal(t1.triage.team, 'hr');
  assert.equal(t1.technician.accountId, 'hr-1');
  assert.ok(log.some((l) => l[0] === 'assign' && l[2] === 'hr-1'));
  assert.ok(log.some((l) => l[0] === 'public' && l[2].includes('Got it')));

  const t2 = await F.markFixed(deps, 'XL-1', { name: 'Ana' });
  assert.equal(t2.stage, 'awaiting_requester');
  assert.ok(log.some((l) => l[0] === 'public' && l[2].includes('Is it really sorted')));

  // the assignee cannot close it; only the requester can
  await assert.rejects(() => F.requesterAnswer(deps, 'XL-1', { actorId: 'hr-1', fixed: true }), /Only the person who raised/);

  const t3 = await F.requesterAnswer(deps, 'XL-1', { actorId: 'emp-1', fixed: false, note: 'still missing 2 hours' });
  assert.equal(t3.stage, 'reopened');
  assert.equal(t3.attempts, 2);
  assert.ok(log.some((l) => l[0] === 'transition' && l[2] === 'open'));

  await F.markFixed(deps, 'XL-1', { name: 'Ana' });
  const t4 = await F.requesterAnswer(deps, 'XL-1', { actorId: 'emp-1', fixed: true });
  assert.equal(t4.stage, 'verified');
  const m = F.metrics([t4]);
  assert.equal(m.confirmedByRequester, 1);
  assert.equal(m.firstTimeFixRate, 0);
  assert.equal(m.reopened, 1);
  assert.equal(m.byTeam.hr.total, 1);
});

test('close gate: shut while Tiko tracks a request, opened only around the close the requester confirmed', async () => {
  const { deps, log } = fakeDeps({ issues: { 'XL-9': { summary: "My payslip is missing last month's overtime" } } });
  const gate = () => log.filter((l) => l[0] === 'gate' || (l[0] === 'transition' && l[2] === 'done')).map((l) => (l[0] === 'gate' ? `gate:${l[2]}` : 'close'));
  await F.triageIssue(deps, 'XL-9');
  assert.deepEqual(gate(), ['gate:false']);
  await F.markFixed(deps, 'XL-9', { name: 'Ana' });
  await F.requesterAnswer(deps, 'XL-9', { actorId: 'emp-1', fixed: false, note: 'not yet' });
  assert.deepEqual(gate(), ['gate:false'], 'done and "not yet" never open the gate');
  await F.markFixed(deps, 'XL-9', { name: 'Ana' });
  await F.requesterAnswer(deps, 'XL-9', { actorId: 'emp-1', fixed: true });
  assert.deepEqual(gate(), ['gate:false', 'gate:true', 'close', 'gate:false'], 'opened only for the close, then shut again');
});

test('cannot mark done twice', async () => {
  const { deps } = fakeDeps({ issues: { 'XL-2': { summary: 'Need Figma installed' } } });
  await F.triageIssue(deps, 'XL-2');
  await F.markFixed(deps, 'XL-2');
  await assert.rejects(() => F.markFixed(deps, 'XL-2'), /can't be marked done/);
});

test('requester reply as a comment closes or reopens; own comments are ignored', async () => {
  const { deps } = fakeDeps({ issues: { 'XL-3': { summary: '3楼会议室投影仪坏了' } } });
  const t = await F.triageIssue(deps, 'XL-3');
  assert.equal(t.triage.language, 'zh');
  assert.equal(t.triage.team, 'facilities');
  assert.deepEqual(await F.handleComment(deps, 'XL-3', { authorId: 'emp-1', text: '还是不行' }), { ignored: 'stage dispatched' });
  await F.markFixed(deps, 'XL-3');
  assert.equal((await F.handleComment(deps, 'XL-3', { authorType: 'app', text: 'anything' })).ignored, 'own comment');
  assert.equal((await F.handleComment(deps, 'XL-3', { authorId: 'someone-else', text: 'fixed' })).ignored, 'not the requester');
  const r = await F.handleComment(deps, 'XL-3', { authorId: 'emp-1', text: '还是不行，没画面' });
  assert.equal(r.verdict, 'not_fixed');
  assert.equal((await deps.store.getTicket('XL-3')).stage, 'reopened');
});

test('Send reminders now never closes a request early, however often it is pressed', async () => {
  const { deps, advance } = fakeDeps({ issues: { 'XL-4': { summary: 'Please reimburse my taxi receipts' } } });
  await F.triageIssue(deps, 'XL-4');
  await F.markFixed(deps, 'XL-4');
  for (let i = 0; i < 5; i++) assert.deepEqual((await F.runReminders(deps, { force: true })).closed, []);
  const t = await deps.store.getTicket('XL-4');
  assert.equal(t.stage, 'awaiting_requester');
  assert.equal(t.remindersSent, 2);
  advance(25);
  assert.deepEqual((await F.runReminders(deps, { force: true })).closed, ['XL-4'], 'a full wait after the last reminder');
});

test('Send reminders now closes without waiting only when an admin set the wait to 0', async () => {
  const { deps } = fakeDeps({ issues: { 'XL-4': { summary: 'Please reimburse my taxi receipts' } }, settings: { reminderHours: 0 } });
  await F.triageIssue(deps, 'XL-4');
  await F.markFixed(deps, 'XL-4');
  for (let i = 0; i < 2; i++) await F.runReminders(deps, { force: true });
  assert.deepEqual((await F.runReminders(deps, { force: true })).closed, ['XL-4']);
});

test('reminders then closed-unconfirmed, and a late "not yet" reopens it', async () => {
  const { deps, advance } = fakeDeps({ issues: { 'XL-4': { summary: 'Please reimburse my taxi receipts' } } });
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
  const r = await F.handleComment(deps, 'XL-4', { authorId: 'emp-1', text: "not yet, the money hasn't arrived" });
  assert.equal(r.verdict, 'not_fixed');
  const t = await deps.store.getTicket('XL-4');
  assert.equal(t.stage, 'reopened');
  assert.equal(t.attempts, 2);
});

test('non-request goes to the lead; assignee needs help raises urgency', async () => {
  const { deps } = fakeDeps({ issues: { 'XL-5': { summary: 'Thanks team!' }, 'XL-6': { summary: 'Desk chair is broken' } } });
  deps.llmChat = async (sys, text) => (text.includes('Thanks') ? '{"isRequest":false,"team":"general","urgency":"routine","language":"en","confidence":0.9}' : '{"isRequest":true,"team":"facilities","category":"Workplace services","urgency":"routine","language":"en","confidence":0.8}');
  const a = await F.triageIssue(deps, 'XL-5');
  assert.equal(a.stage, 'not_request');
  await F.triageIssue(deps, 'XL-6');
  const b = await F.needHelp(deps, 'XL-6', { name: 'Lee' }, 'replacement chair on order');
  assert.equal(b.stage, 'needs_help');
  assert.equal(b.triage.urgency, 'urgent');
  const c = await F.markFixed(deps, 'XL-6');
  assert.equal(c.stage, 'awaiting_requester');
});

test('summary repeated in description is shown once', async () => {
  const { deps } = fakeDeps({ issues: { 'XL-9': { summary: 'VPN is down', description: 'VPN is down' } } });
  const t = await F.triageIssue(deps, 'XL-9');
  assert.equal(t.text, 'VPN is down');
});

test('SOP: one sentence becomes a cross-team onboarding checklist; closes only when every step is confirmed', async () => {
  const { deps, log } = fakeDeps({ issues: { 'XL-20': { summary: 'Priya joins on Monday as a product designer, level 3' } } });
  const t = await F.triageIssue(deps, 'XL-20');
  assert.equal(t.playbook, 'onboarding');
  assert.equal(t.steps.length, 5);
  assert.deepEqual([...new Set(t.steps.map((x) => x.team))].sort(), ['facilities', 'hr', 'it']);
  assert.equal(t.steps.find((x) => x.id === 'laptop').assignee.accountId, 'it-1');
  assert.equal(t.steps.find((x) => x.id === 'badge').assignee.accountId, 'fac-1');
  assert.ok(log.some((l) => l[0] === 'public' && l[2].includes('5 steps')));
  await assert.rejects(() => F.markFixed(deps, 'XL-20'), /mark each step done/);

  for (const id of ['laptop', 'accounts', 'badge', 'desk', 'payroll']) await F.markStepDone(deps, 'XL-20', id, { name: 'someone' });
  let cur = await deps.store.getTicket('XL-20');
  assert.equal(cur.stage, 'awaiting_requester');

  await assert.rejects(() => F.confirmStep(deps, 'XL-20', 'laptop', { actorId: 'it-1', ok: true }), /Only the person who raised/);
  await F.confirmStep(deps, 'XL-20', 'laptop', { actorId: 'emp-1', ok: true });
  await F.confirmStep(deps, 'XL-20', 'accounts', { actorId: 'emp-1', ok: true });
  cur = await F.confirmStep(deps, 'XL-20', 'badge', { actorId: 'emp-1', ok: false, note: 'no badge yet' });
  assert.equal(cur.stage, 'reopened');
  assert.equal(cur.steps.find((x) => x.id === 'badge').status, 'open');
  assert.equal(cur.steps.find((x) => x.id === 'laptop').status, 'confirmed');

  await F.markStepDone(deps, 'XL-20', 'badge', { name: 'Lee' });
  for (const id of ['badge', 'desk']) await F.confirmStep(deps, 'XL-20', id, { actorId: 'emp-1', ok: true });
  cur = await deps.store.getTicket('XL-20');
  assert.notEqual(cur.stage, 'verified');
  cur = await F.confirmStep(deps, 'XL-20', 'payroll', { actorId: 'emp-1', ok: true });
  assert.equal(cur.stage, 'verified');
  assert.ok(log.some((l) => l[0] === 'transition' && l[1] === 'XL-20' && l[2] === 'done'));
  const m = F.metrics([cur]);
  assert.equal(m.confirmedByRequester, 1);
  assert.equal(m.reopened, 1);
});

test('SOP matching: leaver and team move', async () => {
  const { deps } = fakeDeps({ issues: { 'XL-21': { summary: "Jordan's last day is Friday" }, 'XL-22': { summary: 'Design team is moving desks to level 4 next week' } } });
  assert.equal((await F.triageIssue(deps, 'XL-21')).playbook, 'offboarding');
  const mv = await F.triageIssue(deps, 'XL-22');
  assert.equal(mv.playbook, 'office_move');
  assert.equal(mv.triage.team, 'facilities');
});

test('thanks before closing; if the workflow needs an approval, the team is told to close it in Jira', async () => {
  const { deps, log } = fakeDeps({ issues: { 'XL-9': { summary: "My payslip is missing last month's overtime" } } });
  deps.jira.transitionTo = async (key, kind) => (kind === 'done' ? { skipped: true, steps: 1 } : {});
  await F.triageIssue(deps, 'XL-9');
  await F.markFixed(deps, 'XL-9', { name: 'Ana' });
  const t = await F.requesterAnswer(deps, 'XL-9', { actorId: 'emp-1', fixed: true });
  assert.equal(t.stage, 'verified');
  assert.equal(t.jiraClosed, false);
  // thank-you comment first, then the transition (so a 'reopen on comment' rule can't undo it)
  const iThanks = log.findIndex((l) => l[0] === 'public' && /Thanks for confirming/.test(l[2]));
  assert.ok(iThanks >= 0);
  const note = log.filter((l) => l[0] === 'internal').at(-1)[2];
  assert.match(note, /Please close it in Jira/);
});

test('AI agent closes a request: Tiko moves it back and asks the requester; "not yet" sends it back', async () => {
  const { deps, log } = fakeDeps({ issues: { 'XL-30': { summary: 'Locked out of my account after the password reset' } } });
  await F.triageIssue(deps, 'XL-30');
  const t = await F.closedInJira(deps, 'XL-30', { actorId: 'bot-1', actorName: 'Password reset agent', actorType: 'app' });
  assert.equal(t.stage, 'awaiting_requester');
  assert.equal(t.closedEarly.kind, 'agent');
  assert.ok(log.some((l) => l[0] === 'transition' && l[2] === 'waiting'));
  assert.ok(log.some((l) => l[0] === 'labels' && l[2] === 'tiko-agent-closed'));
  assert.ok(log.some((l) => l[0] === 'public' && l[2].includes('Password reset agent (an app account: an AI agent, a bot or an automation rule) marked XL-30 as resolved')));
  const back = await F.requesterAnswer(deps, 'XL-30', { actorId: 'emp-1', fixed: false, note: 'still locked out' });
  assert.equal(back.stage, 'reopened');
  assert.equal(back.closedEarly.sentBack, true);
  const m = F.metrics([back]);
  assert.equal(m.agentClosed, 1);
  assert.equal(m.agentSentBack, 1);
  assert.equal(m.agentConfirmed, 0);
  assert.equal(m.technicianSaidFixed, 1);
});

test('AI agent close confirmed by the requester counts as confirmed; the requester closing it themselves is a confirmation', async () => {
  const { deps } = fakeDeps({ issues: { 'XL-31': { summary: "VPN won't connect" }, 'XL-32': { summary: 'Kitchen tap on level 2 is leaking' } } });
  await F.triageIssue(deps, 'XL-31');
  await F.closedInJira(deps, 'XL-31', { actorId: 'bot-1', actorName: 'Rovo', actorType: 'app' });
  const ok = await F.requesterAnswer(deps, 'XL-31', { actorId: 'emp-1', fixed: true });
  assert.equal(ok.stage, 'verified');
  await F.triageIssue(deps, 'XL-32');
  const self = await F.closedInJira(deps, 'XL-32', { actorId: 'emp-1', actorName: 'Mia', actorType: 'customer' });
  assert.equal(self.stage, 'verified');
  assert.equal(self.closedEarly, undefined);
  const m = F.metrics([ok, self]);
  assert.equal(m.agentClosed, 1);
  assert.equal(m.agentConfirmed, 1);
  assert.equal(m.confirmedByRequester, 2);
  // the requester closing it themselves is a confirmation, not a "done": the rate stays within 100%
  assert.equal(m.technicianSaidFixed, 1);
  assert.equal(m.doneThenConfirmed, 1);
  assert.equal(m.verifiedRate, 100);
  // already confirmed: a later close is ignored
  assert.deepEqual(await F.closedInJira(deps, 'XL-31', { actorId: 'bot-1', actorType: 'app' }), { ignored: 'stage verified' });
});

test('a person closing an SOP request early: every open step waits for the requester; a workflow with no way back still asks', async () => {
  const { deps, log } = fakeDeps({ issues: { 'XL-33': { summary: 'Priya joins on Monday as a product designer, level 3' } } });
  await F.triageIssue(deps, 'XL-33');
  await F.markStepDone(deps, 'XL-33', 'laptop', { name: 'Sam' });
  deps.jira.transitionTo = async (key, kind) => (log.push(['transition', key, kind]), { skipped: true });
  const t = await F.closedInJira(deps, 'XL-33', { actorId: 'fac-1', actorName: 'Lee', actorType: 'atlassian' });
  assert.equal(t.closedEarly.kind, 'person');
  assert.ok(t.steps.every((x) => x.status === 'done'));
  assert.equal(t.stage, 'awaiting_requester');
  assert.ok(log.some((l) => l[0] === 'internal' && l[2].includes('could not move it back')));
  assert.ok(log.some((l) => l[0] === 'labels' && l[2] === 'tiko-closed-early'));
});

import * as C from '../src/lib/contract.js';
import { zipSync, strToU8 } from 'fflate';

test('contract: reads .docx text, spots contract requests, builds the brief with the team checks', () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>SERVICES AGREEMENT</w:t></w:r></w:p><w:p><w:r><w:t>Fees: AED 40,000 &amp; VAT</w:t></w:r></w:p></w:body></w:document>';
  const docx = zipSync({ 'word/document.xml': strToU8(xml), '[Content_Types].xml': strToU8('<x/>') });
  assert.equal(C.docxToText(docx), 'SERVICES AGREEMENT\nFees: AED 40,000 & VAT');
  assert.ok(C.looksLikeContract('Please review this supplier agreement before Friday'));
  assert.ok(C.looksLikeContract('请帮我看一下这份合同'));
  assert.ok(C.looksLikeContract('مراجعة عقد التوريد'));
  assert.ok(!C.looksLikeContract('My VPN is down'));
  const b = C.checkBrief({ key: 'HELP-30', summary: 'Supplier contract', contract: 'x'.repeat(30000), source: 'attachment a.docx', checks: ['Parties named', 'Governing law'], languages: ['English', 'Chinese'] });
  assert.ok(b.includes('1. Parties named\n2. Governing law'));
  assert.ok(b.includes('English and Chinese'));
  assert.ok(b.includes('cut at 24000'));
  assert.ok(C.isReadableAttachment({ filename: 'NDA.DOCX' }) && !C.isReadableAttachment({ filename: 'scan.pdf' }));
});

test('contract: parses the agent result, saves it on the request, legal team reviews it', async () => {
  const items = C.parseItems('1. ok | Parties named | "Gulf Trading LLC" and "Maple & Co."\n- warn | Amounts match | AED 40,000 in clause 3 but AED 45,000 in Schedule A\nmissing | Confidentiality | no clause\nnonsense line');
  assert.deepEqual(items.map((i) => i.status), ['ok', 'warn', 'missing']);
  assert.equal(items[1].check, 'Amounts match');
  assert.deepEqual(C.tally(items), { ok: 1, warn: 1, missing: 1 });

  const { deps, log } = fakeDeps({ issues: { 'XL-40': { summary: 'Please review the supplier agreement before Friday' } } });
  await F.triageIssue(deps, 'XL-40');
  await assert.rejects(() => F.saveContractCheck(deps, 'XL-40', { items: 'no results here' }), /No checks came back/);
  const t = await F.saveContractCheck(deps, 'XL-40', { items: 'ok | Parties named | fine\nwarn | Amounts match | 40k vs 45k', sourceLanguage: 'Arabic', translations: { English: 'SUPPLY AGREEMENT…', Chinese: '供货合同……', Other: '' } });
  assert.equal(t.contractCheck.items.length, 2);
  assert.deepEqual(Object.keys(t.contractCheck.translations), ['English', 'Chinese']);
  assert.ok(log.some((l) => l[0] === 'labels' && l[2] === 'tiko-contract-checked'));
  assert.ok(log.some((l) => l[0] === 'internal' && l[2].includes('1 ok · 1 to look at · 0 missing') && l[2].includes('not legal advice')));
  const r = await F.reviewContractCheck(deps, 'XL-40', { name: 'Noor (Legal)' }, true);
  assert.equal(r.contractCheck.reviewed.by, 'Noor (Legal)');
  assert.equal(r.stage, 'dispatched'); // reviewing the check does not close anything
  const s = await F.contractSettings(deps);
  assert.equal(s.checks, C.DEFAULT_CHECKS);
});

test('a contract to check goes to Legal even when it mentions a supplier', () => {
  assert.equal(classifyByRules('Please check the Desert Palm supply contract before Friday\nThe supplier sent it in Arabic.').team, 'legal');
  assert.equal(classifyByRules('مراجعة عقد التوريد').team, 'legal');
  assert.equal(classifyByRules('Supplier says invoice INV-2207 is 30 days overdue').team, 'finance');
});

test('contract results still parse when Rovo rewrites them as "Warning: check. note"', async () => {
  const C = await import('../src/lib/contract.js');
  const items = C.parseItems('Warning: Amounts, currency and payment terms are stated, and are the same everywhere they appear. 40,000 vs 45,000\nMissing: There is a confidentiality clause. None found\n**OK** - Governing law and where disputes are settled are stated: "Dubai courts"');
  assert.deepEqual(items.map((i) => i.status), ['warn', 'missing', 'ok']);
  assert.equal(items[0].note, '40,000 vs 45,000');
});

const TEAM_KEYS = ['it', 'hr', 'finance', 'legal', 'facilities', 'general'];

test('own process, in order: each person is told when it is their turn, and the lead signs it off', async () => {
  const { deps, log, settings } = fakeDeps({ issues: { 'XL-50': { summary: 'Pitch for the Northwind spring campaign, client meeting on Thursday' } } });
  settings.technicians.finance = { accountId: 'fin-1', displayName: 'Kim (Finance)' };
  settings.playbooks = [normalizeProcess({ ...TEMPLATES.campaign, lead: { accountId: 'boss', displayName: 'Rae' } }, { teams: TEAM_KEYS, people: { boss: 'Rae' } })];
  const t = await F.triageIssue(deps, 'XL-50');
  assert.equal(t.playbook, 'c-client-campaign');
  assert.deepEqual(t.steps.map((x) => x.status), ['open', 'waiting', 'waiting', 'waiting', 'waiting']);
  assert.equal(t.steps.at(-1).signoff, true);
  assert.ok(log.some((l) => l[0] === 'public' && /They go in order/.test(l[2]) && /Rae signs it off/.test(l[2])));
  // Step 1 is the requester's: told on the portal, not by assigning the issue to a customer.
  assert.ok(log.some((l) => l[0] === 'public' && /your turn — "Kick-off/.test(l[2])));
  assert.ok(!log.some((l) => l[0] === 'assign' && l[2] === 'emp-1'));

  await assert.rejects(() => F.markStepDone(deps, 'XL-50', 's2', { name: 'Sam' }), /isn't the turn of "Three ideas" yet: "Kick-off/);
  await assert.rejects(() => F.requesterStepDone(deps, 'XL-50', 's1', { actorId: 'someone-else' }), /Only the person who raised/);
  let cur = await F.requesterStepDone(deps, 'XL-50', 's1', { actorId: 'emp-1' });
  assert.equal(cur.steps[0].status, 'confirmed', 'a lead signs off, so a finished step needs no requester tick');
  assert.equal(cur.steps[1].status, 'open');
  assert.ok(log.some((l) => l[0] === 'mention' && l[2] === 'desk-1' && /Your turn: "Three ideas"\. "Kick-off: write down what the client wants" is done \(Mia\)/.test(l[3])));
  assert.ok(log.some((l) => l[0] === 'assign' && l[2] === 'desk-1'));

  cur = await F.markStepDone(deps, 'XL-50', 's2', { name: 'Sam' });
  assert.ok(log.some((l) => l[0] === 'mention' && l[2] === 'fin-1' && /Budget agreed/.test(l[3])));
  assert.ok(log.some((l) => l[0] === 'public' && /"Three ideas" is done by Sam\.\nNext: "Budget agreed", now with Kim \(Finance\)/.test(l[2])));
  await F.markStepDone(deps, 'XL-50', 's3', { name: 'Kim' });
  await F.requesterStepDone(deps, 'XL-50', 's4', { actorId: 'emp-1' });
  assert.ok(log.some((l) => l[0] === 'mention' && l[2] === 'boss' && /Your turn to sign this off/.test(l[3])));

  await assert.rejects(() => F.markStepDone(deps, 'XL-50', 'signoff', { accountId: 'emp-1', name: 'Mia' }), /Only Rae can sign this off/);
  await assert.rejects(() => F.confirmStep(deps, 'XL-50', 's2', { actorId: 'emp-1', ok: true }), /Rae signs this one off/);
  cur = await F.markStepDone(deps, 'XL-50', 'signoff', { accountId: 'boss', name: 'Rae' });
  assert.equal(cur.stage, 'verified');
  assert.ok(cur.history.some((h) => h.type === 'lead_signed_off' && h.by === 'Rae'));
  assert.ok(log.some((l) => l[0] === 'transition' && l[1] === 'XL-50' && l[2] === 'done'));
  assert.equal(F.metrics([cur]).handoffs, 5);
});

test('own process with the person who asked deciding: steps in order, each still confirmed by them', async () => {
  const { deps, settings } = fakeDeps({ issues: { 'XL-51': { summary: 'Can you review this contract from Lumen Paper?' } } });
  settings.technicians.legal = { accountId: 'law-1', displayName: 'Jo (Legal)' };
  settings.playbooks = [normalizeProcess({ ...TEMPLATES.contract, signOff: 'requester' }, { teams: TEAM_KEYS })];
  let t = await F.triageIssue(deps, 'XL-51');
  assert.equal(t.playbook, 'c-supplier-contract');
  assert.equal(t.steps.length, 3, 'no sign-off step when the person who asked decides');
  t = await F.markStepDone(deps, 'XL-51', 's1', { name: 'Jo' });
  assert.equal(t.steps[0].status, 'done');
  assert.equal(t.steps[1].status, 'open');
  assert.equal(t.stage, 'dispatched', 'not waiting for the requester while steps are still to do');
  await F.confirmStep(deps, 'XL-51', 's1', { actorId: 'emp-1', ok: true });
  await F.requesterStepDone(deps, 'XL-51', 's2', { actorId: 'emp-1' });
  t = await F.markStepDone(deps, 'XL-51', 's3', { name: 'Jo' });
  assert.equal(t.stage, 'awaiting_requester');
  await F.confirmStep(deps, 'XL-51', 's2', { actorId: 'emp-1', ok: true });
  t = await F.confirmStep(deps, 'XL-51', 's3', { actorId: 'emp-1', ok: true });
  assert.equal(t.stage, 'verified');
});

test('a step that waits too long: its owner is nudged, then the lead; the dashboard shows where it is stuck', async () => {
  const { deps, log, settings, advance } = fakeDeps({ issues: { 'XL-52': { summary: 'Pitch for the Acme summer campaign' } } });
  settings.playbooks = [normalizeProcess({ ...TEMPLATES.campaign, steps: TEMPLATES.campaign.steps.slice(1, 3), lead: { accountId: 'boss' } }, { teams: TEAM_KEYS, people: { boss: 'Rae' } })];
  await F.triageIssue(deps, 'XL-52');
  advance(5);
  assert.deepEqual((await F.runReminders(deps)).nudgedSteps, [], 'not yet: under 24 hours');
  advance(20);
  assert.deepEqual((await F.runReminders(deps)).nudgedSteps, ['XL-52: Three ideas']);
  assert.ok(log.some((l) => l[0] === 'mention' && l[2] === 'desk-1' && /has been waiting 25h/.test(l[3])));
  advance(24);
  await F.runReminders(deps);
  assert.ok(log.some((l) => l[0] === 'mention' && l[2] === 'desk-1,lead' && /lead has been told/.test(l[3])));
  const m = F.metrics(await deps.store.listTickets(), { now: deps.now(), stepHours: 24 });
  assert.deepEqual(m.stuck.map((x) => [x.key, x.step, x.who, x.hours, x.nudges]), [['XL-52', 'Three ideas', 'Service desk', 49, 2]]);
  await F.markStepDone(deps, 'XL-52', 's1', { name: 'Sam' });
  const after = F.metrics(await deps.store.listTickets(), { now: deps.now(), stepHours: 24 });
  assert.equal(after.stuck.length, 0, 'the next step just started, so nothing is stuck');
});

test('a stuck step is nudged twice at most, then Tiko stops; it stays on the Stuck now list', async () => {
  const { deps, log, settings, advance } = fakeDeps({ issues: { 'XL-56': { summary: 'Pitch for the Acme autumn campaign' } } });
  settings.playbooks = [normalizeProcess({ ...TEMPLATES.campaign, steps: TEMPLATES.campaign.steps.slice(1, 3), lead: { accountId: 'boss' } }, { teams: TEAM_KEYS, people: { boss: 'Rae' } })];
  await F.triageIssue(deps, 'XL-56');
  const nudges = () => log.filter((l) => l[0] === 'mention' && /has been waiting/.test(l[3]));
  for (let day = 0; day < 10; day++) { advance(25); await F.runReminders(deps); }
  assert.equal(nudges().length, 2, 'two nudges in ten days, not ten');
  assert.match(nudges()[1][3], /last reminder/);
  assert.doesNotMatch(nudges()[0][3], /last reminder/);
  assert.deepEqual((await F.runReminders(deps, { force: true })).nudgedSteps, [], 'not even when forced');
  const m = F.metrics(await deps.store.listTickets(), { now: deps.now(), stepHours: 24 });
  assert.deepEqual(m.stuck.map((x) => [x.key, x.nudges]), [['XL-56', 2]]);
});

test('no assignee picked for the team: whoever presses Done becomes the assignee, and the history names them', async () => {
  const { deps, settings } = fakeDeps({ issues: { 'XL-57': { summary: "My payslip is missing last month's overtime" } } });
  settings.technicians = {};
  let t = await F.triageIssue(deps, 'XL-57');
  assert.equal(t.technician, null);
  t = await F.markFixed(deps, 'XL-57', { name: 'Kyungjoo', accountId: 'kj-1' });
  assert.deepEqual(t.technician, { accountId: 'kj-1', displayName: 'Kyungjoo' });
  assert.equal(t.history.at(-1).by, 'Kyungjoo');
});

test('writing a process: plain-English errors for what is missing', () => {
  const ok = { label: 'Client campaign', match: 'campaign, pitch', steps: [{ title: 'Ideas', owner: 'team', team: 'general' }] };
  assert.equal(normalizeProcess(ok, { teams: TEAM_KEYS }).key, 'c-client-campaign');
  assert.deepEqual(normalizeProcess(ok, { teams: TEAM_KEYS }).match, ['campaign', 'pitch']);
  assert.throws(() => normalizeProcess({ ...ok, label: ' ' }, { teams: TEAM_KEYS }), /Give the process a name/);
  assert.throws(() => normalizeProcess({ ...ok, match: '' }, { teams: TEAM_KEYS }), /at least one word/);
  assert.throws(() => normalizeProcess({ ...ok, steps: [{ title: '' }] }, { teams: TEAM_KEYS }), /at least one step/);
  assert.throws(() => normalizeProcess({ ...ok, steps: [{ title: 'Design', owner: 'person' }] }, { teams: TEAM_KEYS }), /Pick the person for "Design"/);
  assert.throws(() => normalizeProcess({ ...ok, signOff: 'lead' }, { teams: TEAM_KEYS }), /Pick the lead/);
});


test('demo "let a day pass": an open step is nudged at once, twice tells the lead too, and each request says it was the demo', async () => {
  const { deps, log, settings } = fakeDeps({ issues: { 'XL-53': { summary: 'Pitch for the Acme winter campaign' } } });
  settings.playbooks = [normalizeProcess({ ...TEMPLATES.campaign, steps: TEMPLATES.campaign.steps.slice(1, 3), lead: { accountId: 'boss' } }, { teams: TEAM_KEYS, people: { boss: 'Rae' } })];
  await F.triageIssue(deps, 'XL-53');
  let r = await F.letTimePass(deps, { hours: 24 });
  assert.deepEqual(r.moved, ['XL-53']);
  assert.deepEqual(r.nudgedSteps, ['XL-53: Three ideas']);
  r = await F.letTimePass(deps, { hours: 24 });
  assert.ok(log.some((l) => l[0] === 'mention' && l[2] === 'desk-1,lead'));
  const t = await deps.store.getTicket('XL-53');
  assert.equal(t.history.filter((h) => h.type === 'time_passed').length, 2);
});

import { upgradeTicket } from '../src/lib/upgrade.js';
test('requests saved by early builds are read under the current stage and event names', () => {
  const t = upgradeTicket({ stage: 'awaiting_resident', history: [{ type: 'resident_verified' }, { type: 'resident_reopened' }, { type: 'technician_fixed' }] });
  assert.equal(t.stage, 'awaiting_requester');
  assert.deepEqual(t.history.map((h) => h.type), ['requester_confirmed', 'requester_reopened', 'technician_fixed']);
  assert.equal(upgradeTicket({ stage: 'not_repair', history: [] }).stage, 'not_request');
  assert.equal(upgradeTicket(null), null);
});

test('rush lane: made a rush mid-way, the next person hears it is coming, and a waiting step is nudged after 4h, not 24h', async () => {
  const { deps, log, settings, advance } = fakeDeps({ issues: { 'XL-54': { summary: 'Pitch for the Acme spring campaign' } } });
  settings.technicians.finance = { accountId: 'fin-1', displayName: 'Kim (Finance)' };
  settings.playbooks = [normalizeProcess({ ...TEMPLATES.campaign, lead: { accountId: 'boss', displayName: 'Rae' } }, { teams: TEAM_KEYS, people: { boss: 'Rae' } })];
  let t = await F.triageIssue(deps, 'XL-54');
  assert.equal(F.isRush(t), false, 'a routine pitch is not a rush');
  assert.ok(!log.some((l) => l[0] === 'mention' && /heads-up/.test(l[3])), 'no heads-up outside the rush lane');

  t = await F.setRush(deps, 'XL-54', { on: true, name: 'Ana' });
  assert.equal(F.isRush(t), true);
  assert.ok(log.some((l) => l[0] === 'labels' && l[2] === 'tiko-rush'));
  assert.ok(log.some((l) => l[0] === 'public' && /^Rush — XL-54: your turn — "Kick-off/.test(l[2])), 'the requester, whose step it is, hears it is a rush');
  assert.ok(log.some((l) => l[0] === 'mention' && l[2] === 'desk-1' && /Rush, heads-up: "Three ideas" comes to you next/.test(l[3])));

  await F.requesterStepDone(deps, 'XL-54', 's1', { actorId: 'emp-1' });
  assert.ok(log.some((l) => l[0] === 'mention' && l[2] === 'desk-1' && /^Rush — Your turn: "Three ideas"/.test(l[3])));
  assert.ok(log.some((l) => l[0] === 'mention' && l[2] === 'fin-1' && /heads-up: "Budget agreed"/.test(l[3])), 'finance hears before it reaches them');
  assert.equal(log.filter((l) => l[0] === 'mention' && l[2] === 'desk-1' && /heads-up/.test(l[3])).length, 1, 'one heads-up per step');

  advance(3);
  assert.deepEqual((await F.runReminders(deps)).nudgedSteps, [], 'under the 4h rush wait');
  advance(2);
  assert.deepEqual((await F.runReminders(deps)).nudgedSteps, ['XL-54: Three ideas']);
  assert.ok(log.some((l) => l[0] === 'mention' && /^Rush: "Three ideas" has been waiting 5h/.test(l[3])));
  const m = F.metrics(await deps.store.listTickets(), { now: deps.now(), stepHours: 24, rushHours: 4 });
  assert.deepEqual(m.stuck.map((x) => [x.key, x.step, x.rush]), [['XL-54', 'Three ideas', true]]);
});

test('urgent requests are in the rush lane from the start; a closed request cannot be rushed', async () => {
  const { deps, log, settings } = fakeDeps({ issues: { 'XL-55': { summary: 'Urgent: pitch for the Acme campaign, client meeting today' } } });
  settings.technicians.finance = { accountId: 'fin-1', displayName: 'Kim (Finance)' };
  settings.playbooks = [normalizeProcess({ ...TEMPLATES.campaign, steps: TEMPLATES.campaign.steps.slice(1), lead: { accountId: 'boss' } }, { teams: TEAM_KEYS, people: { boss: 'Rae' } })];
  const t = await F.triageIssue(deps, 'XL-55');
  assert.equal(t.triage.urgency, 'urgent');
  assert.ok(log.some((l) => l[0] === 'mention' && l[2] === 'desk-1' && /^Rush — Your turn: "Three ideas"/.test(l[3])));
  assert.ok(log.some((l) => l[0] === 'mention' && l[2] === 'fin-1' && /heads-up: "Budget agreed"/.test(l[3])));
  const { deps: d2 } = fakeDeps({ issues: { 'XL-56': { summary: 'My payslip is missing overtime' } } });
  await F.triageIssue(d2, 'XL-56');
  await F.markFixed(d2, 'XL-56', { name: 'Ana' });
  await F.requesterAnswer(d2, 'XL-56', { actorId: 'emp-1', fixed: true });
  await assert.rejects(() => F.setRush(d2, 'XL-56', {}), /nothing left to rush/);
});

test('short keywords are whole words: "Monday" is not an NDA, so a new starter goes to People', () => {
  const r = classifyByRules('Noah joins on Monday as a data analyst. Please get everything ready.');
  assert.equal(r.team, 'hr');
  assert.match(r.reason, /onboarding/i);
  assert.equal(classifyByRules('Can legal look at this NDA before Friday?').team, 'legal');
  assert.equal(classifyByRules('Two NDAs need signing for the new supplier').team, 'legal');
});

test('after the thank-you, Tiko lets a "reopen on comment" rule run before it closes', async () => {
  const { deps, log } = fakeDeps({ issues: { 'XL-40': { summary: "My payslip is missing last month's overtime" } } });
  await F.triageIssue(deps, 'XL-40');
  await F.markFixed(deps, 'XL-40', { name: 'Ana' });
  await F.requesterAnswer(deps, 'XL-40', { actorId: 'emp-1', fixed: true });
  const iThanks = log.findIndex((l) => l[0] === 'public' && /Thanks for confirming/.test(l[2]));
  const iWait = log.findIndex((l, i) => i > iThanks && l[0] === 'wait-for-rules');
  const iClose = log.findIndex((l, i) => i > iThanks && l[0] === 'transition' && l[2] === 'done');
  assert.ok(iThanks >= 0 && iWait > iThanks && iClose > iWait, JSON.stringify(log.slice(iThanks)));
});

test('close gate: only requests Tiko tracks are gated, and only Tiko opens it, for two minutes', () => {
  const at = new Date('2026-12-12T10:00:00Z');
  const tracked = { stage: 'awaiting_requester' };
  assert.equal(F.closeAllowed(null, null, at), true, 'not a request Tiko tracks');
  assert.equal(F.closeAllowed({ stage: 'not_request' }, null, at), true);
  assert.equal(F.closeAllowed(tracked, null, at), false, 'tracked, gate never opened (also older requests)');
  assert.equal(F.closeAllowed(tracked, { allowed: false, at: at.toISOString() }, at), false);
  assert.equal(F.closeAllowed(tracked, { allowed: true, at: '2026-12-12T09:59:30Z' }, at), true, 'Tiko opened it 30 s ago');
  assert.equal(F.closeAllowed(tracked, { allowed: true, at: '2026-12-12T09:57:00Z' }, at), false, 'left open too long: shut');
  const mine = { stage: 'awaiting_requester', reporterId: 'emp-1', signOff: 'requester' };
  assert.equal(F.closeAllowed(mine, null, at, F.deciderId(mine)), true, 'the person who asked may close it: that is their yes');
  assert.equal(F.closeAllowed(mine, null, at, 'someone-else'), false);
});

test('a confirmed request gets the label tiko-confirmed, so JQL can find it; a sent-back one does not', async () => {
  const { deps, log } = fakeDeps({ issues: { 'HELP-1': { summary: "My payslip is missing last month's overtime" } } });
  await F.triageIssue(deps, 'HELP-1');
  await F.markFixed(deps, 'HELP-1', { name: 'Ana' });
  await F.requesterAnswer(deps, 'HELP-1', { actorId: 'emp-1', fixed: false, note: 'still broken' });
  assert.ok(!log.some((l) => l[0] === 'labels' && l[2]?.includes?.('tiko-confirmed')));
  await F.markFixed(deps, 'HELP-1', { name: 'Ana' });
  await F.requesterAnswer(deps, 'HELP-1', { actorId: 'emp-1', fixed: true });
  assert.ok(log.some((l) => l[0] === 'labels' && l[1] === 'HELP-1' && l[2].includes('tiko-confirmed')));
});

test('portal "Waiting for you": only this person\'s requests that wait for their answer, oldest first', () => {
  const tickets = [
    { key: 'XL-1', stage: 'awaiting_requester', reporterId: 'emp-1', text: 'VPN drops\nmore', fixedAt: '2026-12-02', technician: { displayName: 'Sam (IT)' } },
    { key: 'XL-2', stage: 'awaiting_requester', reporterId: 'emp-1', text: 'Printer', fixedAt: '2026-12-01', closedEarly: { kind: 'agent', by: 'Rovo' }, attempts: 2 },
    { key: 'XL-3', stage: 'awaiting_requester', reporterId: 'emp-2', text: 'Not mine' },
    { key: 'XL-4', stage: 'dispatched', reporterId: 'emp-1', text: 'Still being worked on' },
    { key: 'XL-5', stage: 'awaiting_requester', reporterId: 'emp-1', text: 'A process', steps: [] },
  ];
  const w = F.waitingFor(tickets, 'emp-1');
  assert.deepEqual(w.map((r) => r.key), ['XL-2', 'XL-1']);
  assert.equal(w[0].byAgent, true);
  assert.equal(w[0].saidDoneBy, 'Rovo');
  assert.equal(w[0].attempts, 2);
  assert.equal(w[1].summary, 'VPN drops');
  assert.equal(w[1].saidDoneBy, 'Sam (IT)');
  assert.deepEqual(F.waitingFor(tickets, null), []);
});

test('a request with no known requester cannot be confirmed by anyone (fails closed)', async () => {
  const { deps } = fakeDeps({ issues: { 'XL-9': { summary: 'Printer on floor 3 is jammed', reporterId: null } } });
  await F.triageIssue(deps, 'XL-9');
  await F.markFixed(deps, 'XL-9', { name: 'Sam' });
  await assert.rejects(() => F.requesterAnswer(deps, 'XL-9', { actorId: 'it-1', fixed: true }), /Only the person who raised/);
  await assert.rejects(() => F.requesterAnswer(deps, 'XL-9', { actorId: undefined, fixed: true }), /Only the person who raised/);
});

test('Rovo/MCP confirm: the confirmer is the platform identity, never a name passed in the inputs', async () => {
  // A caller that puts the requester's id in the action inputs gets nothing: only context.principal counts.
  assert.equal(F.callerAccountId({ principal: { accountId: 'emp-1' } }), 'emp-1');
  assert.equal(F.callerAccountId({ accountId: 'emp-1' }), null);
  assert.equal(F.callerAccountId(undefined), null);

  const { deps } = fakeDeps({ issues: { 'XL-40': { summary: "My payslip is missing last month's overtime" } } });
  await F.triageIssue(deps, 'XL-40');
  await F.markFixed(deps, 'XL-40', { name: 'Ana' });
  // no platform identity (null) cannot confirm, so a missing principal fails closed
  await assert.rejects(() => F.requesterAnswer(deps, 'XL-40', { actorId: F.callerAccountId({}), fixed: true }), /Only the person who raised/);
  // an agent running as the assignee cannot confirm either
  await assert.rejects(() => F.requesterAnswer(deps, 'XL-40', { actorId: F.callerAccountId({ principal: { accountId: 'hr-1' } }), fixed: true }), /Only the person who raised/);
  const t = await F.requesterAnswer(deps, 'XL-40', { actorId: F.callerAccountId({ principal: { accountId: 'emp-1' } }), fixed: true, via: 'rovo' });
  assert.equal(t.stage, 'verified');
});

test('ask queue: a failed Jira call keeps the ask for the next run, then gives up after 5 tries', () => {
  let ask = { actorId: 'bot-1', at: '2026-12-15T00:00:00Z' };
  for (let i = 1; i <= 4; i++) {
    ask = F.askAfterFailure(ask);
    assert.equal(ask.tries, i);
    assert.equal(ask.actorId, 'bot-1');
  }
  assert.equal(F.askAfterFailure(ask), null);
});
