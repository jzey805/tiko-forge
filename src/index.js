import Resolver from '@forge/resolver';
import api, { route, NeedsAuthenticationError } from '@forge/api';
import * as F from './lib/flow.js';
import { cardLine } from './lib/scorecard.js';
import { deps, store, appAccountId, adfToText } from './lib/forge-deps.js';
import { TEAMS } from './lib/classify.js';
import { kvs } from '@forge/kvs';
import { SAMPLE_PACKS, ALL_SAMPLES } from './lib/samples.js';
import { PLAYBOOKS, TEMPLATES, normalizeProcess } from './lib/playbooks.js';
import * as C from './lib/contract.js';
import { trail } from './lib/trail.js';
import { visibleAmong, isAdmin } from './lib/access.js';

// ---------------- close gate (workflow validator) ----------------

const GATE_MESSAGE = "Only the person who asked can close this request. Tiko will ask them whether it's sorted; it closes when they say yes.";

// Jira calls this on every transition the validator is added to, whoever makes it: a person, an
// automation rule, a bot, an AI agent, the REST API. It reads only Tiko's own storage. A refused close
// is still someone saying "done", so Tiko will ask the requester. A validator must answer fast and
// can't write to the request Jira is moving, so it only leaves a note; onAskQueue does the asking.
export async function closeGate(args) {
  const key = args?.issue?.key;
  if (!key) return { result: true };
  const actorId = args?.user?.accountId || null;
  const [ticket, gate] = await Promise.all([store.getTicket(key), store.getGate(key)]);
  if (F.closeAllowed(ticket, gate, new Date(), actorId)) return { result: true };
  try {
    await store.addAsk(key, { actorId, at: new Date().toISOString() });
  } catch (e) {
    console.error('close gate: could not note the ask', e?.message);
  }
  return { result: false, errorMessage: GATE_MESSAGE };
}

// Every five minutes: for each close the gate refused, ask the requester (and move the request to
// waiting for them). Tiko's own refused closes are dropped. About 15 s of work per run.
export async function onAskQueue() {
  const me = await appAccountId();
  const asks = await store.listAsks();
  if (asks.length) console.log(`ask queue: ${asks.map((a) => a.key).join(', ')}`);
  const started = Date.now();
  for (const { key, ...ask } of asks) {
    const { actorId } = ask;
    if (Date.now() - started > 15000) break; // Forge stops a function at 25 s: leave the rest for the next run
    try {
      if (!actorId || actorId !== me) {
        const r = await F.closedInJira(deps('app'), key, { actorId, ...(await whoIs(actorId)), refused: true });
        if (r?.ignored) console.log(`ask queue: ${key} ${r.ignored}`);
      }
      await store.deleteAsk(key);
    } catch (e) {
      // Keep the ask so the next run tries again (a passing Jira error must not lose the requester's question),
      // but give up after a few runs so one broken request can't block the queue.
      const retry = F.askAfterFailure(ask);
      console.error('ask queue', key, retry ? `try ${retry.tries}, will retry` : 'giving up', e?.message);
      if (retry) await store.addAsk(key, retry);
      else await store.deleteAsk(key);
    }
  }
}

async function whoIs(accountId) {
  if (!accountId) return { actorName: null, actorType: null };
  const u = await api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`, { headers: { Accept: 'application/json' } });
  if (!u.ok) return { actorName: null, actorType: null };
  const j = await u.json();
  return { actorName: j.displayName || null, actorType: j.accountType || null };
}


// ---------------- product event triggers ----------------

async function trackedProject(projectKey) {
  const s = (await store.getSettings()) || {};
  return s.projectKey && projectKey && s.projectKey === projectKey;
}

export async function onIssueCreated(event) {
  const key = event?.issue?.key;
  const projectKey = event?.issue?.fields?.project?.key || key?.split('-')[0];
  if (!key || !(await trackedProject(projectKey))) return;
  await F.triageIssue(deps('app'), key);
}

export async function onIssueCommented(event) {
  const key = event?.issue?.key;
  const c = event?.comment;
  if (!key || !c) return;
  const authorId = c.author?.accountId;
  if (authorId && authorId === (await appAccountId())) return;
  let text = typeof c.body === 'string' ? c.body : adfToText(c.body);
  if (!text && c.id) {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${key}/comment/${c.id}`, { headers: { Accept: 'application/json' } });
    if (res.ok) text = adfToText((await res.json()).body);
  }
  await F.handleComment(deps('app'), key, { authorId, authorType: c.author?.accountType, text: (text || '').trim() });
}

