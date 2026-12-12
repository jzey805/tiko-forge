import React from 'react';
import { Lozenge } from '@forge/react';

export const URGENCY_APPEARANCE = { emergency: 'removed', urgent: 'moved', routine: 'default' };
export const STAGE_APPEARANCE = {
  dispatched: 'inprogress',
  needs_help: 'moved',
  awaiting_requester: 'new',
  reopened: 'removed',
  verified: 'success',
  closed_unconfirmed: 'default',
  not_request: 'default',
};

export const EVENT_TEXT = {
  reported: 'Requester raised it',
  triaged: 'Tiko routed it',
  dispatched: 'Assigned',
  not_request: 'Not a request, passed to the desk',
  technician_fixed: 'Assignee said done',
  needs_help: 'Assignee asked for help',
  requester_confirmed: 'Requester confirmed done',
  jira_not_closed: 'Confirmed, but the Jira workflow needs another step (e.g. approval) before it closes',
  requester_reopened: 'Requester said not yet',
  redispatched: 'Sent back out',
  reassigned: 'Assignee changed',
  reminder_sent: 'Reminder sent to requester',
  closed_unconfirmed: 'Closed without requester confirmation',
  step_done: 'Step done',
  step_confirmed: 'Requester confirmed step',
  step_reopened: 'Requester sent a step back',
  handed_off: 'Passed to the next person',
  time_passed: 'Demo: a day passed',
  rush_on: 'Made a rush',
  rush_off: 'No longer a rush',
  heads_up: 'Rush: told the next person it is coming',
  step_nudged: 'Tiko nudged whoever has a waiting step',
  lead_signed_off: 'Lead signed it off',
  contract_checked: 'Tiko (Rovo) checked the contract',
  contract_reviewed: 'Legal team reviewed the contract check',
  closed_in_jira: 'Closed in Jira before the requester confirmed — Tiko asked them',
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
