// The request lifecycle. Pure logic: every side effect goes through `deps`, so it can be tested
// without Jira. The rule the whole app is built around: whoever handles a request can say "done",
// but only the person who asked can close it.
import { classify, interpretReply } from './classify.js';
import * as M from './messages.js';
import { playbooksOf, matchPlaybook, buildSteps } from './playbooks.js';
import * as C from './contract.js';
import { reportCard } from './scorecard.js';

export const STAGES = {
  dispatched: 'Dispatched',
  needs_help: 'Assignee needs help',
  awaiting_requester: 'Waiting for requester',
  reopened: 'Reopened by requester',
  verified: 'Confirmed by requester',
  closed_unconfirmed: 'Closed, not confirmed',
  not_request: 'Not a request',
};

export const OPEN_STAGES = ['dispatched', 'needs_help', 'reopened'];

// Who closed a request in Jira: 'agent' is any app account (an AI agent, a bot, an automation rule),
// 'requester' is the person who asked, 'person' is anyone else.
export function closerKind(ticket, { actorId, actorType }) {
  if (actorType === 'app') return 'agent';
  if (actorId && actorId === deciderId(ticket)) return 'requester';
  return 'person';
}

// Who says a request is done: the person who asked, or, for a process signed off by a lead, that lead.
export function deciderId(ticket) {
  return ticket.signOff === 'lead' ? ticket.approver?.accountId || null : ticket.reporterId || null;
}

// A step still to do: its turn has come ('open') or it waits for the step before ('waiting').
const pending = (x) => x.status === 'open' || x.status === 'waiting';

export const DEFAULT_SETTINGS = {
  projectKey: '',
  technicians: {}, // team -> { accountId, displayName }
  managerAccountId: null,
  reminderHours: 24,
  maxReminders: 2,
  stepHours: 24, // how long a step can wait before Tiko nudges whoever has it
  rushHours: 4, // the same for a rush: an urgent request, or one someone made a rush
  maxStepNudges: 2, // then Tiko stops: the step stays on the lead's "Stuck now" list instead of filling inboxes
  playbooks: [], // the team's own processes (Settings)
  contractChecks: null, // null = the built-in checks in contract.js
  translateTo: null, // null = English and Chinese
};

function event(deps, type, by, note) {
  return { at: deps.now().toISOString(), type, by: by || 'tiko', note: note || null };
}

async function settingsOf(deps) {
  return { ...DEFAULT_SETTINGS, ...((await deps.store.getSettings()) || {}) };
}

function pickTechnician(settings, team) {
  return settings.technicians?.[team] || settings.technicians?.general || null;
}

// Walk the Jira workflow to a done status. Returns false when the workflow needs a step
// Tiko can't take (an approval, a required field), so the requester is told the truth.
// The thank-you comment goes BEFORE the transition: many service projects have a rule that
// reopens a done request when a comment arrives, which would undo the requester's confirmation.
// The label tiko-confirmed makes "the person who asked said yes" searchable in JQL, e.g.
// labels = tiko-agent-closed AND labels = tiko-confirmed: an AI agent's closes the requester accepted.
async function thankAndClose(deps, ticket, language) {
  await safe(() => deps.jira.addLabels(ticket.key, ['tiko-confirmed']));
  await safe(() => deps.jira.publicComment(ticket.key, M.thanksVerified({ key: ticket.key, language })));
  await safe(() => deps.jira.letRulesRun?.());
  const r = await moveTo(deps, ticket.key, 'done');
  const closed = !(r && (r.skipped || r.error));
  ticket.jiraClosed = closed;
  if (!closed) {
    ticket.history.push(event(deps, 'jira_not_closed', 'tiko', 'workflow needs another step (e.g. approval)'));
    await safe(() => deps.jira.internalComment(ticket.key, M.thanksVerified({ key: ticket.key, language, closed: false })));
  }
  return closed;
}

// Close gate. When it refuses someone (a person, a rule, a bot, an AI agent), that is still them saying
// "done": Tiko asks the requester (closedInJira with refused, from the ask queue in index.js). Tiko's workflow validator ("Only the requester closes it") is a Forge function that
// calls closeAllowed below. The gate's state lives in Tiko's own storage, which no Jira user, rule,
// bot or AI agent can write to: an issue property or a field could be set by anyone with edit rights.
// The gate is shut for every request Tiko tracks, and opened only for the moment Tiko itself closes
// one the requester confirmed (or that went unanswered after the reminders).
// Without the validator on the workflow, Tiko still moves an early close back (closedInJira).
export const GATE_OPEN_MS = 2 * 60 * 1000;

export function closeAllowed(ticket, gate, now = new Date(), actorId = null) {
  if (!ticket || ticket.stage === 'not_request') return true; // not a request Tiko tracks
  if (actorId && actorId === deciderId(ticket)) return true; // the person who asked closing it is their yes
  if (!gate?.allowed || !gate.at) return false;
  const age = new Date(now).getTime() - new Date(gate.at).getTime();
  return age >= 0 && age < GATE_OPEN_MS;
}

async function setGate(deps, key, allowed) {
  await safe(() => deps.store.setGate(key, { allowed, at: deps.now().toISOString() }));
}

async function moveTo(deps, key, kind) {
  if (kind !== 'done') return safe(() => deps.jira.transitionTo(key, kind));
  await setGate(deps, key, true);
  const r = await safe(() => deps.jira.transitionTo(key, 'done'));
  await setGate(deps, key, false);
  return r;
}