// A request moved to a done status in Jira. Tiko's own changes are filtered out in the manifest
// (ignoreSelf), so this is someone else closing it: an AI agent, an automation rule, a person.
export async function onIssueUpdated(event) {
  const key = event?.issue?.key;
  const items = event?.changelog?.items || [];
  if (!key || !items.some((i) => i.field === 'status' || i.fieldId === 'status')) return;
  const projectKey = event?.issue?.fields?.project?.key || key.split('-')[0];
  if (!(await trackedProject(projectKey))) return;
  const actorId = event?.atlassianId || event?.user?.accountId || null;
  if (actorId && actorId === (await appAccountId())) return;
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${key}?fields=status`, { headers: { Accept: 'application/json' } });
  if (!res.ok) return;
  if ((await res.json()).fields?.status?.statusCategory?.key !== 'done') return;
  await F.closedInJira(deps('app'), key, { actorId, ...(await whoIs(actorId)) });
}

export async function onSchedule() {
  await F.runReminders(deps('app'));
}

// ---------------- UI resolvers ----------------

const resolver = new Resolver();

// The request a panel is open on. It comes from the platform's context for the page, never from what the
// page sends, so nobody can ask about a request Jira didn't let them open.
function issueKeyFrom(req) {
  const ext = req.context?.extension || {};
  return ext.issue?.key || ext.request?.key || null;
}

// The team's buttons live on the Jira issue. The same request open in the customer portal can't press them.
function teamKeyFrom(req) {
  const key = req.context?.extension?.issue?.key;
  if (!key) throw new F.FlowError('Only the team can do this, from the request in Jira.');
  return key;
}

// Jira, called as the person using the page (see lib/access.js).
const JSON_IN_OUT = { Accept: 'application/json', 'Content-Type': 'application/json' };
function askJiraAsUser(what, a) {
  if (what === 'bulkfetch') return api.asUser().requestJira(route`/rest/api/3/issue/bulkfetch`, { method: 'POST', headers: JSON_IN_OUT, body: JSON.stringify(a) });
  const H = { headers: { Accept: 'application/json' } };
  return a.projectKey
    ? api.asUser().requestJira(route`/rest/api/3/mypermissions?projectKey=${a.projectKey}&permissions=${a.permission}`, H)
    : api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=${a.permission}`, H);
}

// Settings, examples, reminders and resets are for a Jira admin or an admin of the service project.
async function requireAdmin(alsoProject) {
  const { projectKey } = (await store.getSettings()) || {};
  if (!(await isAdmin(askJiraAsUser, [projectKey, alsoProject]))) {
    throw new F.FlowError('Only a Jira admin or an admin of the service project can do this.');
  }
}

async function displayName(accountId) {
  if (!accountId) return null;
  const res = await api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  return (await res.json()).displayName || null;
}

function wrap(fn) {
  return async (req) => {
    try {
      return { ok: true, data: await fn(req) };
    } catch (e) {
      if (e instanceof NeedsAuthenticationError) throw e; // lets Jira show its "Allow access" prompt
      return { ok: false, error: e instanceof F.FlowError ? e.message : `Something went wrong: ${e?.message || e}` };
    }
  };
}

// Where a request is right now, in a few words: the step(s) whose turn it is and who has them.
function nowWith(t) {
  if (!t.steps) return t.technician?.displayName || null;
  const open = t.steps.filter((x) => x.status === 'open');
  if (!open.length) return t.stage === 'verified' ? 'Done' : t.signOff === 'lead' ? t.approver?.displayName || 'The lead' : t.reporterName || 'The person who asked';
  return open.map((x) => `${x.owner === 'requester' ? t.reporterName || 'The person who asked' : x.assignee?.displayName || (TEAMS[x.team] || TEAMS.general).label}: ${x.title}`).join(' · ');
}

function publicTicket(t, viewerId) {
  if (!t) return null;
  return {
    key: t.key,
    stage: t.stage,
    stageLabel: t.stage === 'verified' && t.signOff === 'lead' ? 'Signed off' : F.STAGES[t.stage],
    triage: t.triage,
    teamLabel: (TEAMS[t.triage?.team] || TEAMS.general).label,
    category: t.triage?.category || '',
    technician: t.technician,
    attempts: t.attempts,
    createdAt: t.createdAt,
    fixedAt: t.fixedAt,
    verifiedAt: t.verifiedAt,
    closedEarly: t.closedEarly || null,
    remindersSent: t.remindersSent,
    history: t.history,
    text: t.text,
    viewerIsRequester: !!viewerId && viewerId === t.reporterId,
    trail: trail(t, new Date(), { viewerIsRequester: !!viewerId && viewerId === t.reporterId }),
    playbook: t.playbook || null,
    playbookLabel: t.playbook ? t.playbookLabel || PLAYBOOKS[t.playbook]?.label || 'Process' : null,
    steps: t.steps || null,
    ordered: !!t.ordered,
    signOff: t.signOff || 'requester',
    approverName: t.approver?.displayName || null,
    viewerIsApprover: !!viewerId && viewerId === t.approver?.accountId,
    nowWith: nowWith(t),
    rush: F.isRush(t),
    rushMarked: !!t.rush,
    reporterName: t.reporterName,
    contractCheck: t.contractCheck || null,
    isContract: t.triage?.team === 'legal' || C.looksLikeContract(t.text),
  };
}

