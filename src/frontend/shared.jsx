import React from 'react';
import { Lozenge } from '@forge/react';

export const URGENCY_APPEARANCE = { emergency: 'removed', urgent: 'moved', routine: 'default' };
export const STAGE_APPEARANCE = {
  dispatched: 'inprogress',
  needs_help: 'moved',
  awaiting_resident: 'new',
  reopened: 'removed',
  verified: 'success',
  closed_unconfirmed: 'default',
  not_repair: 'default',
};

export const EVENT_TEXT = {
  reported: 'Resident reported it',
  triaged: 'Xiaolin triaged it',
  dispatched: 'Sent to technician',
  not_repair: 'Not a repair, passed to manager',
  technician_fixed: 'Technician said fixed',
  needs_help: 'Technician asked for help',
  resident_verified: 'Resident confirmed fixed',
  resident_reopened: 'Resident said still broken',
  redispatched: 'Sent back out',
  reassigned: 'Technician changed',
  reminder_sent: 'Reminder sent to resident',
  closed_unconfirmed: 'Closed without resident confirmation',
};

export function UrgencyLozenge({ urgency }) {
  return <Lozenge appearance={URGENCY_APPEARANCE[urgency] || 'default'} isBold={urgency === 'emergency'}>{urgency || 'routine'}</Lozenge>;
}

export function StageLozenge({ stage, label }) {
  return <Lozenge appearance={STAGE_APPEARANCE[stage] || 'default'}>{label || stage}</Lozenge>;
}

export function when(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
