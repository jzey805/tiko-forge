// The real Jira adapter (src/lib/jira.js) against an in-memory fake of the Jira REST API.
// The fake enforces Tiko's workflow validator the way the real one works: Jira asks Tiko's close-gate
// function (closeAllowed over Tiko's own storage), whoever makes the transition.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeJiraClient, adfToText } from '../src/lib/jira.js';
import * as F from '../src/lib/flow.js';

const cat = { Open: 'new', 'In progress': 'indeterminate', Assessment: 'indeterminate', Review: 'indeterminate', 'Waiting for customer': 'indeterminate', Resolved: 'done', Done: 'done', Canceled: 'done', Declined: 'done' };
const to = (name) => ({ id: name, name, statusCategory: { key: cat[name] } });
const RESOLUTION = { resolution: { required: true, hasDefaultValue: false, allowedValues: [{ id: '10', name: "Won't do" }, { id: '11', name: 'Done' }] } };

// Simple service request workflow, with Cancel listed first so a naive "first done transition" would cancel.
const IT_FLOW = {
  Open: [
    { id: '91', name: 'Cancel request', to: to('Canceled') },
    { id: '11', name: 'Start progress', to: to('In progress') },
    { id: '31', name: 'Wait for customer', to: to('Waiting for customer') },
    { id: '21', name: 'Resolve', to: to('Resolved'), fields: RESOLUTION },
  ],
  'In progress': [
    { id: '31', name: 'Wait for customer', to: to('Waiting for customer') },
    { id: '21', name: 'Resolve', to: to('Resolved'), fields: RESOLUTION },
  ],
  'Waiting for customer': [
    { id: '41', name: 'Back to work', to: to('In progress') },
    { id: '21', name: 'Resolve', to: to('Resolved'), fields: RESOLUTION },
  ],
  Resolved: [{ id: '51', name: 'Reopen', to: to('In progress') }],
};

// Multi-step workflow (like the stock Facilities template): Open -> Assessment -> Review -> Resolved, Decline everywhere.
const FACILITIES_FLOW = {
  Open: [{ id: '1', name: 'Decline', to: to('Declined') }, { id: '2', name: 'Start assessment', to: to('Assessment') }],
  Assessment: [{ id: '3', name: 'Decline', to: to('Declined') }, { id: '4', name: 'Send to review', to: to('Review') }],
  Review: [{ id: '5', name: 'Decline', to: to('Declined') }, { id: '6', name: 'Resolve', to: to('Resolved') }],
};

// validator: a function (key) => allowed, like Tiko's close-gate function, or false for no validator.
function fakeJira({ flow = IT_FLOW, validator = false, jsmComments = true, reopenOnce = false } = {}) {
  const issues = {};
  const calls = [];
  const res = (status, body) => new Response(body == null ? null : JSON.stringify(body), { status });
  const issue = (key) =>
    (issues[key] ||= { status: 'Open', props: {}, comments: [], labels: [], assignee: null, resolution: null, reopened: false, summary: 'My payslip is missing overtime', reporter: 'emp-1' });

  // A direct REST call, the way a person, an automation rule, a bot or an AI agent would close a request.
  function transition(key, id, fields) {
    const i = issue(key);
    const t = (flow[i.status] || []).find((x) => x.id === id);
    if (!t) return res(400, { errorMessages: ['Transition not available'] });
    for (const [f, spec] of Object.entries(t.fields || {})) if (spec.required && !fields?.[f]) return res(400, { errors: { [f]: 'required' } });
    if (validator && cat[t.to.name] === 'done' && !validator(key)) {
      return res(400, { errorMessages: ['Only the person who asked can close this request.'] });
    }
    i.status = t.to.name;
    if (fields?.resolution) i.resolution = fields.resolution.id;
    if (reopenOnce && cat[i.status] === 'done' && !i.reopened) {
      i.reopened = true; // an automation rule reopening it a moment later
      i.status = 'In progress';
    }
    return res(204);
  }

  async function requestJira(r, opts = {}) {
    const path = r.value_ ?? String(r);
    const method = opts.method || 'GET';
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push([method, path]);
    let m;
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/properties\/([^/?]+)$/)) && method === 'PUT') {
      issue(m[1]).props[m[2]] = body;
      return res(200, {});
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/transitions/))) {
      const i = issue(m[1]);
      if (method === 'GET') return res(200, { transitions: flow[i.status] || [] });
      return transition(m[1], body.transition.id, body.fields);
    }
    if ((m = path.match(/^\/rest\/servicedeskapi\/request\/([^/?]+)\/comment$/))) {
      if (!jsmComments) return res(404, { errorMessage: 'not a service request' });
      issue(m[1]).comments.push({ text: body.body, public: body.public, via: 'jsm' });
      return res(201, {});
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/comment$/))) {
      const internal = (body.properties || []).some((p) => p.key === 'sd.public.comment' && p.value.internal);
      const mentions = [];
      (function walk(n) { if (!n) return; if (n.type === 'mention') mentions.push(n.attrs.id); (n.content || []).forEach(walk); })(body.body);
      issue(m[1]).comments.push({ text: adfToText(body.body).trim(), public: !internal, via: 'jira', ...(mentions.length ? { mentions } : {}) });
      return res(201, {});
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\/assignee$/))) {
      issue(m[1]).assignee = body.accountId;
      return res(204);
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)$/)) && method === 'PUT') {
      issue(m[1]).labels.push(...body.update.labels.map((l) => l.add));
      return res(204);
    }
    if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/?]+)\?/))) {
      const i = issue(m[1]);
      return res(200, {
        key: m[1],
        id: '100',
        fields: {
          summary: i.summary,
          description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Worked 6 extra hours.' }] }] },
          reporter: { accountId: i.reporter, displayName: 'Mia' },
          project: { key: 'HELP' },
          status: { name: i.status, statusCategory: { key: cat[i.status] } },
        },
      });
    }
    return res(404, { errorMessages: [`fake has no ${method} ${path}`] });
  }
  return { requestJira, issue, transition, calls };
}