// The request's own customer-portal page, so the assignee (or a tester playing the requester) can open it in one click.
async function portalLink(key) {
  try {
    const res = await api.asUser().requestJira(route`/rest/servicedeskapi/request/${key}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return (await res.json())?._links?.web || null;
  } catch {
    return null;
  }
}

resolver.define('getTicket', wrap(async (req) => {
  const key = issueKeyFrom(req);
  const t = publicTicket(await store.getTicket(key), req.context.accountId);
  if (t && !t.technician?.displayName) {
    // Tiko had nobody for this team when the request came in, but someone may be assigned in Jira since:
    // show that person, so the panel and Jira don't disagree about who has it.
    try {
      const issue = await deps('app').jira.getIssue(key);
      if (issue.assigneeId) t.technician = { accountId: issue.assigneeId, displayName: issue.assigneeName || 'Assignee', fromJira: true };
    } catch { /* keep "not assigned" */ }
  }
  if (t && t.stage === 'awaiting_requester') t.portalUrl = await portalLink(key);
  return t;
}));

resolver.define('triageNow', wrap(async (req) => publicTicket(await F.triageIssue(deps('app'), teamKeyFrom(req), { force: !!req.payload?.force }), req.context.accountId)));

resolver.define('markFixed', wrap(async (req) => {
  const name = await displayName(req.context.accountId);
  return publicTicket(await F.markFixed(deps('app'), teamKeyFrom(req), { name, accountId: req.context.accountId }), req.context.accountId);
}));

resolver.define('setRush', wrap(async (req) => {
  const name = await displayName(req.context.accountId);
  return publicTicket(await F.setRush(deps('app'), teamKeyFrom(req), { on: req.payload?.on !== false, name }), req.context.accountId);
}));

resolver.define('markStepDone', wrap(async (req) => {
  const name = await displayName(req.context.accountId);
  return publicTicket(await F.markStepDone(deps('app'), teamKeyFrom(req), req.payload?.stepId, { name, accountId: req.context.accountId }), req.context.accountId);
}));

// The person who asked finishes a step that is theirs, from the portal.
resolver.define('requesterStepDone', wrap(async (req) => {
  const name = await displayName(req.context.accountId);
  return publicTicket(await F.requesterStepDone(deps('app'), issueKeyFrom(req), req.payload?.stepId, { actorId: req.context.accountId, name }), req.context.accountId);
}));

resolver.define('confirmStep', wrap(async (req) => {
  const t = await F.confirmStep(deps('app'), issueKeyFrom(req), req.payload?.stepId, { actorId: req.context.accountId, ok: !!req.payload?.ok, note: req.payload?.note || '', via: 'portal' });
  return publicTicket(t, req.context.accountId);
}));

resolver.define('needHelp', wrap(async (req) => {
  const name = await displayName(req.context.accountId);
  return publicTicket(await F.needHelp(deps('app'), teamKeyFrom(req), { name }, req.payload?.note || ''), req.context.accountId);
}));

// The portal home lists several requests, so it names the one being answered. That is safe: requesterAnswer
// accepts an answer only from the person who asked.
resolver.define('requesterAnswer', wrap(async (req) => {
  const t = await F.requesterAnswer(deps('app'), req.payload?.key || issueKeyFrom(req), { actorId: req.context.accountId, fixed: !!req.payload?.fixed, note: req.payload?.note || '', via: 'portal' });
  return publicTicket(t, req.context.accountId);
}));

// Portal home: every request still waiting for this person's answer, answerable in place.
resolver.define('getWaiting', wrap(async (req) => F.waitingFor(await store.listTickets(), req.context.accountId)));

resolver.define('redispatch', wrap(async (req) => {
  const name = await displayName(req.context.accountId);
  return publicTicket(await F.redispatch(deps('app'), teamKeyFrom(req), { name }, req.payload?.reason || ''), req.context.accountId);
}));

resolver.define('getDashboard', wrap(async () => {
  const all = await store.listTickets();
  // Only requests this person can open in Jira, in the counts as well as the list.
  const [visible, admin] = await Promise.all([visibleAmong(askJiraAsUser, all.map((t) => t.key)), store.getSettings().then((x) => isAdmin(askJiraAsUser, [x?.projectKey]))]);
  const tickets = all.filter((t) => visible.has(t.key));
  tickets.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const settings = { ...F.DEFAULT_SETTINGS, ...((await store.getSettings()) || {}) };
  // The front page's "Try Tiko in four steps" list: each step is ticked from what really happened.
  const sampleKeys = (await kvs.get('meta:sampleKeys')) || [];
  const byAgent = tickets.filter((t) => t.closedEarly?.kind === 'agent');
  const answered = byAgent.find((t) => t.stage === 'verified' || t.closedEarly.sentBack);
  const firstSteps = {
    setUp: !!settings.projectKey,
    examples: sampleKeys.length > 0,
    bot: byAgent[0] ? { key: byAgent[0].key, refused: !!byAgent[0].closedEarly.refused } : null,
    answered: answered ? { key: answered.key, yes: answered.stage === 'verified' && !answered.closedEarly.sentBack } : null,
  };
  return { metrics: F.metrics(tickets, { now: new Date(), stepHours: settings.stepHours, rushHours: settings.rushHours }), tickets: tickets.slice(0, 200).map((t) => publicTicket(t)), settings, firstSteps, admin };
}));

resolver.define('getSetup', wrap(async () => {
  // A project admin setting Tiko up for the first time has no project saved yet, so reading is open to them;
  // saving checks the project they picked.
  if ((await store.getSettings())?.projectKey) await requireAdmin();
  const settings = { ...F.DEFAULT_SETTINGS, ...((await store.getSettings()) || {}) };
  const res = await api.asUser().requestJira(route`/rest/servicedeskapi/servicedesk?limit=50`, { headers: { Accept: 'application/json' } });
  const desks = res.ok ? ((await res.json()).values || []).map((d) => ({ id: d.id, projectKey: d.projectKey, name: d.projectName })) : [];
  return { settings, desks, teams: Object.entries(TEAMS).map(([value, t]) => ({ value, label: t.label })), packs: Object.entries(SAMPLE_PACKS).map(([value, p]) => ({ value, label: p.label, count: p.requests.length })), defaultChecks: C.DEFAULT_CHECKS, defaultLanguages: C.DEFAULT_LANGUAGES, templates: Object.entries(TEMPLATES).map(([value, p]) => ({ value, ...p })), builtIn: Object.values(PLAYBOOKS).map((p) => ({ label: p.label, steps: p.steps.length, match: p.match.slice(0, 4) })) };
}));

// A team writes down its own process once (Settings). Same name replaces the old one.
resolver.define('saveProcess', wrap(async (req) => {
  await requireAdmin();
  const p = req.payload || {};
  const current = { ...F.DEFAULT_SETTINGS, ...((await store.getSettings()) || {}) };
  const ids = [p.lead?.accountId || p.leadId, ...(p.steps || []).map((x) => x.person?.accountId || x.personId)].filter(Boolean);
  const people = {};
  for (const id of new Set(ids)) people[id] = (await displayName(id)) || 'Someone';
  let proc;
  try {
    proc = normalizeProcess(p, { teams: Object.keys(TEAMS), people, key: p.key || null });
  } catch (e) {
    throw new F.FlowError(e.message);
  }
  const list = (current.playbooks || []).filter((x) => x.key !== proc.key);
  if (list.length >= 20) throw new F.FlowError('Up to 20 processes. Remove one first.');
  const next = { ...current, playbooks: [...list, proc] };
  await store.saveSettings(next);
  return next.playbooks;
}));

resolver.define('deleteProcess', wrap(async (req) => {
  await requireAdmin();
  const current = { ...F.DEFAULT_SETTINGS, ...((await store.getSettings()) || {}) };
  const next = { ...current, playbooks: (current.playbooks || []).filter((x) => x.key !== req.payload?.key) };
  await store.saveSettings(next);
  return next.playbooks;
}));

resolver.define('saveSettings', wrap(async (req) => {
  const p = req.payload || {};
  await requireAdmin(p.projectKey);
  const current = { ...F.DEFAULT_SETTINGS, ...((await store.getSettings()) || {}) };
  const technicians = {};
  for (const [team, accountId] of Object.entries(p.technicians || {})) {
    if (!TEAMS[team] || !accountId) continue;
    technicians[team] = { accountId, displayName: (await displayName(accountId)) || 'Assignee' };
  }
  const next = {
    ...current,
    projectKey: p.projectKey ?? current.projectKey,
    technicians: p.technicians ? technicians : current.technicians,
    managerAccountId: p.managerAccountId ?? current.managerAccountId,
    reminderHours: Math.max(0, Math.min(168, Number(p.reminderHours ?? current.reminderHours) || 0)),
    maxReminders: Math.max(0, Math.min(5, Number(p.maxReminders ?? current.maxReminders) || 0)),
    stepHours: Math.max(1, Math.min(336, Number(p.stepHours ?? current.stepHours) || 24)),
    rushHours: Math.max(1, Math.min(336, Number(p.rushHours ?? current.rushHours) || 4)),
    aiEnabled: p.aiEnabled ?? current.aiEnabled ?? false,
    contractChecks: Array.isArray(p.contractChecks) ? p.contractChecks.map((c) => String(c).trim()).filter(Boolean).slice(0, 30) : current.contractChecks,
    translateTo: Array.isArray(p.translateTo) ? p.translateTo.map((c) => String(c).trim()).filter(Boolean).slice(0, 4) : current.translateTo,
  };
  await store.saveSettings(next);
  return next;
}));

// Pick a request type an employee can use with one sentence: only summary/description required.
// Prefers a generic intake type; skips form-heavy ones (the stock Facilities form has 5 required fields).
async function findDeskAndType(projectKey) {
  const cached = await kvs.get(`meta:deskType:${projectKey}`);
  if (cached?.desk && cached?.type) return cached;
  const found = await findDeskAndTypeUncached(projectKey);
  await kvs.set(`meta:deskType:${projectKey}`, { desk: { id: found.desk.id, projectKey }, type: { id: found.type.id, name: found.type.name } });
  return found;
}

async function findDeskAndTypeUncached(projectKey) {
  const H = { headers: { Accept: 'application/json' } };
  const desksRes = await api.asUser().requestJira(route`/rest/servicedeskapi/servicedesk?limit=50`, H);
  const desk = desksRes.ok ? ((await desksRes.json()).values || []).find((d) => d.projectKey === projectKey) : null;
  if (!desk) throw new F.FlowError(`No service project with key ${projectKey} found (or you can't see it).`);
  const rtRes = await api.asUser().requestJira(route`/rest/servicedeskapi/servicedesk/${desk.id}/requesttype?limit=50`, H);
  const types = rtRes.ok ? (await rtRes.json()).values || [] : [];
  // Prefer a generic intake type (any team can use it), then repair types, then anything simple.
  const score = (t) => (/emailed request|general|ask a question|get help|get it help|other request/i.test(t.name) ? 0 : /maint|repair|fix|broken|fault/i.test(t.name) ? 1 : /request|help|question/i.test(t.name) ? 2 : 3);
  const ordered = [...types].sort((a, b) => score(a) - score(b));
  for (const t of ordered) {
    const fRes = await api.asUser().requestJira(route`/rest/servicedeskapi/servicedesk/${desk.id}/requesttype/${t.id}/field`, H);
    if (!fRes.ok) continue;
    const required = ((await fRes.json()).requestTypeFields || []).filter((f) => f.required).map((f) => f.fieldId);
    if (required.every((id) => id === 'summary' || id === 'description')) return { desk, type: t };
  }
  throw new F.FlowError('No request type in this project accepts just a summary and description. Add a simple request type that asks only for a summary and description, then try again.');
}

async function createRequest(desk, type, summary, description) {
  const res = await api.asUser().requestJira(route`/rest/servicedeskapi/request`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ serviceDeskId: desk.id, requestTypeId: type.id, requestFieldValues: { summary: summary.slice(0, 250), description } }),
  });
  if (!res.ok) {
    await kvs.delete(`meta:deskType:${desk.projectKey}`);
    throw new F.FlowError(`Jira refused the request (${res.status}): ${(await res.text()).slice(0, 200)}`);
  }
  return (await res.json()).issueKey;
}

