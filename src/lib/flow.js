// The request lifecycle. Pure logic: every side effect goes through `deps`, so it can be tested
// without Jira. The rule the whole app is built around: whoever handles a request can say "done",
// but only the person who asked can close it.
import { classify, interpretReply } from './classify.js';
import * as M from './messages.js';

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

export const DEFAULT_SETTINGS = {
  projectKey: '',
  technicians: {}, // team -> { accountId, displayName }
  managerAccountId: null,
  reminderHours: 24,
  maxReminders: 2,
};

function event(deps, type, by, note) {
  return { at: deps.now().toISOString(), type, by: by || 'xiaolin', note: note || null };
}

async function settingsOf(deps) {
  return { ...DEFAULT_SETTINGS, ...((await deps.store.getSettings()) || {}) };
}

function pickTechnician(settings, team) {
  return settings.technicians?.[team] || settings.technicians?.general || null;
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
    ticket.history.push(event(deps, 'not_repair', 'xiaolin', triage.reason));
    await safe(() => deps.jira.internalComment(issue.key, M.internalTriage(triage)));
    await safe(() => deps.jira.publicComment(issue.key, M.notARequest(triage)));
    if (settings.managerAccountId) await safe(() => deps.jira.assign(issue.key, settings.managerAccountId));
    await deps.store.saveTicket(ticket);
    return ticket;
  }

  const tech = pickTechnician(settings, triage.team);
  ticket.stage = 'dispatched';
  ticket.technician = tech;
  ticket.history.push(event(deps, 'triaged', 'xiaolin', `${triage.team} · ${triage.category} · ${triage.urgency} · ${triage.source}`));
  if (tech?.accountId) {
    await safe(() => deps.jira.assign(issue.key, tech.accountId));
    ticket.history.push(event(deps, 'dispatched', 'xiaolin', tech.displayName || tech.accountId));
  }
  await safe(() => deps.jira.addLabels(issue.key, ['xiaolin', `xl-${triage.team}`, `xl-${triage.urgency}`]));
  await safe(() => deps.jira.internalComment(issue.key, M.internalTriage(triage)));
  const noted = M.noted({ key: issue.key, team: triage.team, category: triage.category, urgency: triage.urgency, assigneeName: tech?.displayName, language: triage.language });
  const notice = triage.urgency === 'emergency' ? `\n\n${M.emergencyNotice(triage.language)}` : '';
  await safe(() => deps.jira.publicComment(issue.key, noted + notice));
  await deps.store.saveTicket(ticket);
  return ticket;
}

function requireTicket(ticket, key) {
  if (!ticket) throw new FlowError(`${key} is not tracked by Xiaolin yet.`);
  return ticket;
}

export class FlowError extends Error {}