const noSleep = { sleep: async () => {} };

test('adapter: a close never picks Cancel, and fills the resolution with "Done"', async () => {
  const fake = fakeJira();
  const jira = makeJiraClient(fake.requestJira, noSleep);
  const r = await jira.transitionTo('HELP-1', 'done');
  assert.equal(r.to, 'Resolved');
  assert.equal(fake.issue('HELP-1').status, 'Resolved');
  assert.equal(fake.issue('HELP-1').resolution, '11');
});

test('adapter: walks a multi-step workflow forward to Resolved and never declines', async () => {
  const fake = fakeJira({ flow: FACILITIES_FLOW });
  const jira = makeJiraClient(fake.requestJira, noSleep);
  const r = await jira.transitionTo('FAC-1', 'done');
  assert.equal(fake.issue('FAC-1').status, 'Resolved');
  assert.equal(r.steps, 3);
});

test('adapter: a transition that needs a field Tiko cannot fill is skipped, not forced', async () => {
  const flow = { Open: [{ id: '7', name: 'Resolve', to: to('Resolved'), fields: { customfield_1: { required: true, hasDefaultValue: false } } }] };
  const fake = fakeJira({ flow });
  const r = await makeJiraClient(fake.requestJira, noSleep).transitionTo('HELP-2', 'done');
  assert.equal(r.skipped, true);
  assert.equal(fake.issue('HELP-2').status, 'Open');
});

test('adapter: if an automation rule reopens the request after Tiko closes it, Tiko closes it again once', async () => {
  const fake = fakeJira({ reopenOnce: true });
  const r = await makeJiraClient(fake.requestJira, noSleep).transitionTo('HELP-3', 'done');
  assert.equal(r.reclosed, true);
  assert.equal(fake.issue('HELP-3').status, 'Resolved');
});

test('adapter: "waiting" and "open" pick the matching status', async () => {
  const fake = fakeJira();
  const jira = makeJiraClient(fake.requestJira, noSleep);
  await jira.transitionTo('HELP-4', 'open');
  assert.equal(fake.issue('HELP-4').status, 'In progress');
  await jira.transitionTo('HELP-4', 'waiting');
  assert.equal(fake.issue('HELP-4').status, 'Waiting for customer');
});

test('adapter: with the gate shut, the validator refuses the close and Tiko does not get round it', async () => {
  const fake = fakeJira({ validator: () => false });
  const jira = makeJiraClient(fake.requestJira, noSleep);
  const r = await jira.transitionTo('HELP-5', 'done');
  assert.equal(r.skipped, true);
  assert.notEqual(cat[fake.issue('HELP-5').status], 'done');
});

test('adapter: comments go through JSM first; on a plain Jira issue an internal note stays internal', async () => {
  const jsm = fakeJira();
  const a = makeJiraClient(jsm.requestJira, noSleep);
  await a.publicComment('HELP-7', 'Tiko here');
  assert.deepEqual(jsm.issue('HELP-7').comments[0], { text: 'Tiko here', public: true, via: 'jsm' });

  const plain = fakeJira({ jsmComments: false });
  const b = makeJiraClient(plain.requestJira, noSleep);
  await b.internalComment('HELP-8', 'note for the team');
  await b.publicComment('HELP-8', 'note for the requester');
  assert.deepEqual(plain.issue('HELP-8').comments.map((c) => [c.public, c.via]), [[false, 'jira'], [true, 'jira']]);
});