// One click for single-person test sites (judges): you are every technician and the manager.
resolver.define('assignAllToMe', wrap(async (req) => {
  await requireAdmin();
  const current = { ...F.DEFAULT_SETTINGS, ...((await store.getSettings()) || {}) };
  const me = { accountId: req.context.accountId, displayName: (await displayName(req.context.accountId)) || 'Assignee' };
  const technicians = Object.fromEntries(Object.keys(TEAMS).map((t) => [t, me]));
  const next = { ...current, technicians, managerAccountId: me.accountId };
  await store.saveSettings(next);
  return next;
}));

// One click for judges: fill the chosen service project with synthetic employee requests (by department).
resolver.define('createSamples', wrap(async (req) => {
  await requireAdmin();
  const settings = (await store.getSettings()) || {};
  if (!settings.projectKey) throw new F.FlowError('Pick your service project in Settings first.');
  const packs = (req.payload?.packs || []).filter((k) => SAMPLE_PACKS[k]);
  const samples = packs.length ? packs.flatMap((k) => SAMPLE_PACKS[k].requests) : ALL_SAMPLES;
  const { desk, type } = await findDeskAndType(settings.projectKey);
  const created = [];
  const failed = [];
  for (const s of samples) {
    try {
      created.push(await createRequest(desk, type, s.summary, `${s.description}\n\n(Synthetic demo data — Maple & Co. is a fictional company.)`));
    } catch (e) {
      failed.push(e.message);
    }
  }
  if (!created.length) throw new F.FlowError(failed[0] || 'No requests were created.');
  const known = (await kvs.get('meta:sampleKeys')) || [];
  await kvs.set('meta:sampleKeys', [...new Set([...known, ...created])]);
  return { created, requestType: type.name, failed: failed.length };
}));

