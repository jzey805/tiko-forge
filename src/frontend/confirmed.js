// The big number matches the banner: of the requests marked done, how many the requester confirmed.
// Requesters who confirmed before anyone pressed done are counted apart, so the numbers on screen agree.
export function confirmedSub(m) {
  if (m.verifiedRate == null) return null;
  const early = (m.confirmedByRequester || 0) - (m.doneThenConfirmed || 0);
  return `of ${m.technicianSaidFixed} marked done (${m.verifiedRate}%)${early > 0 ? ` · ${early} more confirmed before done` : ''}`;
}
