// Run Xiaolin's real lifecycle logic in memory — no Atlassian site needed — and print the numbers
// a judge should see after loading the example packs and following docs/JUDGES.md.
//   node tools/demo.mjs
import { classifyByRules, TEAMS } from '../src/lib/classify.js';
import * as F from '../src/lib/flow.js';
import { SAMPLE_PACKS, ALL_SAMPLES } from '../src/lib/samples.js';

const tickets = new Map();
let clock = new Date('2026-12-14T09:00:00Z');
const people = { it: 'Sam (IT)', hr: 'Ana (People)', finance: 'Kai (Finance)', legal: 'Lou (Legal)', facilities: 'Lee (Facilities)', general: 'Desk' };
const settings = {
  technicians: Object.fromEntries(Object.entries(people).map(([k, v]) => [k, { accountId: `${k}-1`, displayName: v }])),
  managerAccountId: 'lead',
  reminderHours: 24,
  maxReminders: 2,
};
const issues = {};
const deps = {
  jira: {
    getIssue: async (key) => ({ key, id: key, reporterId: 'requester', reporterName: 'Requester', ...issues[key] }),
    publicComment: async () => {},
    internalComment: async () => {},
    assign: async () => {},
    addLabels: async () => {},
    transitionTo: async () => ({}),
  },
  store: {
    getTicket: async (k) => (tickets.has(k) ? structuredClone(tickets.get(k)) : null),
    saveTicket: async (t) => tickets.set(t.key, structuredClone(t)),
    listTickets: async () => [...tickets.values()].map((t) => structuredClone(t)),
    getSettings: async () => settings,
  },
  llmChat: null, // rules only, the default on a fresh install
  now: () => clock,
};

// 1. Load every example pack, exactly as "All examples" does.
const keyOf = {};
let n = 1;
for (const s of ALL_SAMPLES) {
  const key = `XL-${n++}`;
  issues[key] = { summary: s.summary, description: s.description };
  keyOf[s.summary] = key;
  await F.triageIssue(deps, key);
}

const rows = [...tickets.values()].map((t) => ({
  key: t.key,
  team: TEAMS[t.triage.team].label,
  kind: t.playbook ? `SOP: ${t.triage.category} (${t.steps.length} steps)` : t.triage.category,
  urgency: t.triage.urgency,
  said: t.text.split('\n')[0].slice(0, 58),
}));
console.log(`\nExample packs loaded: ${ALL_SAMPLES.length} requests from ${Object.keys(SAMPLE_PACKS).length} teams\n`);
console.table(rows);

const byTeam = {};
for (const r of rows) byTeam[r.team] = (byTeam[r.team] || 0) + 1;
console.log('Requests by team:', byTeam);
console.log('Urgent:', rows.filter((r) => r.urgency === 'urgent').length, '· Emergency:', rows.filter((r) => r.urgency === 'emergency').length, '· SOPs:', rows.filter((r) => r.kind.startsWith('SOP')).length);

// 2. Judges' guide step 4: one request, "not yet", then confirmed.
const pay = keyOf["My payslip is missing last month's overtime"];
await F.markFixed(deps, pay, { name: people.hr });
await F.residentAnswer(deps, pay, { actorId: 'requester', fixed: false, note: 'still missing 2 hours' });
await F.markFixed(deps, pay, { name: people.hr });
await F.residentAnswer(deps, pay, { actorId: 'requester', fixed: true });

// 3. Judges' guide step 5: the new starter SOP, badge sent back once.
const sop = keyOf['New starter joins on Monday and has no laptop or badge yet'];
for (const s of (await deps.store.getTicket(sop)).steps) await F.markStepDone(deps, sop, s.id, {});
for (const id of ['laptop', 'accounts']) await F.confirmStep(deps, sop, id, { actorId: 'requester', ok: true });
await F.confirmStep(deps, sop, 'badge', { actorId: 'requester', ok: false, note: 'no badge yet' });
await F.markStepDone(deps, sop, 'badge', {});
for (const id of ['badge', 'desk', 'payroll']) await F.confirmStep(deps, sop, id, { actorId: 'requester', ok: true });

// 4. One request marked done that the requester never answers: two reminders, then closed unconfirmed.
const vpn = keyOf["VPN won't connect and I have a client call at 9 tomorrow"];
await F.markFixed(deps, vpn, { name: people.it });
for (let i = 0; i < 3; i += 1) await F.runReminders(deps, { force: true });

const m = F.metrics(await deps.store.listTickets());
console.log('\nOverview after the guide steps:');
console.log({
  raised: m.reported,
  markedDoneByTeams: m.technicianSaidFixed,
  confirmedByRequesters: m.verifiedByResident,
  sentBackByRequesters: m.reopened,
  closedNeverConfirmed: m.closedUnconfirmed,
  openNow: m.open,
});
console.log(`\nIf the assignee could close requests themselves, ${m.technicianSaidFixed} would count as done. Requesters confirmed ${m.verifiedByResident}.\n`);