// Start over: forget every tracked request (Jira issues stay as they are). Handy before a demo.
resolver.define('clearTracked', wrap(async () => {
  await requireAdmin();
  const all = await store.listTickets();
  for (const t of all) await store.deleteTicket(t.key);
  return { cleared: all.length };
}));

// Undo the example packs: delete the Jira requests Tiko created as examples, and forget them.
// Only keys Tiko itself recorded when loading examples are touched.
resolver.define('removeSamples', wrap(async () => {
  await requireAdmin();
  const keys = (await kvs.get('meta:sampleKeys')) || [];
  let deleted = 0;
  const failed = [];
  for (const key of keys) {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}`, { method: 'DELETE' });
    if (res.ok || res.status === 404) deleted += res.ok ? 1 : 0;
    else failed.push(`${key} (${res.status})`);
    await store.deleteTicket(key);
  }
  await kvs.set('meta:sampleKeys', failed.map((f) => f.split(' ')[0]));
  return { deleted, failed };
}));

// One click for testers: a bot (Tiko's app account, labelled as a test bot) tries to close an example
// request, the way an AI agent or automation rule would. With the validator, Jira refuses and leaves a
// note for the ask queue; without it, the close goes through. Either way Tiko then asks the requester,
// at once rather than at the next five-minute run.
const TEST_BOT = 'A test bot (from Tiko settings)';
resolver.define('botTriesToClose', wrap(async () => {
  await requireAdmin();
  const keys = (await kvs.get('meta:sampleKeys')) || [];
  const open = [];
  for (const key of keys) {
    const t = await store.getTicket(key);
    if (t && ['dispatched', 'needs_help', 'reopened'].includes(t.stage) && !t.steps) open.push(t);
  }
  if (!open.length) throw new F.FlowError('No example request is open right now. Load the examples first (section 6), or wait a few seconds for Tiko to route them.');
  const t = open.find((x) => /kitchen tap/i.test(x.text || '')) || open[0];
  const d = deps('app');
  await store.deleteAsk(t.key);
  const r = await d.jira.transitionTo(t.key, 'done');
  const refused = !!(await kvs.get(`ask:${t.key}`));
  if (r.skipped && !refused) throw new F.FlowError(`The bot found no way to Done on ${t.key}. Try another request, or close it with an automation rule (guide section 4).`);
  await store.deleteAsk(t.key);
  await F.closedInJira(d, t.key, { actorId: await appAccountId(), actorName: TEST_BOT, actorType: 'app', refused });
  return { key: t.key, summary: t.triage?.summaryEn || t.text, refused };
}));

resolver.define('runRemindersNow', wrap(async () => {
  await requireAdmin();
  return F.runReminders(deps('app'), { force: true });
}));
resolver.define('letADayPass', wrap(async () => {
  await requireAdmin();
  return F.letTimePass(deps('app'), { hours: 24 });
}));

resolver.define('reviewContract', wrap(async (req) => {
  const name = await displayName(req.context.accountId);
  return publicTicket(await F.reviewContractCheck(deps('app'), teamKeyFrom(req), { name }, req.payload?.agree !== false, req.payload?.note || ''), req.context.accountId);
}));

export const ui = resolver.getDefinitions();

// ---------------- Rovo agent actions (also exposed as MCP tools) ----------------

function input(payload, name) {
  return payload?.[name] ?? payload?.inputs?.[name];
}

// Rovo and MCP calls run as the person asking. Tiko's store holds every request's text, so before it
// answers it asks Jira, as that person, which requests they can see, and leaves the rest out.
// If Jira can't be asked, it says nothing rather than everything.
const H_JSON = { Accept: 'application/json', 'Content-Type': 'application/json' };

async function visibleKeys() {
  const { projectKey } = (await store.getSettings()) || {};
  if (!projectKey) return new Set();
  const keys = new Set();
  let nextPageToken;
  for (let page = 0; page < 20; page += 1) {
    const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: H_JSON,
      body: JSON.stringify({ jql: `project = "${projectKey}"`, fields: ['key'], maxResults: 500, ...(nextPageToken ? { nextPageToken } : {}) }),
    });
    if (!res.ok) throw new Error(`Jira said ${res.status}`);
    const body = await res.json();
    for (const i of body.issues || []) keys.add(i.key);
    if (!body.nextPageToken) break;
    nextPageToken = body.nextPageToken;
  }
  return keys;
}

async function canSee(key) {
  if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(key)) return false;
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=summary`, { headers: { Accept: 'application/json' } });
  return res.ok;
}

const NOT_YOURS = (key) => `${key} is not tracked by Tiko, or you can't see it in Jira.`;

function line(t) {
  const tr = (TEAMS[t.triage?.team] || TEAMS.general).label;
  if (t.steps) {
    const c = t.steps.filter((x) => x.status === 'confirmed').length;
    const pending = t.steps.filter((x) => x.status !== 'confirmed').map((x) => `${x.title} (${x.status})`).join('; ');
    return `${t.key} · Process ${t.playbookLabel || PLAYBOOKS[t.playbook]?.label || ''} · ${c}/${t.steps.length} steps ${t.signOff === 'lead' ? 'done' : 'confirmed'} · ${F.STAGES[t.stage]} · now with ${nowWith(t)}${pending ? ` · still to do: ${pending}` : ''} · "${(t.text || '').split('\n')[0].slice(0, 80)}"`;
  }
  return `${t.key} · ${tr}${t.triage?.category ? ` / ${t.triage.category}` : ''} · ${t.triage?.urgency} · ${F.STAGES[t.stage]} · visit ${t.attempts}${t.technician?.displayName ? ` · ${t.technician.displayName}` : ''} · "${(t.text || '').split('\n')[0].slice(0, 80)}"`;
}

export async function actionRaiseRequest(payload) {
  const sentence = String(input(payload, 'message') || '').trim();
  if (!sentence) return 'Please tell me what you need, in one sentence.';
  const settings = (await store.getSettings()) || {};
  if (!settings.projectKey) return 'Tiko is not set up yet: an admin needs to choose the service project on the Tiko page.';
  let issueKey;
  try {
    const { desk, type } = await findDeskAndType(settings.projectKey);
    issueKey = await createRequest(desk, type, sentence, sentence);
  } catch (e) {
    return `I couldn't file it: ${e.message}`;
  }
  for (let i = 0; i < 6; i += 1) {
    const t = await store.getTicket(issueKey);
    if (t) return `Filed ${issueKey}. ${line(t)}. The requester will be asked to confirm before it closes.`;
    await new Promise((r) => setTimeout(r, 500));
  }
  return `Filed ${issueKey}. Tiko is routing it now; the requester will be asked to confirm before it closes.`;
}

export async function actionListRequests(payload) {
  const filter = String(input(payload, 'filter') || 'open').toLowerCase();
  let visible;
  try {
    visible = await visibleKeys();
  } catch (e) {
    return `I couldn't check which requests you can see in Jira (${e.message}), so I won't list any.`;
  }
  const all = (await store.listTickets()).filter((t) => visible.has(t.key));
  const pick = {
    open: (t) => F.OPEN_STAGES.includes(t.stage),
    unverified: (t) => ['awaiting_requester', 'closed_unconfirmed'].includes(t.stage),
    // anything that came back after a "done", including ones since confirmed
    reopened: (t) => t.attempts > 1 || (t.steps || []).some((x) => x.attempts > 1),
    emergency: (t) => t.triage?.urgency === 'emergency' && t.stage !== 'verified',
    // "urgent" means urgent or emergency, still open
    urgent: (t) => ['urgent', 'emergency'].includes(t.triage?.urgency) && F.OPEN_STAGES.includes(t.stage),
    all: () => true,
  }[filter] || ((t) => F.OPEN_STAGES.includes(t.stage));
  const team = String(input(payload, 'team') || '').toLowerCase();
  const teamKey = Object.keys(TEAMS).find((k) => k === team || TEAMS[k].label.toLowerCase().includes(team));
  const rows = all
    .filter(pick)
    .filter((t) => !team || !teamKey || t.triage?.team === teamKey).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 25);
  const m = F.metrics(all);
  const head = `Confirmed by requesters: ${m.doneThenConfirmed} of ${m.technicianSaidFixed} requests marked done (${m.confirmedByRequester} confirmed in all)${m.verifiedRate != null ? ` (${m.verifiedRate}%)` : ''}. Reopened: ${m.reopened}. Waiting for requesters: ${m.waitingForRequester}.${cardLine(m.reportCard)}`;
  return rows.length ? `${head}\n${rows.length} ${filter} request(s):\n${rows.map(line).join('\n')}` : `${head}\nNo ${filter} requests.`;
}

