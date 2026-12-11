// Assignee view inside the Jira issue: what Tiko understood, and two big buttons.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Stack, Inline, Text, Heading, Button, SectionMessage, Spinner, TextArea, Label, List, ListItem, Lozenge, DynamicTable, xcss } from '@forge/react';
import { invoke } from '@forge/bridge';
import { UrgencyLozenge, StageLozenge, EVENT_TEXT, when } from './shared.jsx';

const card = xcss({ padding: 'space.150', borderRadius: 'border.radius.200', backgroundColor: 'color.background.neutral.subtle', borderWidth: 'border.width', borderStyle: 'solid', borderColor: 'color.border' });

const STEP_APPEARANCE = { open: 'default', done: 'new', confirmed: 'success' };
const STEP_TEXT = { open: 'to do', done: 'waiting for requester', confirmed: 'confirmed' };
const TEAM_TEXT = { it: 'IT', hr: 'People / HR', finance: 'Finance', legal: 'Legal', facilities: 'Facilities', general: 'General' };

function StepChecklist({ ticket, busy, onDone }) {
  const head = { cells: ['Step', 'Team', 'Who', 'Status', ''].map((c) => ({ key: c || 'act', content: c })) };
  const rows = ticket.steps.map((st) => ({
    key: st.id,
    cells: [
      { key: 't', content: st.title },
      { key: 'team', content: TEAM_TEXT[st.team] || st.team },
      { key: 'who', content: st.assignee?.displayName || 'unassigned' },
      { key: 's', content: <Lozenge appearance={STEP_APPEARANCE[st.status]}>{`${STEP_TEXT[st.status]}${st.attempts > 1 ? ` · attempt ${st.attempts}` : ''}`}</Lozenge> },
      { key: 'a', content: st.status === 'open' ? <Button appearance="primary" isDisabled={busy} onClick={() => onDone(st.id)}>Done</Button> : '' },
    ],
  }));
  const confirmed = ticket.steps.filter((x) => x.status === 'confirmed').length;
  return (
    <Stack space="space.100">
      <Heading size="xsmall">{`SOP: ${ticket.playbookLabel} · ${confirmed} of ${ticket.steps.length} confirmed by the requester`}</Heading>
      <Text>Each team marks only its own step done. The requester confirms each step; the request closes when every step is confirmed.</Text>
      <DynamicTable head={head} rows={rows} />
    </Stack>
  );
}

