// The request lifecycle. Pure logic: every side effect goes through `deps`, so it can be tested
// without Jira. The rule the whole app is built around: whoever handles a request can say "done",
// but only the person who asked can close it.
import { classify, interpretReply } from './classify.js';
import * as M from './messages.js';
import { PLAYBOOKS, matchPlaybook, buildSteps } from './playbooks.js';
import * as C from './contract.js';

export const STAGES = {
  dispatched: 'Dispatched',
  needs_help: 'Assignee needs help',
  awaiting_resident: 'Waiting for requester',
  reopened: 'Reopened by requester',
  verified: 'Confirmed by requester',
  closed_unconfirmed: 'Closed, not confirmed',
  not_repair: 'Not a request',
};

export const OPEN_STAGES = ['dispatched', 'needs_help', 'reopened'];

// Who closed a request in Jira: 'agent' is any app account (an AI agent, a bot, an automation rule),
// 'requester' is the person who asked, 'person' is anyone else.
export function closerKind(ticket, { actorId, actorType }) {
  if (actorType === 'app') return 'agent';
  if (actorId && actorId === ticket.reporterId) return 'requester';
  return 'person';
}

export const DEFAULT_SETTINGS = {
  projectKey: '',
  technicians: {}, // team -> { accountId, displayName }
  managerAccountId: null,
  reminderHours: 24,
  maxReminders: 2,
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
async function thankAndClose(deps, ticket, language) {
  await safe(() => deps.jira.publicComment(ticket.key, M.thanksVerified({ key: ticket.key, language })));
  const r = await moveTo(deps, ticket.key, 'done');
  const closed = !(r && (r.skipped || r.error));
  ticket.jiraClosed = closed;
  if (!closed) {
    ticket.history.push(event(deps, 'jira_not_closed', 'tiko', 'workflow needs another step (e.g. approval)'));
    await safe(() => deps.jira.internalComment(ticket.key, M.thanksVerified({ key: ticket.key, language, closed: false })));
  }
  return closed;
}

// Close gate: the issue property 'tiko-close' that Tiko's workflow validator ("Only the requester
// closes it") reads. It is shut while Tiko tracks a request, and opened only for the moment Tiko
// itself closes one the requester confirmed (or that went unanswered after the reminders).
// Without the validator on the workflow, Tiko still moves an early close back (closedInJira).
async function moveTo(deps, key, kind) {
  if (kind !== 'done') return safe(() => deps.jira.transitionTo(key, kind));
  await safe(() => deps.jira.setCloseGate(key, true));
  const r = await safe(() => deps.jira.transitionTo(key, 'done'));
  await safe(() => deps.jira.setCloseGate(key, false));
  return r;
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
    ticket.stage = 'not_repair';
    ticket.technician = null;
    ticket.history.push(event(deps, 'not_repair', 'tiko', triage.reason));
    await safe(() => deps.jira.internalComment(issue.key, M.internalTriage(triage)));
    await safe(() => deps.jira.publicComment(issue.key, M.notARequest(triage)));
    if (settings.managerAccountId) await safe(() => deps.jira.assign(issue.key, settings.managerAccountId));
    await deps.store.saveTicket(ticket);
    return ticket;
  }

  // A playbook request: split into steps, one per team, each confirmed by the requester.
  const playbook = matchPlaybook(text);
  if (playbook) {
    const pb = PLAYBOOKS[playbook];
    triage.team = pb.owner;
    triage.category = pb.label;
    ticket.playbook = playbook;
    ticket.steps = buildSteps(playbook, (team) => pickTechnician(settings, team));
    ticket.stage = 'dispatched';
    const owner = pickTechnician(settings, pb.owner);
    ticket.technician = owner;
    ticket.history.push(event(deps, 'triaged', 'tiko', `Playbook: ${pb.label} · ${ticket.steps.length} steps · ${triage.urgency}`));
    if (owner?.accountId) await safe(() => deps.jira.assign(issue.key, owner.accountId));
    await safe(() => deps.jira.addLabels(issue.key, ['tiko', `tiko-sop-${playbook}`, `tiko-${triage.urgency}`]));
    await safe(() => deps.jira.setCloseGate(issue.key, false));
    await safe(() => deps.jira.internalComment(issue.key, M.internalPlaybook({ label: pb.label, steps: ticket.steps })));
    await safe(() => deps.jira.publicComment(issue.key, M.notedPlaybook({ key: issue.key, label: pb.label, zh: pb.zh, steps: ticket.steps, language: triage.language })));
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
  await safe(() => deps.jira.setCloseGate(issue.key, false));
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
  ticket.stage = 'awaiting_resident';
  ticket.fixedAt = deps.now().toISOString();
  ticket.lastNudgeAt = ticket.fixedAt;
  ticket.remindersSent = 0;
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
export async function closedInJira(deps, issueKey, { actorId, actorName, actorType } = {}) {
  const ticket = await deps.store.getTicket(issueKey);
  if (!ticket) return { ignored: 'not tracked' };
  if (['verified', 'closed_unconfirmed', 'not_repair'].includes(ticket.stage)) return { ignored: `stage ${ticket.stage}` };
  const kind = closerKind(ticket, { actorId, actorType });
  const now = deps.now().toISOString();
  if (kind === 'requester') {
    ticket.stage = 'verified';
    ticket.verifiedAt = now;
    if (ticket.steps) for (const x of ticket.steps) if (x.status !== 'confirmed') { x.status = 'confirmed'; x.confirmedAt = now; }
    ticket.history.push(event(deps, 'resident_verified', ticket.reporterName || 'requester', 'closed it themselves'));
    await deps.store.saveTicket(ticket);
    return ticket;
  }
  ticket.closedEarly = { by: actorName || null, kind, at: now, sentBack: false };
  ticket.history.push(event(deps, 'closed_in_jira', actorName || (kind === 'agent' ? 'an app' : 'someone'), kind === 'agent' ? 'AI agent / automation' : 'before the requester confirmed'));
  if (ticket.steps) {
    for (const x of ticket.steps) if (x.status === 'open') { x.status = 'done'; x.doneAt = now; }
  }
  ticket.stage = 'awaiting_resident';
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
  await safe(() => deps.jira.internalComment(issueKey, M.internalClosedEarly({ closerName: actorName, kind, movedBack })));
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
  ticket.history.push(event(deps, 'resident_verified', ticket.reporterName || 'requester', 'every step confirmed'));
  await thankAndClose(deps, ticket, ticket.triage.language);
  return true;
}

// A team marks its own step done. The requester is asked to confirm that step.
export async function markStepDone(deps, issueKey, stepId, actor = {}) {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  const step = findStep(ticket, stepId);
  if (step.status !== 'open') throw new FlowError(`"${step.title}" is already ${step.status}.`);
  step.status = 'done';
  step.doneAt = deps.now().toISOString();
  ticket.history.push(event(deps, 'step_done', actor.name || step.assignee?.displayName || step.team, step.title));
  if (ticket.steps.every((x) => x.status !== 'open')) {
    ticket.stage = 'awaiting_resident';
    ticket.fixedAt = deps.now().toISOString();
    ticket.lastNudgeAt = ticket.fixedAt;
    ticket.remindersSent = 0;
  }
  await safe(() => deps.jira.publicComment(issueKey, M.askStep({ key: issueKey, step, who: actor.name || step.assignee?.displayName, language: ticket.triage.language })));
  await deps.store.saveTicket(ticket);
  return ticket;
}

// The requester confirms one step, or sends it back to that team.
export async function confirmStep(deps, issueKey, stepId, { actorId, ok, note = '', via = 'portal' }) {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  if (ticket.reporterId && actorId !== ticket.reporterId) throw new FlowError('Only the person who raised this request can confirm it.');
  const step = findStep(ticket, stepId);
  if (step.status !== 'done') throw new FlowError(`"${step.title}" isn't waiting for your confirmation.`);
  if (ok) {
    step.status = 'confirmed';
    step.confirmedAt = deps.now().toISOString();
    ticket.history.push(event(deps, 'step_confirmed', ticket.reporterName || 'requester', step.title));
    if (!(await closeIfAllConfirmed(deps, ticket)) && ticket.steps.every((x) => x.status !== 'open')) ticket.stage = 'awaiting_resident';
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
export async function residentAnswer(deps, issueKey, { actorId, fixed, note = '', via = 'portal' }) {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  if (ticket.reporterId && actorId !== ticket.reporterId) {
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
  const canAnswer = ticket.stage === 'awaiting_resident' || (ticket.stage === 'closed_unconfirmed' && !fixed);
  if (!canAnswer) {
    throw new FlowError(`${issueKey} isn't waiting for your answer right now.`);
  }
  const language = ticket.triage.language;
  if (fixed) {
    ticket.stage = 'verified';
    ticket.verifiedAt = deps.now().toISOString();
    ticket.history.push(event(deps, 'resident_verified', ticket.reporterName || 'requester', note || via));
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
    ticket.history.push(event(deps, 'resident_reopened', ticket.reporterName || 'requester', note || via));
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
  if (!sopWaiting && !['awaiting_resident', 'closed_unconfirmed'].includes(ticket.stage)) return { ignored: `stage ${ticket.stage}` };

  const verdict = await interpretReply(text, deps.llmChat);
  if (ticket.steps) {
    if (verdict === 'fixed' && ticket.steps.some((x) => x.status === 'done')) {
      await residentAnswer(deps, issueKey, { actorId: comment.authorId, fixed: true, note: text.slice(0, 300), via: 'reply' });
      return { verdict };
    }
    await safe(() => deps.jira.publicComment(issueKey, M.useChecklist({ language: ticket.triage.language })));
    return { verdict: 'checklist' };
  }
  if (verdict === 'unclear' || (verdict === 'fixed' && ticket.stage === 'closed_unconfirmed')) {
    if (verdict === 'unclear') await safe(() => deps.jira.publicComment(issueKey, M.unclearReply({ language: ticket.triage.language })));
    return { verdict };
  }
  await residentAnswer(deps, issueKey, { actorId: comment.authorId, fixed: verdict === 'fixed', note: text.slice(0, 300), via: 'reply' });
  return { verdict };
}

// Manager or agent sends a job back out (e.g. the requester phoned).
export async function redispatch(deps, issueKey, actor = {}, reason = '') {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  if (ticket.stage === 'not_repair') throw new FlowError(`${issueKey} was not triaged as a request.`);
  const settings = await settingsOf(deps);
  if (['awaiting_resident', 'verified', 'closed_unconfirmed'].includes(ticket.stage)) ticket.attempts += 1;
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

// Scheduled: nudge requesters who haven't answered; after maxReminders, close as "not confirmed".
export async function runReminders(deps, { force = false } = {}) {
  const settings = await settingsOf(deps);
  const tickets = await deps.store.listTickets();
  const now = deps.now().getTime();
  const waitMs = Math.max(0, Number(settings.reminderHours) || 24) * 3600 * 1000;
  const done = { reminded: [], closed: [] };
  for (const t of tickets) {
    if (t.stage !== 'awaiting_resident') continue;
    const last = new Date(t.lastNudgeAt || t.fixedAt).getTime();
    if (!force && now - last < waitMs) continue;
    if ((t.remindersSent || 0) < settings.maxReminders) {
      t.remindersSent = (t.remindersSent || 0) + 1;
      t.lastNudgeAt = deps.now().toISOString();
      t.history.push(event(deps, 'reminder_sent', 'tiko', `reminder ${t.remindersSent}`));
      await safe(() => deps.jira.publicComment(t.key, M.reminder({ key: t.key, language: t.triage.language })));
      done.reminded.push(t.key);
    } else {
      t.stage = 'closed_unconfirmed';
      t.closedAt = deps.now().toISOString();
      t.history.push(event(deps, 'closed_unconfirmed', 'tiko'));
      // comment first: a 'reopen on comment' rule would undo the close otherwise
      await safe(() => deps.jira.publicComment(t.key, M.closedUnconfirmed({ key: t.key, language: t.triage.language })));
      await moveTo(deps, t.key, 'done');
      done.closed.push(t.key);
    }
    await deps.store.saveTicket(t);
  }
  return done;
}

function hoursBetween(a, b) {
  return (new Date(b).getTime() - new Date(a).getTime()) / 3600000;
}

// The numbers a service desk lead actually needs: how many "done" requests were really done.
export function metrics(tickets) {
  // 'not_repair' is the stored stage name for messages that weren't requests (kept for saved data).
  const requests = tickets.filter((t) => t.stage !== 'not_repair');
  const techSaidFixed = requests.filter((t) => t.history.some((h) => h.type === 'technician_fixed' || h.type === 'closed_in_jira') || (t.steps && t.steps.every((x) => x.status !== 'open')) || (t.steps && t.stage === 'verified'));
  const verified = requests.filter((t) => t.stage === 'verified');
  // A requester can confirm before the team presses Done (or close it themselves), so the rate is
  // taken over the requests a team marked done, never over all confirmations: it can't pass 100%.
  const doneThenConfirmed = techSaidFixed.filter((t) => t.stage === 'verified');
  const reopenedEver = requests.filter((t) => t.attempts > 1);
  const firstTime = verified.filter((t) => t.attempts === 1);
  const unconfirmed = requests.filter((t) => t.stage === 'closed_unconfirmed');
  const open = requests.filter((t) => OPEN_STAGES.includes(t.stage));
  const waiting = requests.filter((t) => t.stage === 'awaiting_resident');
  const times = verified.filter((t) => t.verifiedAt && t.createdAt).map((t) => hoursBetween(t.createdAt, t.verifiedAt));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
  const byTeam = {};
  for (const t of requests) {
    const k = t.triage.team || t.triage.trade || 'general';
    byTeam[k] = byTeam[k] || { total: 0, reopened: 0 };
    byTeam[k].total += 1;
    if (t.attempts > 1) byTeam[k].reopened += 1;
  }
  const byAgent = requests.filter((t) => t.closedEarly?.kind === 'agent');
  return {
    agentClosed: byAgent.length,
    agentConfirmed: byAgent.filter((t) => t.stage === 'verified' && !t.closedEarly.sentBack).length,
    agentSentBack: byAgent.filter((t) => t.closedEarly.sentBack).length,
    closedEarly: requests.filter((t) => t.closedEarly).length,
    reported: requests.length,
    open: open.length,
    waitingForResident: waiting.length,
    technicianSaidFixed: techSaidFixed.length,
    verifiedByResident: verified.length,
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
