// Assignee view inside the Jira issue: what Xiaolin understood, and two big buttons.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Stack, Inline, Text, Heading, Button, SectionMessage, Spinner, TextArea, Label, List, ListItem, xcss } from '@forge/react';
import { invoke } from '@forge/bridge';
import { UrgencyLozenge, StageLozenge, EVENT_TEXT, when } from './shared.jsx';

const card = xcss({ padding: 'space.150', borderRadius: 'border.radius.200', backgroundColor: 'color.background.neutral.subtle', borderWidth: 'border.width', borderStyle: 'solid', borderColor: 'color.border' });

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
    invoke('getTicket').then((res) => (res.ok ? setTicket(res.data) : setError(res.error)));
  }, []);

  if (ticket === undefined && !error) return <Spinner label="Loading Xiaolin" />;

  if (!ticket) {
    return (
      <Stack space="space.100">
        {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
        <Text>Xiaolin hasn't read this request yet. New requests in your Xiaolin project are routed automatically.</Text>
        <Button appearance="primary" isDisabled={busy} onClick={() => call('triageNow')}>Triage now</Button>
      </Stack>
    );
  }

  const t = ticket.triage || {};
  const open = ['dispatched', 'needs_help', 'reopened'].includes(ticket.stage);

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
          <Heading size="xsmall">What Xiaolin understood</Heading>
          <Text>{t.summaryEn || ticket.text}</Text>
          <Text>Team: {ticket.teamLabel} · {ticket.category} · Location: {t.location || 'not given'} · Language: {t.language}</Text>
          <Text>Why: {t.reason}</Text>
          <Text>Confidence {Math.round((t.confidence || 0) * 100)}% · {t.source === 'llm' ? 'Forge LLM' : 'keyword rules'}</Text>
          <Text>Assignee: {ticket.technician?.displayName || 'not assigned — set one in Xiaolin settings'}</Text>
        </Stack>
      </Box>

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
      {ticket.stage === 'awaiting_resident' && (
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
