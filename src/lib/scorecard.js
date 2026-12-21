// The AI report card: for each AI agent, bot or automation rule, how often its "done" held up when the
// person who asked was asked. Read from each request's own history, so it also covers requests from before
// this existed. People are left out on purpose: this grades agents, not colleagues.

const isAgentClaim = (e) => e.type === 'closed_in_jira' && /^AI agent \/ automation/.test(e.note || '');

// Every time an app account said "done" on this request, and what the person who asked said to it.
export function agentClaims(ticket) {
  const claims = [];
  let open = []; // claims the next answer is about
  for (const e of ticket.history || []) {
    if (isAgentClaim(e)) {
      const same = open.find((c) => c.by === e.by && c.outcome === 'waiting');
      if (same) same.refused = same.refused || /Jira refused/.test(e.note);
      else {
        const claim = { by: e.by || 'An app', refused: /Jira refused/.test(e.note), outcome: 'waiting' };
        claims.push(claim);
        open.push(claim);
      }
    } else if (e.type === 'requester_confirmed' || e.type === 'lead_signed_off') {
      for (const c of open) c.outcome = 'confirmed';
      open = [];
    } else if (e.type === 'requester_reopened' || e.type === 'step_reopened') {
      for (const c of open) c.outcome = 'sentBack';
      open = [];
    } else if (e.type === 'closed_unconfirmed') {
      for (const c of open) c.outcome = 'silent'; // still open: they can say "not yet" later
    }
  }
  const early = ticket.closedEarly;
  if (!claims.length && early?.kind === 'agent') {
    const outcome = early.sentBack ? 'sentBack' : ticket.stage === 'verified' ? 'confirmed' : ticket.stage === 'closed_unconfirmed' ? 'silent' : 'waiting';
    claims.push({ by: early.by || 'An app', refused: !!early.refused, outcome });
  }
  return claims;
}

const row = (name) => ({ name, saidDone: 0, refused: 0, confirmed: 0, sentBack: 0, silent: 0, waiting: 0 });

export function reportCard(tickets) {
  const rows = new Map();
  const total = row('All');
  for (const t of tickets) {
    for (const c of agentClaims(t)) {
      if (!rows.has(c.by)) rows.set(c.by, row(c.by));
      for (const r of [rows.get(c.by), total]) {
        r.saidDone += 1;
        if (c.refused) r.refused += 1;
        r[c.outcome] += 1;
      }
    }
  }
  return { rows: [...rows.values()].sort((a, b) => b.saidDone - a.saidDone || a.name.localeCompare(b.name)), total };
}

// "3 of 4": only answers count, silence is never a yes. No percentage until there are ten answers.
export function heldUp(r) {
  const answered = r.confirmed + r.sentBack;
  if (!answered) return 'No answers yet';
  return `${r.confirmed} of ${answered}${answered >= 10 ? ` (${Math.round((r.confirmed / answered) * 100)}%)` : ''}`;
}

export function notAnswered(r) {
  return [r.waiting && `${r.waiting} waiting`, r.silent && `${r.silent} never answered`].filter(Boolean).join(' · ') || '—';
}

// One line for the Rovo agent and MCP callers.
export function cardLine(rows) {
  if (!rows?.length) return '';
  return ` AI report card, graded by the people who asked: ${rows.map((r) => `${r.name} said done ${r.saidDone}×, held up ${heldUp(r)}`).join('; ')}.`;
}
