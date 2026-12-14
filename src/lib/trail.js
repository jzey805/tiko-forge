// What the person who asked sees on their request: who did what and when, and who has it now and for how long.
// Built only from what Tiko already records; no imports, so the portal and the tests can both use it.

const VIA = ['portal', 'email', 'rovo', 'comment', 'button'];

const TEXT = {
  reported: () => 'Raised it',
  dispatched: (e) => `Given to ${e.note}`,
  handed_off: (e) => `Passed on: ${e.note}`,
  technician_fixed: () => 'Said it is done',
  step_done: (e) => `Done: ${e.note}`,
  step_confirmed: (e) => `Confirmed: ${e.note}`,
  step_reopened: (e) => `Sent back: ${e.note}`,
  closed_in_jira: () => 'Tried to close it',
  requester_confirmed: () => 'Confirmed it is sorted',
  requester_reopened: (e) => `Sent it back${e.note && !VIA.includes(e.note) ? `: ${e.note}` : ''}`,
  lead_signed_off: () => 'Signed it off',
  redispatched: () => 'Sent it out again',
  reassigned: (e) => `Gave it to ${e.note}`,
  needs_help: () => 'Asked for help',
  step_nudged: (e) => `Reminded: ${String(e.note || '').split(' · ')[0]}`,
  reminder_sent: () => 'Asked again if it is sorted',
  closed_unconfirmed: () => 'Closed, not confirmed',
};

export function waited(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} days ${h % 24} h`;
}

const lastAt = (t, types) => [...(t.history || [])].reverse().find((e) => types.includes(e.type))?.at;

// Who has it right now, since when. Several at once when steps run side by side.
function waitingOn(t) {
  const asker = t.reporterName || 'The person who asked';
  if (['verified', 'closed_unconfirmed', 'not_request'].includes(t.stage)) return [];
  if (t.steps) {
    const open = t.steps.filter((s) => s.status === 'open');
    if (open.length) {
      return open.map((s) => ({
        who: s.owner === 'requester' ? asker : s.assignee?.displayName || s.team || 'The team',
        what: s.title,
        since: s.openedAt || t.createdAt,
      }));
    }
    if (t.signOff === 'lead') return [];
    const done = t.steps.filter((s) => s.status === 'done');
    return done.length ? [{ who: asker, what: 'to confirm', since: done.map((s) => s.doneAt).sort().pop() || t.fixedAt }] : [];
  }
  if (t.stage === 'awaiting_requester') return [{ who: asker, what: 'to confirm', since: t.fixedAt || t.createdAt }];
  return [{ who: t.technician?.displayName || 'The team', what: '', since: lastAt(t, ['dispatched', 'redispatched', 'reassigned', 'requester_reopened', 'step_reopened']) || t.createdAt }];
}

export function trail(t, now = new Date(), { viewerIsRequester = false } = {}) {
  if (!t) return null;
  const me = (who) => (viewerIsRequester && who && who === t.reporterName ? 'You' : who);
  const rows = (t.history || [])
    .filter((e) => TEXT[e.type])
    .map((e) => ({ at: e.at, who: me(e.by === 'tiko' ? 'Tiko' : e.by === 'requester' ? t.reporterName || 'The person who asked' : e.by), what: TEXT[e.type](e) }));
  const waiting = waitingOn(t).map((w) => ({ ...w, who: me(w.who), waited: waited(now.getTime() - new Date(w.since).getTime()) }));
  return { reference: t.key, raisedAt: t.createdAt, rows, waiting };
}