// An internal note that @mentions people, so Jira notifies them. Falls back to a plain internal note.
async function notify(deps, key, text, accountIds = []) {
  const ids = [...new Set(accountIds.filter(Boolean))];
  if (ids.length && deps.jira.mentionNote) {
    const r = await safe(() => deps.jira.mentionNote(key, text, ids));
    if (!r?.error) return;
  }
  await safe(() => deps.jira.internalComment(key, text));
}

async function safe(fn) {
  try {
    return await fn();
  } catch (e) {
    return { error: e?.message || String(e) };
  }
}

export async function triageIssue(deps, issueKey, { force = false } = {}) {
  const existing = await deps.store.getTicket(issueKey);
  if (existing && !force) return existing;
  const issue = await deps.jira.getIssue(issueKey);
  const desc = (issue.description || '').trim();
  const same = desc && desc.replace(/\s+/g, ' ') === (issue.summary || '').trim().replace(/\s+/g, ' ');
  const text = [issue.summary, same ? '' : desc]
    .filter(Boolean)
    .join('\n')
    .split('\n')
    .filter((l) => !/^\(synthetic demo data/i.test(l.trim()))
    .join('\n')
    .trim();
  const triage = await classify(text, deps.llmChat);
  const settings = await settingsOf(deps);

  const ticket = {
    key: issue.key,
    issueId: issue.id,
    text: text.slice(0, 1000),
    reporterId: issue.reporterId || null,
    reporterName: issue.reporterName || null,
    createdAt: deps.now().toISOString(),
    triage,
    attempts: 1,
    remindersSent: 0,
    history: [event(deps, 'reported', issue.reporterName || 'requester', text.slice(0, 200))],
  };

  if (!triage.isRequest) {
    ticket.stage = 'not_request';
    ticket.technician = null;
    ticket.history.push(event(deps, 'not_request', 'tiko', triage.reason));
    await safe(() => deps.jira.internalComment(issue.key, M.internalTriage(triage)));
    await safe(() => deps.jira.publicComment(issue.key, M.notARequest(triage)));
    if (settings.managerAccountId) await safe(() => deps.jira.assign(issue.key, settings.managerAccountId));
    await deps.store.saveTicket(ticket);
    return ticket;
  }

  // A process: the company's own steps. Built-in ones start every step at once and the requester confirms
  // each; a team's own can run in order, telling each person when it's their turn, and end with a lead's sign-off.
  const book = playbooksOf(settings);
  const playbook = matchPlaybook(text, book);
  if (playbook) {
    const pb = book[playbook];
    triage.team = pb.owner || 'general';
    triage.category = pb.label;
    ticket.playbook = playbook;
    ticket.playbookLabel = pb.label;
    ticket.ordered = !!pb.ordered;
    ticket.signOff = pb.signOff === 'lead' ? 'lead' : 'requester';
    ticket.approver = ticket.signOff === 'lead' ? pb.lead || null : null;
    const reporter = issue.reporterId ? { accountId: issue.reporterId, displayName: issue.reporterName || 'The person who asked' } : null;
    ticket.steps = buildSteps(pb, { pickAssignee: (team) => pickTechnician(settings, team), reporter, at: ticket.createdAt });
    ticket.stage = 'dispatched';
    const owner = pickTechnician(settings, triage.team);
    ticket.technician = owner;
    ticket.history.push(event(deps, 'triaged', 'tiko', `Process: ${pb.label} · ${ticket.steps.length} steps${ticket.ordered ? ' in order' : ''} · ${triage.urgency}`));
    if (!ticket.ordered && owner?.accountId) await safe(() => deps.jira.assign(issue.key, owner.accountId));
    await safe(() => deps.jira.addLabels(issue.key, ['tiko', `tiko-sop-${playbook}`, `tiko-${triage.urgency}`]));
    await setGate(deps, issue.key, false);
    await safe(() => deps.jira.internalComment(issue.key, M.internalPlaybook({ label: pb.label, steps: ticket.steps, ordered: ticket.ordered })));
    await safe(() => deps.jira.publicComment(issue.key, M.notedPlaybook({ key: issue.key, label: pb.label, zh: pb.zh, steps: ticket.steps, ordered: ticket.ordered, approverName: ticket.approver?.displayName, language: triage.language })));
    if (ticket.ordered) await handOff(deps, ticket, ticket.steps[0], null);
    await deps.store.saveTicket(ticket);
    return ticket;
  }

  const tech = pickTechnician(settings, triage.team);
  ticket.stage = 'dispatched';
  ticket.technician = tech;
  ticket.history.push(event(deps, 'triaged', 'tiko', `${triage.team} · ${triage.category} · ${triage.urgency} · ${triage.source}`));
  if (tech?.accountId) {
    await safe(() => deps.jira.assign(issue.key, tech.accountId));
    ticket.history.push(event(deps, 'dispatched', 'tiko', tech.displayName || tech.accountId));
  }
  await safe(() => deps.jira.addLabels(issue.key, ['tiko', `tiko-${triage.team}`, `tiko-${triage.urgency}`]));
  await setGate(deps, issue.key, false);
  await safe(() => deps.jira.internalComment(issue.key, M.internalTriage(triage)));
  const noted = M.noted({ key: issue.key, team: triage.team, category: triage.category, urgency: triage.urgency, assigneeName: tech?.displayName, language: triage.language });
  const notice = triage.urgency === 'emergency' ? `\n\n${M.emergencyNotice(triage.language)}` : '';
  await safe(() => deps.jira.publicComment(issue.key, noted + notice));
  await deps.store.saveTicket(ticket);
  return ticket;
}

function requireTicket(ticket, key) {
  if (!ticket) throw new FlowError(`${key} is not tracked by Tiko yet.`);
  return ticket;
}

export class FlowError extends Error {}

export async function markFixed(deps, issueKey, actor = {}) {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  if (ticket.steps) throw new FlowError(`${issueKey} is a playbook request: mark each step done instead.`);
  if (!OPEN_STAGES.includes(ticket.stage)) {
    throw new FlowError(`${issueKey} is "${STAGES[ticket.stage]}", so it can't be marked done now.`);
  }
  ticket.stage = 'awaiting_requester';
  ticket.fixedAt = deps.now().toISOString();
  ticket.lastNudgeAt = ticket.fixedAt;
  ticket.remindersSent = 0;
  if (!ticket.technician && actor.accountId) ticket.technician = { accountId: actor.accountId, displayName: actor.name || 'Assignee' };
  ticket.history.push(event(deps, 'technician_fixed', actor.name || 'assignee'));
  await moveTo(deps, issueKey, 'waiting');
  await safe(() =>
    deps.jira.publicComment(issueKey, M.askRequester({ key: issueKey, assigneeName: ticket.technician?.displayName || actor.name, attempt: ticket.attempts, language: ticket.triage.language })),
  );
  await deps.store.saveTicket(ticket);
  return ticket;
}

// The request reached a done status in Jira, and not through Tiko (Tiko's own changes don't trigger
// this). If the requester closed it themselves, that is their confirmation. Anyone else, and above all
// an AI agent or automation, has only said "done": Tiko moves it back to waiting and asks the requester.
export async function closedInJira(deps, issueKey, { actorId, actorName, actorType, refused = false } = {}) {
  const ticket = await deps.store.getTicket(issueKey);
  if (!ticket) return { ignored: 'not tracked' };
  if (['verified', 'closed_unconfirmed', 'not_request'].includes(ticket.stage)) return { ignored: `stage ${ticket.stage}` };
  // Jira refused the close and Tiko is already asking the requester: nothing new to ask.
  if (refused && ticket.stage === 'awaiting_requester') return { ignored: 'already asking' };
  const kind = closerKind(ticket, { actorId, actorType });
  const now = deps.now().toISOString();
  if (kind === 'requester') {
    ticket.stage = 'verified';
    ticket.verifiedAt = now;
    if (ticket.steps) for (const x of ticket.steps) if (x.status !== 'confirmed') { x.status = 'confirmed'; x.confirmedAt = now; }
    ticket.history.push(event(deps, 'requester_confirmed', ticket.reporterName || 'requester', 'closed it themselves'));
    await deps.store.saveTicket(ticket);
    return ticket;
  }
  ticket.closedEarly = { by: actorName || null, kind, at: now, sentBack: false, refused };
  const how = refused ? 'tried to close it; Jira refused' : kind === 'agent' ? 'AI agent / automation' : 'before the requester confirmed';
  ticket.history.push(event(deps, 'closed_in_jira', actorName || (kind === 'agent' ? 'an app' : 'someone'), kind === 'agent' && refused ? `AI agent / automation ${how}` : how));
  if (ticket.steps) {
    for (const x of ticket.steps) if (pending(x)) { x.status = 'done'; x.doneAt = now; }
  }
  ticket.stage = 'awaiting_requester';
  ticket.fixedAt = now;
  ticket.lastNudgeAt = now;
  ticket.remindersSent = 0;
  // Out of the done status, so nothing counts it as finished yet. Some workflows have no direct way
  // from done to waiting, so go through an open status first.
  // Moving out of done is what matters; a workflow with no waiting status stays in its open status.
  const moved = (x) => !!x && !x.skipped && !x.error;
  let movedBack = moved(await moveTo(deps, issueKey, 'waiting'));
  if (!movedBack) {
    movedBack = moved(await moveTo(deps, issueKey, 'open'));
    if (movedBack) await moveTo(deps, issueKey, 'waiting');
  }
  await safe(() => deps.jira.addLabels(issueKey, [kind === 'agent' ? 'tiko-agent-closed' : 'tiko-closed-early']));
  await safe(() => deps.jira.internalComment(issueKey, M.internalClosedEarly({ closerName: actorName, kind, movedBack, refused })));
  await safe(() => deps.jira.publicComment(issueKey, M.askAfterClose({ key: issueKey, closerName: actorName, kind, language: ticket.triage.language })));
  await deps.store.saveTicket(ticket);
  return ticket;
}

// ---- contract checks ----
export async function contractSettings(deps) {
  const s = await settingsOf(deps);
  return { checks: s.contractChecks?.length ? s.contractChecks : C.DEFAULT_CHECKS, languages: s.translateTo?.length ? s.translateTo : C.DEFAULT_LANGUAGES };
}

// Tiko's Rovo agent read the contract against the team's checks: keep the result on the request,
// note it for the team, and leave the decision with the legal team and, at the end, the requester.
export async function saveContractCheck(deps, issueKey, { items, sourceLanguage = '', translations = {}, by = 'Tiko (Rovo)' }) {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  const { checks, languages } = await contractSettings(deps);
  const parsed = Array.isArray(items) ? items : C.parseItems(items, checks);
  if (!parsed.length) throw new FlowError('No checks came back. Send one line per check: "ok | <check> | <note>".');
  const tr = Object.fromEntries(Object.entries(translations).filter(([, v]) => v && String(v).trim()).map(([k, v]) => [k, String(v).trim()]));
  ticket.contractCheck = { at: deps.now().toISOString(), by, items: parsed, sourceLanguage, translations: tr, checksUsed: checks.length, reviewed: null };
  const t = C.tally(parsed);
  ticket.history.push(event(deps, 'contract_checked', by, `${t.ok} ok · ${t.warn} to look at · ${t.missing} missing`));
  await safe(() => deps.jira.addLabels(issueKey, ['tiko-contract-checked']));
  await safe(() => deps.jira.internalComment(issueKey, C.internalReport({ items: parsed, sourceLanguage, languages: Object.keys(tr).length ? Object.keys(tr) : null })));
  await deps.store.saveTicket(ticket);
  return ticket;
}

// Someone on the legal team has read Tiko's first pass. It is their call, not the AI's.
export async function reviewContractCheck(deps, issueKey, actor = {}, agree = true, note = '') {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  if (!ticket.contractCheck) throw new FlowError(`${issueKey} has no contract check yet.`);
  ticket.contractCheck.reviewed = { by: actor.name || 'legal', at: deps.now().toISOString(), agree, note: note || null };
  ticket.history.push(event(deps, 'contract_reviewed', actor.name || 'legal', agree ? 'agreed with the check' : `changed the check${note ? `: ${note}` : ''}`));
  await deps.store.saveTicket(ticket);
  return ticket;
}

// ---- SOP steps ----
function findStep(ticket, stepId) {
  const step = (ticket.steps || []).find((x) => x.id === stepId);
  if (!step) throw new FlowError(`Step "${stepId}" is not part of ${ticket.key}.`);
  return step;
}

async function closeIfAllConfirmed(deps, ticket) {
  if (!ticket.steps.every((x) => x.status === 'confirmed')) return false;
  ticket.stage = 'verified';
  ticket.verifiedAt = deps.now().toISOString();
  if (ticket.signOff === 'lead') ticket.history.push(event(deps, 'lead_signed_off', ticket.approver?.displayName || 'the lead', 'every step done'));
  else ticket.history.push(event(deps, 'requester_confirmed', ticket.reporterName || 'requester', 'every step confirmed'));
  await thankAndClose(deps, ticket, ticket.triage.language);
  return true;
}

// A step's turn has come. Whoever has it is told in Jira (an @mention, and the request is assigned to
// them), so nobody has to ask "is it my turn?" or "where is it?". A step that belongs to the person who
// asked is told to them on the portal instead.
// The rush lane: urgent requests, and any request someone marks as a rush (like a late passenger's sticker).
export function isRush(t) {
  return !!t?.rush || ['urgent', 'emergency'].includes(t?.triage?.urgency);
}

function nextWaiting(ticket, step) {
  return ticket.steps.slice(ticket.steps.indexOf(step) + 1).find((x) => x.status === 'waiting') || null;
}

// Rush lane: tell the owner of the step after `step` that it's coming, unless it's the same person or the requester.
async function headsUp(deps, ticket, step) {
  if (!ticket.ordered || !isRush(ticket)) return;
  const next = nextWaiting(ticket, step);
  const id = next?.owner !== 'requester' ? next?.assignee?.accountId : null;
  if (!id || id === step.assignee?.accountId || next.headsUpAt) return;
  next.headsUpAt = deps.now().toISOString();
  ticket.history.push(event(deps, 'heads_up', 'tiko', `${next.title} → ${next.assignee.displayName || 'next owner'}`));
  await notify(deps, ticket.key, M.comingUp({ step: next, current: step }), [id]);
}

async function handOff(deps, ticket, step, prev, prevBy) {
  const now = deps.now().toISOString();
  step.status = 'open';
  step.openedAt = now;
  const who = step.assignee?.displayName || M.teamLabel(step.team);
  ticket.history.push(event(deps, 'handed_off', 'tiko', `${step.title} → ${who}`));
  if (step.owner === 'requester') {
    await safe(() => deps.jira.publicComment(ticket.key, M.yourTurnRequester({ key: ticket.key, step, prev, prevBy, language: ticket.triage.language, rush: isRush(ticket) })));
    await headsUp(deps, ticket, step);
    return;
  }
  if (step.assignee?.accountId) {
    ticket.technician = step.assignee;
    await safe(() => deps.jira.assign(ticket.key, step.assignee.accountId));
  }
  await notify(deps, ticket.key, M.yourTurn({ step, prev, prevBy, rush: isRush(ticket) }), [step.assignee?.accountId]);
  await headsUp(deps, ticket, step);
}

// Someone puts a request in the rush lane after it started: whoever has a step now is told, the next person
// gets a heads-up, and from now on Tiko nudges after rushHours instead of stepHours.
export async function setRush(deps, issueKey, { on = true, name = null } = {}) {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  if (!OPEN_STAGES.includes(ticket.stage)) throw new FlowError(`${issueKey} is "${STAGES[ticket.stage]}", so there's nothing left to rush.`);
  const settings = await settingsOf(deps);
  ticket.rush = !!on;
  ticket.history.push(event(deps, on ? 'rush_on' : 'rush_off', name || 'someone'));
  if (on) {
    await safe(() => deps.jira.addLabels(issueKey, ['tiko-rush']));
    const hours = Number(settings.rushHours) || 4;
    for (const st of (ticket.steps || []).filter((x) => x.status === 'open')) {
      if (st.owner === 'requester') await safe(() => deps.jira.publicComment(issueKey, M.yourTurnRequester({ key: issueKey, step: st, language: ticket.triage.language, rush: true })));
      else await notify(deps, issueKey, M.rushNow({ step: st, hours, by: name }), [st.assignee?.accountId]);
      await headsUp(deps, ticket, st);
    }
    if (!ticket.steps && ticket.technician?.accountId) await notify(deps, issueKey, M.rushNow({ step: { title: ticket.triage.category || 'This request' }, hours, by: name }), [ticket.technician.accountId]);
  }
  await deps.store.saveTicket(ticket);
  return ticket;
}

// Someone marks their step done. If the person who asked decides, they're asked to confirm it; if a lead
// signs the process off, the step is simply done. Either way, in an ordered process the next step starts.
export async function markStepDone(deps, issueKey, stepId, actor = {}) {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  const step = findStep(ticket, stepId);
  if (step.status === 'waiting') {
    const before = ticket.steps.slice(0, ticket.steps.indexOf(step)).filter(pending).pop();
    throw new FlowError(`It isn't the turn of "${step.title}" yet${before ? `: "${before.title}" comes first` : ''}.`);
  }
  if (step.status !== 'open') throw new FlowError(`"${step.title}" is already ${step.status}.`);
  const now = deps.now().toISOString();
  const by = actor.name || step.assignee?.displayName || M.teamLabel(step.team);
  if (step.signoff) {
    if (ticket.approver?.accountId && actor.accountId !== ticket.approver.accountId) throw new FlowError(`Only ${ticket.approver.displayName || 'the lead'} can sign this off.`);
    const open = ticket.steps.filter((x) => x !== step && x.status !== 'confirmed');
    if (open.length) throw new FlowError(`Sign-off comes last: "${open[0].title}" isn't done yet.`);
    step.status = 'confirmed';
    step.doneAt = now;
    step.confirmedAt = now;
    await closeIfAllConfirmed(deps, ticket);
    await deps.store.saveTicket(ticket);
    return ticket;
  }
  ticket.history.push(event(deps, 'step_done', by, step.title));
  const next = ticket.ordered ? ticket.steps.find((x) => x.status === 'waiting') : null;
  // When the next step is the requester's own, their "your turn" message says it all: don't also say "next: you".
  const nextForMessage = next && next.owner !== 'requester' ? next : null;
  if (ticket.signOff === 'lead') {
    step.status = 'confirmed';
    step.doneAt = now;
    step.confirmedAt = now;
    await safe(() => deps.jira.publicComment(issueKey, M.stepProgress({ key: issueKey, step, by, next: nextForMessage, language: ticket.triage.language })));
  } else {
    step.status = 'done';
    step.doneAt = now;
    if (!ticket.steps.some(pending)) {
      ticket.stage = 'awaiting_requester';
      ticket.fixedAt = now;
      ticket.lastNudgeAt = ticket.fixedAt;
      ticket.remindersSent = 0;
    }
    await safe(() => deps.jira.publicComment(issueKey, M.askStep({ key: issueKey, step, who: by, next: nextForMessage, language: ticket.triage.language })));
  }
  if (next) await handOff(deps, ticket, next, step, by);
  await deps.store.saveTicket(ticket);
  return ticket;
}

// The person who asked marks a step that is theirs (e.g. "make the changes") done, from the portal.
export async function requesterStepDone(deps, issueKey, stepId, { actorId, name } = {}) {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  const step = findStep(ticket, stepId);
  if (step.owner !== 'requester') throw new FlowError(`"${step.title}" is for ${step.assignee?.displayName || 'the team'} to mark done.`);
  if (!ticket.reporterId || actorId !== ticket.reporterId) throw new FlowError('Only the person who raised this request can mark their own step done.');
  return markStepDone(deps, issueKey, stepId, { accountId: actorId, name: name || ticket.reporterName });
}

// The requester confirms one step, or sends it back to that team.
export async function confirmStep(deps, issueKey, stepId, { actorId, ok, note = '', via = 'portal' }) {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  if (!ticket.reporterId || actorId !== ticket.reporterId) throw new FlowError('Only the person who raised this request can confirm it.');
  if (ticket.signOff === 'lead') throw new FlowError(`${ticket.approver?.displayName || 'The lead'} signs this one off, so there's nothing to confirm step by step.`);
  const step = findStep(ticket, stepId);
  if (step.status !== 'done') throw new FlowError(`"${step.title}" isn't waiting for your confirmation.`);
  if (ok) {
    step.status = 'confirmed';
    step.confirmedAt = deps.now().toISOString();
    ticket.history.push(event(deps, 'step_confirmed', ticket.reporterName || 'requester', step.title));
    if (!(await closeIfAllConfirmed(deps, ticket)) && !ticket.steps.some(pending)) ticket.stage = 'awaiting_requester';
  } else {
    step.status = 'open';
    step.attempts += 1;
    step.doneAt = null;
    ticket.attempts = Math.max(ticket.attempts, step.attempts);
    ticket.stage = 'reopened';
    if (ticket.closedEarly) ticket.closedEarly.sentBack = true;
    ticket.history.push(event(deps, 'step_reopened', ticket.reporterName || 'requester', `${step.title}${note ? ` — ${note}` : ''}`));
    await safe(() => deps.jira.addLabels(issueKey, ['tiko-reopened']));
    await safe(() => deps.jira.internalComment(issueKey, `"${step.title}" sent back to ${step.assignee?.displayName || step.team} by the requester${note ? `: "${note}"` : '.'}`));
    await safe(() => deps.jira.publicComment(issueKey, M.stepReopened({ key: issueKey, step, language: ticket.triage.language })));
  }
  await deps.store.saveTicket(ticket);
  return ticket;
}

export async function needHelp(deps, issueKey, actor = {}, note = '') {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  if (!OPEN_STAGES.includes(ticket.stage)) {
    throw new FlowError(`${issueKey} is "${STAGES[ticket.stage]}", so help can't be requested now.`);
  }
  const settings = await settingsOf(deps);
  ticket.stage = 'needs_help';
  if (ticket.triage.urgency === 'routine') ticket.triage.urgency = 'urgent';
  ticket.history.push(event(deps, 'needs_help', actor.name || 'assignee', note));
  await safe(() => deps.jira.addLabels(issueKey, ['tiko-needs-help']));
  await safe(() => deps.jira.internalComment(issueKey, M.internalNeedHelp({ assigneeName: actor.name || ticket.technician?.displayName, note })));
  if (settings.managerAccountId) await safe(() => deps.jira.assign(issueKey, settings.managerAccountId));
  await deps.store.saveTicket(ticket);
  return ticket;
}

// The requester's answer. `actorId` must be the person who reported it.
// Requests where it's this person's turn to say "sorted" or "not yet": for the portal's "Waiting for you" list.
export function waitingFor(tickets, accountId) {
  if (!accountId) return [];
  return tickets
    .filter((t) => t && t.stage === 'awaiting_requester' && !t.steps && t.reporterId === accountId)
    .sort((a, b) => String(a.fixedAt || a.createdAt || '').localeCompare(String(b.fixedAt || b.createdAt || '')))
    .map((t) => ({
      key: t.key,
      summary: (t.text || '').split('\n')[0].slice(0, 120),
      saidDoneBy: t.closedEarly?.by || t.technician?.displayName || 'The team',
      byAgent: t.closedEarly?.kind === 'agent',
      attempts: t.attempts || 1,
    }));
}

export async function requesterAnswer(deps, issueKey, { actorId, fixed, note = '', via = 'portal' }) {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  if (!ticket.reporterId || actorId !== ticket.reporterId) {
    throw new FlowError('Only the person who raised this request can confirm it.');
  }
  if (ticket.steps) {
    const waiting = ticket.steps.filter((x) => x.status === 'done');
    if (!waiting.length) throw new FlowError(`${issueKey} has no steps waiting for your confirmation yet.`);
    if (!fixed) throw new FlowError('Tell me which step is not sorted: use the checklist on the request page, or name the step.');
    let t = ticket;
    for (const x of waiting) t = await confirmStep(deps, issueKey, x.id, { actorId, ok: true, note, via });
    return t;
  }
  const canAnswer = ticket.stage === 'awaiting_requester' || (ticket.stage === 'closed_unconfirmed' && !fixed);
  if (!canAnswer) {
    throw new FlowError(`${issueKey} isn't waiting for your answer right now.`);
  }
  const language = ticket.triage.language;
  if (fixed) {
    ticket.stage = 'verified';
    ticket.verifiedAt = deps.now().toISOString();
    ticket.history.push(event(deps, 'requester_confirmed', ticket.reporterName || 'requester', note || via));
    await thankAndClose(deps, ticket, language);
  } else {
    const settings = await settingsOf(deps);
    ticket.attempts += 1;
    ticket.stage = 'reopened';
    ticket.fixedAt = null;
    ticket.remindersSent = 0;
    const tech = ticket.technician || pickTechnician(settings, ticket.triage.team);
    ticket.technician = tech;
    if (ticket.closedEarly) ticket.closedEarly.sentBack = true;
    ticket.history.push(event(deps, 'requester_reopened', ticket.reporterName || 'requester', note || via));
    await moveTo(deps, issueKey, 'open');
    if (tech?.accountId) await safe(() => deps.jira.assign(issueKey, tech.accountId));
    await safe(() => deps.jira.addLabels(issueKey, ['tiko-reopened']));
    if (note) await safe(() => deps.jira.internalComment(issueKey, `Requester says it is not sorted yet: "${note}"`));
    await safe(() => deps.jira.publicComment(issueKey, M.reopened({ key: issueKey, attempt: ticket.attempts, assigneeName: tech?.displayName, language })));
  }
  await deps.store.saveTicket(ticket);
  return ticket;
}

// A comment arrived on the issue. If it's the requester answering our question, act on it.
export async function handleComment(deps, issueKey, comment) {
  const text = (comment.text || '').trim();
  if (!text) return { ignored: 'empty' };
  if (comment.authorType === 'app' || text.includes(M.SIGN.en) || text.includes(M.SIGN.zh) || text.startsWith('Tiko triage') || text.startsWith('Tiko SOP') || text.startsWith('Tiko playbook')) {
    return { ignored: 'own comment' };
  }
  const ticket = await deps.store.getTicket(issueKey);
  if (!ticket) return { ignored: 'not tracked' };
  if (ticket.reporterId && comment.authorId !== ticket.reporterId) return { ignored: 'not the requester' };
  const sopWaiting = ticket.steps && ticket.steps.some((x) => x.status === 'done');
  if (!sopWaiting && !['awaiting_requester', 'closed_unconfirmed'].includes(ticket.stage)) return { ignored: `stage ${ticket.stage}` };

  const verdict = await interpretReply(text, deps.llmChat);
  if (ticket.steps) {
    if (verdict === 'fixed' && ticket.steps.some((x) => x.status === 'done')) {
      await requesterAnswer(deps, issueKey, { actorId: comment.authorId, fixed: true, note: text.slice(0, 300), via: 'reply' });
      return { verdict };
    }
    await safe(() => deps.jira.publicComment(issueKey, M.useChecklist({ language: ticket.triage.language })));
    return { verdict: 'checklist' };
  }
  if (verdict === 'unclear' || (verdict === 'fixed' && ticket.stage === 'closed_unconfirmed')) {
    if (verdict === 'unclear') await safe(() => deps.jira.publicComment(issueKey, M.unclearReply({ language: ticket.triage.language })));
    return { verdict };
  }
  await requesterAnswer(deps, issueKey, { actorId: comment.authorId, fixed: verdict === 'fixed', note: text.slice(0, 300), via: 'reply' });
  return { verdict };
}

// Manager or agent sends a job back out (e.g. the requester phoned).
export async function redispatch(deps, issueKey, actor = {}, reason = '') {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  if (ticket.stage === 'not_request') throw new FlowError(`${issueKey} was not triaged as a request.`);
  const settings = await settingsOf(deps);
  if (['awaiting_requester', 'verified', 'closed_unconfirmed'].includes(ticket.stage)) ticket.attempts += 1;
  ticket.stage = 'reopened';
  ticket.fixedAt = null;
  ticket.remindersSent = 0;
  const tech = ticket.technician || pickTechnician(settings, ticket.triage.team);
  ticket.technician = tech;
  ticket.history.push(event(deps, 'redispatched', actor.name || 'manager', reason));
  await moveTo(deps, issueKey, 'open');
  if (tech?.accountId) await safe(() => deps.jira.assign(issueKey, tech.accountId));
  await safe(() => deps.jira.internalComment(issueKey, `Re-dispatched by ${actor.name || 'manager'}${reason ? `: ${reason}` : '.'}`));
  await deps.store.saveTicket(ticket);
  return ticket;
}

export async function setTechnicianForTicket(deps, issueKey, tech, actor = {}) {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  ticket.technician = tech;
  ticket.history.push(event(deps, 'reassigned', actor.name || 'manager', tech?.displayName));
  if (tech?.accountId) await safe(() => deps.jira.assign(issueKey, tech.accountId));
  await deps.store.saveTicket(ticket);
  return ticket;
}

// Scheduled. A step that has waited too long: its owner is nudged (and, the second time, the service desk
// lead too), so nobody has to chase it in chat. After maxStepNudges Tiko stops nudging that step; it
// stays on the lead's "Stuck now" list. A requester who hasn't answered: reminded, and after
// maxReminders the request closes as "not confirmed". `force` (Send reminders now) sends a reminder without
// waiting, but never closes a request early: the requester always gets the full wait to answer, unless an
// admin set the wait to 0 hours to try it out.
export async function runReminders(deps, { force = false } = {}) {
  const settings = await settingsOf(deps);
  const tickets = await deps.store.listTickets();
  const now = deps.now().getTime();
  const waitMs = Math.max(0, Number(settings.reminderHours) || 24) * 3600 * 1000;
  const normalMs = Math.max(1, Number(settings.stepHours) || 24) * 3600 * 1000;
  const rushMs = Math.max(1, Number(settings.rushHours) || 4) * 3600 * 1000;
  const maxNudges = Math.max(1, Number(settings.maxStepNudges ?? DEFAULT_SETTINGS.maxStepNudges) || DEFAULT_SETTINGS.maxStepNudges);
  const noWait = settings.reminderHours === 0;
  const done = { reminded: [], closed: [], nudgedSteps: [] };
  for (const t of tickets) {
    if (t.steps && OPEN_STAGES.includes(t.stage)) {
      let touched = false;
      const rush = isRush(t);
      const stepMs = rush ? rushMs : normalMs;
      for (const st of t.steps) {
        if (st.status !== 'open') continue;
        const opened = new Date(st.openedAt || t.createdAt).getTime();
        const since = new Date(st.nudgedAt || st.openedAt || t.createdAt).getTime();
        if (!force && now - since < stepMs) continue;
        if ((st.nudges || 0) >= maxNudges) continue;
        st.nudges = (st.nudges || 0) + 1;
        st.nudgedAt = deps.now().toISOString();
        const hours = Math.max(0, Math.round((now - opened) / 3600000));
        const escalate = st.nudges >= 2 && settings.managerAccountId;
        t.history.push(event(deps, 'step_nudged', 'tiko', `${st.title} · waiting ${hours}h${escalate ? ' · lead told' : ''}`));
        if (st.owner === 'requester') await safe(() => deps.jira.publicComment(t.key, M.requesterStepReminder({ key: t.key, step: st, language: t.triage.language })));
        else await notify(deps, t.key, M.stepWaiting({ step: st, hours, escalated: !!escalate, rush, last: st.nudges >= maxNudges }), [st.assignee?.accountId, escalate ? settings.managerAccountId : null]);
        done.nudgedSteps.push(`${t.key}: ${st.title}`);
        touched = true;
      }
      if (touched) await deps.store.saveTicket(t);
      continue;
    }
    if (t.stage !== 'awaiting_requester') continue;
    const last = new Date(t.lastNudgeAt || t.fixedAt).getTime();
    if (!force && now - last < waitMs) continue;
    if ((t.remindersSent || 0) < settings.maxReminders) {
      t.remindersSent = (t.remindersSent || 0) + 1;
      t.lastNudgeAt = deps.now().toISOString();
      t.history.push(event(deps, 'reminder_sent', 'tiko', `reminder ${t.remindersSent}`));
      await safe(() => deps.jira.publicComment(t.key, M.reminder({ key: t.key, language: t.triage.language })));
      done.reminded.push(t.key);
    } else {
      if (now - last < waitMs && !noWait) continue; // only a forced run gets here early
      t.stage = 'closed_unconfirmed';
      t.closedAt = deps.now().toISOString();
      t.history.push(event(deps, 'closed_unconfirmed', 'tiko'));
      // comment first: a 'reopen on comment' rule would undo the close otherwise
      await safe(() => deps.jira.publicComment(t.key, M.closedUnconfirmed({ key: t.key, language: t.triage.language })));
      await safe(() => deps.jira.letRulesRun?.());
      await moveTo(deps, t.key, 'done');
      done.closed.push(t.key);
    }
    await deps.store.saveTicket(t);
  }
  return done;
}

// Demo only: move the clock of every open step and every unanswered request back by `hours`, then
// run the reminders as the daily trigger would. Lets someone trying Tiko see a nudge without waiting a
// day. Each request it touches gets a history line saying so.
export async function letTimePass(deps, { hours = 24 } = {}) {
  const ms = Math.max(1, Math.min(336, Number(hours) || 24)) * 3600 * 1000;
  const back = (iso) => (iso ? new Date(new Date(iso).getTime() - ms).toISOString() : iso);
  const moved = [];
  for (const t of await deps.store.listTickets()) {
    let touched = false;
    if (t.steps && OPEN_STAGES.includes(t.stage)) {
      for (const st of t.steps) {
        if (st.status !== 'open') continue;
        st.openedAt = back(st.openedAt || t.createdAt);
        if (st.nudgedAt) st.nudgedAt = back(st.nudgedAt);
        touched = true;
      }
    } else if (t.stage === 'awaiting_requester') {
      t.fixedAt = back(t.fixedAt);
      if (t.lastNudgeAt) t.lastNudgeAt = back(t.lastNudgeAt);
      touched = true;
    }
    if (!touched) continue;
    t.history.push(event(deps, 'time_passed', 'demo', `clock moved back ${Math.round(ms / 3600000)}h`));
    await deps.store.saveTicket(t);
    moved.push(t.key);
  }
  return { moved, ...(await runReminders(deps)) };
}

function hoursBetween(a, b) {
  return (new Date(b).getTime() - new Date(a).getTime()) / 3600000;
}

// The numbers a service desk lead actually needs: how many "done" requests were really done.
// `now` and `stepHours` add where things are stuck right now (steps waiting longer than stepHours).
export function metrics(tickets, { now = null, stepHours = 24, rushHours = 4 } = {}) {
  const requests = tickets.filter((t) => t.stage !== 'not_request');
  const techSaidFixed = requests.filter((t) => t.history.some((h) => h.type === 'technician_fixed' || h.type === 'closed_in_jira') || (t.steps && !t.steps.some(pending)) || (t.steps && t.stage === 'verified'));
  const verified = requests.filter((t) => t.stage === 'verified');
  // A requester can confirm before the team presses Done (or close it themselves), so the rate is
  // taken over the requests a team marked done, never over all confirmations: it can't pass 100%.
  const doneThenConfirmed = techSaidFixed.filter((t) => t.stage === 'verified');
  const reopenedEver = requests.filter((t) => t.attempts > 1);
  const firstTime = verified.filter((t) => t.attempts === 1);
  const unconfirmed = requests.filter((t) => t.stage === 'closed_unconfirmed');
  const open = requests.filter((t) => OPEN_STAGES.includes(t.stage));
  const waiting = requests.filter((t) => t.stage === 'awaiting_requester');
  const times = verified.filter((t) => t.verifiedAt && t.createdAt).map((t) => hoursBetween(t.createdAt, t.verifiedAt));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
  const byTeam = {};
  for (const t of requests) {
    const k = t.triage.team || t.triage.trade || 'general';
    byTeam[k] = byTeam[k] || { total: 0, reopened: 0 };
    byTeam[k].total += 1;
    if (t.attempts > 1) byTeam[k].reopened += 1;
  }
  const card = reportCard(requests);
  // Hand-offs Tiko made: each one is a "your turn" nobody had to send in chat.
  const handoffs = requests.reduce((n, t) => n + t.history.filter((h) => h.type === 'handed_off').length, 0);
  const stuck = [];
  const at = now ? new Date(now).getTime() : null;
  if (at) {
    for (const t of open) {
      for (const st of t.steps || []) {
        if (st.status !== 'open') continue;
        const hours = (at - new Date(st.openedAt || t.createdAt).getTime()) / 3600000;
        const rush = isRush(t);
        if (hours >= (rush ? Number(rushHours) || 4 : Number(stepHours) || 24)) stuck.push({ key: t.key, step: st.title, who: st.assignee?.displayName || M.teamLabel(st.team), hours: Math.round(hours), nudges: st.nudges || 0, rush });
      }
    }
    stuck.sort((a, b) => b.hours - a.hours);
  }
  return {
    handoffs,
    stuck,
    // Every "done" an app account said, so these always match the report card's rows.
    agentClosed: card.total.saidDone,
    agentConfirmed: card.total.confirmed,
    agentSentBack: card.total.sentBack,
    reportCard: card.rows,
    closedEarly: requests.filter((t) => t.closedEarly).length,
    reported: requests.length,
    open: open.length,
    waitingForRequester: waiting.length,
    technicianSaidFixed: techSaidFixed.length,
    confirmedByRequester: verified.length,
    closedUnconfirmed: unconfirmed.length,
    reopened: reopenedEver.length,
    doneThenConfirmed: doneThenConfirmed.length,
    verifiedRate: pct(doneThenConfirmed.length, techSaidFixed.length),
    firstTimeFixRate: pct(firstTime.length, verified.length),
    medianHoursToVerified: times.length ? Math.round(times.sort((a, b) => a - b)[Math.floor(times.length / 2)] * 10) / 10 : null,
    emergencies: requests.filter((t) => t.triage.urgency === 'emergency').length,
    byTeam,
  };
}

// The account behind a Rovo action or MCP tool call, as the Forge platform reports it (the person using the agent).
// Never read from the action's inputs, so no caller can name someone else as the confirmer.
export function callerAccountId(context) {
  return context?.principal?.accountId || null;
}

// A queued ask whose Jira call failed: keep it for the next run, up to `max` tries, then drop it (null).
export function askAfterFailure(ask, max = 5) {
  const tries = (ask?.tries || 0) + 1;
  return tries >= max ? null : { ...ask, tries };
}
