// Run Tiko's real lifecycle logic in memory — no Atlassian site needed — and print the numbers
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
const gates = {}; // the issue property Tiko's workflow validator reads
const deps = {
  jira: {
    getIssue: async (key) => ({ key, id: key, reporterId: 'requester', reporterName: 'Requester', ...issues[key] }),
    publicComment: async () => {},
    internalComment: async () => {},
    assign: async () => {},
    addLabels: async () => {},
    transitionTo: async () => ({}),
    setCloseGate: async (key, allowed) => (gates[key] = allowed),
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

// 5. An AI agent says a request is resolved and tries to close it through the Jira API.
const locked = keyOf['Locked out of my account after the password reset'];
const allowed = gates[locked] !== false; // the validator: issue.properties['tiko-close']?.allowed != false
console.log(`An AI agent tries to close ${locked} ("Locked out of my account…") before the requester has said anything:`);
console.log(`  with Tiko's workflow validator on: ${allowed ? 'closed' : 'Jira refuses: "Only the person who asked can close this request."'}`);
console.log('    (the validator\'s check, run here in memory; seen on a real Jira site on 11 Dec 2026, see docs/CLAIMS.md)');
await F.closedInJira(deps, locked, { actorId: 'agent-1', actorName: 'AI agent', actorType: 'app' });
const t = await deps.store.getTicket(locked);
console.log(`  without the validator: Tiko sees the close, moves it back (${t.stage === 'awaiting_resident' ? 'waiting for the requester' : t.stage}) and asks the requester.`);
await F.residentAnswer(deps, locked, { actorId: 'requester', fixed: false, note: 'still locked out' });
const after = F.metrics(await deps.store.listTickets());
console.log(`  the requester says "not yet": back to IT. Dashboard: closed by AI agents ${after.agentClosed}, sent back ${after.agentSentBack}.\n`);

// 6. Routing on 200 requests the rules were not written from (see tools/routing.mjs and docs/CLAIMS.md).
const { score, SETS } = await import('./routing.mjs');
const fs = await import('node:fs');
for (const [name, file] of Object.entries(SETS)) {
  const r = score(JSON.parse(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')));
  console.log(`Routing, ${name}: ${r.rightTeam}/${r.n} right team, ${r.toDesk} to the desk, ${r.wrongTeam} wrong team; emergencies caught ${r.emergencies - r.emergencyMissed}/${r.emergencies}`);
}
console.log('Every miss: node tools/routing.mjs --misses\n');