test('adapter: getIssue turns the description into plain text and reads the reporter', async () => {
  const fake = fakeJira();
  const i = await makeJiraClient(fake.requestJira, noSleep).getIssue('HELP-9');
  assert.equal(i.description, 'Worked 6 extra hours.');
  assert.equal(i.reporterId, 'emp-1');
  assert.equal(i.status, 'Open');
});

// End to end: Tiko's real flow + real adapter + fake Jira with the validator on.
function store(settings) {
  const tickets = new Map();
  const gates = new Map();
  return {
    // What Jira's call to Tiko's close-gate function sees (sync, for the fake Jira).
    allows: (key, now) => F.closeAllowed(tickets.get(key), gates.get(key), now),
    getGate: async (k) => gates.get(k) ?? null,
    setGate: async (k, v) => gates.set(k, structuredClone(v)),
    getTicket: async (k) => (tickets.has(k) ? structuredClone(tickets.get(k)) : null),
    saveTicket: async (t) => tickets.set(t.key, structuredClone(t)),
    listTickets: async () => [...tickets.values()].map((t) => structuredClone(t)),
    getSettings: async () => settings,
  };
}

test('end to end: an AI agent cannot close early; the requester confirming closes it', async () => {
  const settings = { technicians: { hr: { accountId: 'hr-1', displayName: 'Ana (People)' } }, managerAccountId: 'lead', reminderHours: 24, maxReminders: 2 };
  const now = () => new Date('2026-12-11T09:00:00Z');
  const st = store(settings);
  const fake = fakeJira({ validator: (key) => st.allows(key, now()) });
  const deps = { jira: makeJiraClient(fake.requestJira, noSleep), store: st, llmChat: null, now };

  await F.triageIssue(deps, 'HELP-28');
  assert.equal((await st.getGate('HELP-28')).allowed, false);
  assert.equal(fake.issue('HELP-28').assignee, 'hr-1');

  // An agent (or a rule, a bot, a person) tries to close it through the REST API.
  const agent = fake.transition('HELP-28', '21', { resolution: { id: '11' } });
  assert.equal(agent.status, 400);
  assert.equal(fake.issue('HELP-28').status, 'Open');

  await F.markFixed(deps, 'HELP-28', { name: 'Ana (People)' });
  assert.equal(fake.issue('HELP-28').status, 'Waiting for customer');
  assert.equal((await st.getGate('HELP-28')).allowed, false);

  await F.requesterAnswer(deps, 'HELP-28', { actorId: 'emp-1', fixed: true });
  assert.equal(fake.issue('HELP-28').status, 'Resolved');
  assert.equal(fake.issue('HELP-28').resolution, '11');
  assert.equal((await st.getGate('HELP-28')).allowed, false, 'gate shut again after the close');
});

test('end to end: the gate lives in Tiko\'s storage, so anyone with edit rights cannot open it', async () => {
  const settings = { technicians: {}, reminderHours: 24, maxReminders: 2 };
  const now = () => new Date('2026-12-11T09:00:00Z');
  const st = store(settings);
  const fake = fakeJira({ validator: (key) => st.allows(key, now()) });
  const deps = { jira: makeJiraClient(fake.requestJira, noSleep), store: st, llmChat: null, now };
  await F.triageIssue(deps, 'HELP-40');
  // An agent with edit rights writes what the old validator read, then tries to close.
  const put = await fake.requestJira('/rest/api/3/issue/HELP-40/properties/tiko-close', { method: 'PUT', body: JSON.stringify({ allowed: true, at: now().toISOString() }) });
  assert.ok(put.ok);
  assert.equal(fake.transition('HELP-40', '21', { resolution: { id: '11' } }).status, 400);
  assert.equal(fake.issue('HELP-40').status, 'Open');
});

test('end to end: someone other than the requester cannot confirm, so the request stays open', async () => {
  const settings = { technicians: {}, reminderHours: 24, maxReminders: 2 };
  const now = () => new Date('2026-12-11T09:00:00Z');
  const st = store(settings);
  const fake = fakeJira({ validator: (key) => st.allows(key, now()) });
  const deps = { jira: makeJiraClient(fake.requestJira, noSleep), store: st, llmChat: null, now };
  await F.triageIssue(deps, 'HELP-29');
  await F.markFixed(deps, 'HELP-29', {});
  await assert.rejects(F.requesterAnswer(deps, 'HELP-29', { actorId: 'someone-else', fixed: true }));
  assert.notEqual(cat[fake.issue('HELP-29').status], 'done');
});