export async function actionGetRequest(payload) {
  const key = String(input(payload, 'issueKey') || '').trim().toUpperCase();
  if (!key) return 'Which request? Give me its key, for example HELP-24.';
  const t = (await canSee(key)) && (await store.getTicket(key));
  if (!t) return NOT_YOURS(key);
  const last = t.history.slice(-5).map((h) => `${h.at.slice(0, 16).replace('T', ' ')} ${h.type}${h.note ? ` (${h.note})` : ''}`).join('; ');
  return `${line(t)}. Triage: ${t.triage.reason} History: ${last}`;
}

export async function actionRedispatch(payload) {
  const key = String(input(payload, 'issueKey') || '').trim().toUpperCase();
  const reason = String(input(payload, 'reason') || '');
  if (!(await canSee(key))) return NOT_YOURS(key);
  try {
    const t = await F.redispatch(deps('app'), key, { name: 'Rovo agent' }, reason);
    return `Sent ${key} back out (visit ${t.attempts})${t.technician?.displayName ? ` to ${t.technician.displayName}` : ''}.`;
  } catch (e) {
    return e.message;
  }
}

export async function actionConfirmRequest(payload, context) {
  const key = String(input(payload, 'issueKey') || '').trim().toUpperCase();
  const fixed = String(input(payload, 'fixed')).toLowerCase() === 'true' || input(payload, 'fixed') === true;
  const note = String(input(payload, 'note') || '');
  // Who is confirming comes only from the platform's identity for this call, never from the action's inputs,
  // so no caller (an agent, an MCP client) can name someone else as the confirmer.
  const actorId = F.callerAccountId(context);
  try {
    const t = await F.requesterAnswer(deps('app'), key, { actorId, fixed, note, via: 'rovo' });
    return fixed ? `Thanks — ${key} is confirmed fixed and closed.` : `Got it — ${key} is reopened and sent back out (visit ${t.attempts}).`;
  } catch (e) {
    return e.message;
  }
}