function App() {
  const [ticket, setTicket] = useState(undefined);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [note, setNote] = useState('');

  const call = async (name, payload) => {
    setBusy(true);
    setError(null);
    const res = await invoke(name, payload);
    setBusy(false);
    if (res.ok) setTicket(res.data);
    else setError(res.error);
  };

  useEffect(() => {
    const load = () => invoke('getTicket').then((res) => (res.ok ? setTicket(res.data) : setError(res.error)));
    load();
    const id = setInterval(load, 20000); // pick up requester answers without a manual refresh
    return () => clearInterval(id);
  }, []);

  if (ticket === undefined && !error) return <Spinner label="Loading Tiko" />;

  if (!ticket) {
    return (
      <Stack space="space.100">
        {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
        <Text>Tiko hasn't read this request yet. New requests in your Tiko project are routed automatically.</Text>
        <Button appearance="primary" isDisabled={busy} onClick={() => call('triageNow')}>Triage now</Button>
      </Stack>
    );
  }

  const t = ticket.triage || {};
  const open = !ticket.steps && ['dispatched', 'needs_help', 'reopened'].includes(ticket.stage);

  return (
    <Stack space="space.200">
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <StageLozenge stage={ticket.stage} label={ticket.stageLabel} />
        <UrgencyLozenge urgency={t.urgency} />
        {ticket.attempts > 1 && <Text>Visit {ticket.attempts}</Text>}
      </Inline>

      <Box xcss={card}>
        <Stack space="space.075">
          <Heading size="xsmall">What Tiko understood</Heading>
          <Text>{t.summaryEn || ticket.text}</Text>
          <Text>Team: {ticket.teamLabel} · {ticket.playbookLabel ? `SOP: ${ticket.playbookLabel}` : ticket.category} · Location: {t.location || 'not given'} · Language: {t.language}</Text>
          <Text>Why: {t.reason}</Text>
          <Text>{t.source === 'llm' ? `Routed by Forge LLM · confidence ${Math.round((t.confidence || 0) * 100)}%` : 'Routed by Tiko rules (Forge LLM is off in Settings)'}</Text>
          <Text>Assignee: {ticket.technician?.displayName || 'not assigned — set one in Tiko settings'}</Text>
        </Stack>
      </Box>

      {ticket.steps && <StepChecklist ticket={ticket} busy={busy} onDone={(stepId) => call('markStepDone', { stepId })} />}
      {open && !helpOpen && (
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={busy} onClick={() => call('markFixed')}>Done</Button>
          <Button appearance="warning" isDisabled={busy} onClick={() => setHelpOpen(true)}>Need help</Button>
        </Inline>
      )}
      {open && helpOpen && (
        <Stack space="space.100">
          <Label labelFor="note">What do you need?</Label>
          <TextArea id="note" placeholder="e.g. waiting on a part, need approval from finance" onChange={(e) => setNote(e.target.value)} />
          <Inline space="space.100">
            <Button appearance="warning" isDisabled={busy} onClick={async () => { await call('needHelp', { note }); setHelpOpen(false); }}>Ask for help</Button>
            <Button appearance="subtle" onClick={() => setHelpOpen(false)}>Cancel</Button>
          </Inline>
        </Stack>
      )}
      {ticket.closedEarly && ['awaiting_resident', 'reopened'].includes(ticket.stage) && (
        <SectionMessage appearance="warning" title={ticket.closedEarly.kind === 'agent' ? 'Closed by an AI agent — not confirmed' : 'Closed before the requester confirmed'}>
          <Text>{`${ticket.closedEarly.by || 'Someone'} closed this${ticket.closedEarly.kind === 'agent' ? ' (an app: AI agent, bot or automation)' : ''}. Tiko moved it back and asked ${ticket.reporterName || 'the requester'}. Agents don't grade their own homework.`}</Text>
        </SectionMessage>
      )}
      {ticket.stage === 'awaiting_resident' && !ticket.steps && !ticket.closedEarly && (
        <SectionMessage appearance="information" title="Waiting for the requester">
          <Text>You said it's done. It closes only when the requester confirms — agents (human or AI) don't grade their own homework. If they say it's not sorted, it comes straight back to you.</Text>
        </SectionMessage>
      )}
      {ticket.stage === 'verified' && (
        <SectionMessage appearance="success" title="Confirmed by the requester">
          <Text>{ticket.reporterName || 'The requester'} confirmed it's done{ticket.verifiedAt ? ` on ${when(ticket.verifiedAt)}` : ''}.</Text>
        </SectionMessage>
      )}
      {ticket.stage === 'closed_unconfirmed' && (
        <SectionMessage appearance="warning" title="Closed without confirmation">
          <Text>The requester didn't answer after {ticket.remindersSent} reminders. It counts separately from confirmed requests.</Text>
          <Button isDisabled={busy} onClick={() => call('redispatch', { reason: 'Manager reopened unconfirmed job' })}>Send back out</Button>
        </SectionMessage>
      )}

      <Stack space="space.050">
        <Heading size="xxsmall">History</Heading>
        <List type="unordered">
          {(ticket.history || []).slice(-8).map((h, i) => (
            <ListItem key={`${h.at}-${i}`}>
              <Text>{when(h.at)} · {EVENT_TEXT[h.type] || h.type}{h.note && h.type !== 'reported' ? ` — ${h.note}` : ''}</Text>
            </ListItem>
          ))}
        </List>
      </Stack>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