test('end to end, no validator: a bot closes a request in a workflow with no waiting status; Tiko moves it out of Done and says so', async () => {
  // Like the stock "Questions for HR" workflow: To Do -> In Progress -> Done, and Reopen back to In Progress.
  const flow = {
    Open: [{ id: '81', name: 'Start', to: to('In progress') }],
    'In progress': [{ id: '121', name: 'Resolved', to: to('Done') }],
    Done: [{ id: '131', name: 'Reopen', to: to('In progress') }],
  };
  const fake = fakeJira({ flow, validator: false });
  const deps = { jira: makeJiraClient(fake.requestJira, noSleep), store: store({ technicians: {}, reminderHours: 24, maxReminders: 2 }), llmChat: null, now: () => new Date('2026-12-12T09:00:00Z') };
  await F.triageIssue(deps, 'HELP-31');
  fake.transition('HELP-31', '81');
  assert.equal(fake.transition('HELP-31', '121').status, 204, 'no validator: the bot close goes through');
  const t = await F.closedInJira(deps, 'HELP-31', { actorId: 'automation', actorName: 'Automation for Jira', actorType: 'app' });
  assert.equal(fake.issue('HELP-31').status, 'In progress');
  assert.equal(t.closedEarly.kind, 'agent');
  assert.ok(fake.issue('HELP-31').labels.includes('tiko-agent-closed'));
  const notes = fake.issue('HELP-31').comments;
  assert.match(notes.filter((c) => !c.public).at(-1).text, /moved it back out of Done/);
  assert.match(notes.at(-1).text, /Automation for Jira \(an app account/);
  assert.equal(F.metrics([t]).agentClosed, 1);
});

test('adapter: a hand-off note @mentions the person, stays internal, and keeps the text', async () => {
  const fake = fakeJira({ flow: {}, validator: false });
  const jira = makeJiraClient(fake.requestJira, noSleep);
  await jira.mentionNote('HELP-40', 'Your turn: "Budget agreed".\nPress Done when it is finished.', ['fin-1']);
  const c = fake.issue('HELP-40').comments[0];
  assert.equal(c.public, false);
  assert.deepEqual(c.mentions, ['fin-1']);
  assert.match(c.text, /Your turn: "Budget agreed"/);
});


test('end to end: an AI agent\'s refused close still counts as "it says done": Tiko asks the requester', async () => {
  const settings = { technicians: {}, reminderHours: 24, maxReminders: 2 };
  const now = () => new Date('2026-12-12T09:00:00Z');
  const st = store(settings);
  const refusedBy = [];
  const fake = fakeJira({ validator: (key) => st.allows(key, now()) || (refusedBy.push(key), false) });
  const deps = { jira: makeJiraClient(fake.requestJira, noSleep), store: st, llmChat: null, now };
  await F.triageIssue(deps, 'HELP-41');

  assert.equal(fake.transition('HELP-41', '21', { resolution: { id: '11' } }).status, 400);
  assert.deepEqual(refusedBy, ['HELP-41']);
  // What Tiko's ask queue does a few minutes after the refusal: ask the requester.
  const t = await F.closedInJira(deps, 'HELP-41', { actorId: 'bot-1', actorName: 'Resolver bot', actorType: 'app', refused: true });
  assert.equal(t.stage, 'awaiting_requester');
  assert.equal(t.closedEarly.kind, 'agent');
  assert.equal(fake.issue('HELP-41').status, 'Waiting for customer');
  assert.ok(fake.issue('HELP-41').labels.includes('tiko-agent-closed'));
  assert.ok(fake.issue('HELP-41').comments.some((c) => /tried to close this/.test(JSON.stringify(c))));

  // A second refused try while Tiko is already asking changes nothing.
  assert.deepEqual(await F.closedInJira(deps, 'HELP-41', { actorId: 'bot-1', actorType: 'app', refused: true }), { ignored: 'already asking' });

  // The requester says yes: Tiko closes it, and it counts as an AI agent's close the requester accepted.
  await F.requesterAnswer(deps, 'HELP-41', { actorId: 'emp-1', fixed: true });
  assert.equal(fake.issue('HELP-41').status, 'Resolved');
  assert.ok(fake.issue('HELP-41').labels.includes('tiko-confirmed'));
  const m = F.metrics(await st.listTickets());
  assert.equal(m.agentClosed, 1);
  assert.equal(m.agentConfirmed, 1);
});
