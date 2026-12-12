// Requests saved by early builds used older names for a few stages and events. Read them under the
// current names so nothing a site already stored is lost.
const STAGE = { awaiting_resident: 'awaiting_requester', not_repair: 'not_request' };
const EVENT = { resident_verified: 'requester_confirmed', resident_reopened: 'requester_reopened', not_repair: 'not_request' };

export function upgradeTicket(t) {
  if (!t || typeof t !== 'object') return t;
  if (STAGE[t.stage]) t.stage = STAGE[t.stage];
  for (const h of t.history || []) if (EVENT[h.type]) h.type = EVENT[h.type];
  return t;
}