// ---------------- contract checks (the AI work runs in Rovo, on the customer's Rovo allowance) ----------------

export async function actionGetContract(payload) {
  const key = String(input(payload, 'issueKey') || '').trim().toUpperCase();
  if (!key) return 'Which request? Give me its key, for example HELP-24.';
  const ticket = (await canSee(key)) && (await store.getTicket(key));
  if (!ticket) return NOT_YOURS(key);
  let c;
  try {
    c = await deps('app').jira.getContractText(key);
  } catch (e) {
    return `I couldn't read ${key}: ${e.message}`;
  }
  if (!c.text || c.text.length < 40) {
    return `I couldn't find the contract's words on ${key}.${c.unreadable ? ` "${c.unreadable}" is a file type I can't read yet: attach it as .docx or .txt, or paste the text into the request.` : ' Attach it as .docx or .txt, or paste the text into the request.'}`;
  }
  const { checks, languages } = await F.contractSettings(deps('app'));
  return C.checkBrief({ key, summary: c.summary, contract: c.text, source: c.source, checks, languages });
}

export async function actionSaveContractCheck(payload) {
  const key = String(input(payload, 'issueKey') || '').trim().toUpperCase();
  const translations = {};
  for (const [field, lang] of [['translationEnglish', 'English'], ['translationChinese', 'Chinese'], ['translationOther', String(input(payload, 'otherLanguage') || 'Other')]]) {
    const v = input(payload, field);
    if (v) translations[lang] = String(v);
  }
  if (!(await canSee(key))) return NOT_YOURS(key);
  try {
    const t = await F.saveContractCheck(deps('app'), key, { items: input(payload, 'items'), sourceLanguage: String(input(payload, 'sourceLanguage') || ''), translations });
    const n = C.tally(t.contractCheck.items);
    return `Saved on ${key}: ${n.ok} ok, ${n.warn} to look at, ${n.missing} missing${Object.keys(t.contractCheck.translations).length ? `, with ${Object.keys(t.contractCheck.translations).join(' and ')} translations` : ''}. The legal team sees it in the Tiko panel and decides; the request still closes only when the requester confirms.`;
  } catch (e) {
    return `I couldn't save the check: ${e.message}`;
  }
}