export async function markFixed(deps, issueKey, actor = {}) {
  const ticket = requireTicket(await deps.store.getTicket(issueKey), issueKey);
  if (!OPEN_STAGES.includes(ticket.stage)) {
    throw new FlowError(`${issueKey} is "${STAGES[ticket.stage]}", so it can't be marked done now.`);
  }
  ticket.stage = 'awaiting_resident';
  ticket.fixedAt = deps.now().toISOString();
  ticket.lastNudgeAt = ticket.fixedAt;
  ticket.remindersSent = 0;
  ticket.history.push(event(deps, 'technician_fixed', actor.name || 'assignee'));
  await safe(() => deps.jira.transitionTo(issueKey, 'waiting'));
  await safe(() =>
    deps.jira.publicComment(issueKey, M.askRequester({ key: issueKey, assigneeName: ticket.technician?.displayName || actor.name, attempt: ticket.attempts, language: ticket.triage.language })),
  );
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
  await safe(() => deps.jira.addLabels(issueKey, ['xl-needs-help']));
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
  const canAnswer = ticket.stage === 'awaiting_resident' || (ticket.stage === 'closed_unconfirmed' && !fixed);
  if (!canAnswer) {
    throw new FlowError(`${issueKey} isn't waiting for your answer right now.`);
  }
  const language = ticket.triage.language;
  if (fixed) {
    ticket.stage = 'verified';
    ticket.verifiedAt = deps.now().toISOString();
    ticket.history.push(event(deps, 'resident_verified', ticket.reporterName || 'requester', note || via));
    await safe(() => deps.jira.transitionTo(issueKey, 'done'));
    await safe(() => deps.jira.publicComment(issueKey, M.thanksVerified({ key: issueKey, language })));
  } else {
    const settings = await settingsOf(deps);
    ticket.attempts += 1;
    ticket.stage = 'reopened';
    ticket.fixedAt = null;
    ticket.remindersSent = 0;
    const tech = ticket.technician || pickTechnician(settings, ticket.triage.team);
    ticket.technician = tech;
    ticket.history.push(event(deps, 'resident_reopened', ticket.reporterName || 'requester', note || via));
    await safe(() => deps.jira.transitionTo(issueKey, 'open'));
    if (tech?.accountId) await safe(() => deps.jira.assign(issueKey, tech.accountId));
    await safe(() => deps.jira.addLabels(issueKey, ['xl-reopened']));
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
  if (comment.authorType === 'app' || text.includes(M.SIGN.en) || text.includes(M.SIGN.zh) || text.startsWith('Xiaolin triage')) {
    return { ignored: 'own comment' };
  }
  const ticket = await deps.store.getTicket(issueKey);
  if (!ticket) return { ignored: 'not tracked' };
  if (ticket.reporterId && comment.authorId !== ticket.reporterId) return { ignored: 'not the requester' };
  if (!['awaiting_resident', 'closed_unconfirmed'].includes(ticket.stage)) return { ignored: `stage ${ticket.stage}` };

  const verdict = await interpretReply(text, deps.llmChat);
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
  await safe(() => deps.jira.transitionTo(issueKey, 'open'));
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
      t.history.push(event(deps, 'reminder_sent', 'xiaolin', `reminder ${t.remindersSent}`));
      await safe(() => deps.jira.publicComment(t.key, M.reminder({ key: t.key, language: t.triage.language })));
      done.reminded.push(t.key);
    } else {
      t.stage = 'closed_unconfirmed';
      t.closedAt = deps.now().toISOString();
      t.history.push(event(deps, 'closed_unconfirmed', 'xiaolin'));
      await safe(() => deps.jira.transitionTo(t.key, 'done'));
      await safe(() => deps.jira.publicComment(t.key, M.closedUnconfirmed({ key: t.key, language: t.triage.language })));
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
  const repairs = tickets.filter((t) => t.stage !== 'not_repair');
  const techSaidFixed = repairs.filter((t) => t.history.some((h) => h.type === 'technician_fixed'));
  const verified = repairs.filter((t) => t.stage === 'verified');
  const reopenedEver = repairs.filter((t) => t.attempts > 1);
  const firstTime = verified.filter((t) => t.attempts === 1);
  const unconfirmed = repairs.filter((t) => t.stage === 'closed_unconfirmed');
  const open = repairs.filter((t) => OPEN_STAGES.includes(t.stage));
  const waiting = repairs.filter((t) => t.stage === 'awaiting_resident');
  const times = verified.filter((t) => t.verifiedAt && t.createdAt).map((t) => hoursBetween(t.createdAt, t.verifiedAt));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
  const byTeam = {};
  for (const t of repairs) {
    const k = t.triage.team || t.triage.trade || 'general';
    byTeam[k] = byTeam[k] || { total: 0, reopened: 0 };
    byTeam[k].total += 1;
    if (t.attempts > 1) byTeam[k].reopened += 1;
  }
  return {
    reported: repairs.length,
    open: open.length,
    waitingForResident: waiting.length,
    technicianSaidFixed: techSaidFixed.length,
    verifiedByResident: verified.length,
    closedUnconfirmed: unconfirmed.length,
    reopened: reopenedEver.length,
    verifiedRate: pct(verified.length, techSaidFixed.length),
    firstTimeFixRate: pct(firstTime.length, verified.length),
    medianHoursToVerified: times.length ? Math.round(times.sort((a, b) => a - b)[Math.floor(times.length / 2)] * 10) / 10 : null,
    emergencies: repairs.filter((t) => t.triage.urgency === 'emergency').length,
    byTeam,
  };
}
