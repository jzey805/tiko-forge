// Requester view on the JSM portal request page: where the request is, and "is it really done?".
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Stack, Inline, Text, Heading, Button, SectionMessage, Spinner, TextArea, Label, ProgressTracker, Lozenge, xcss } from '@forge/react';
import { invoke } from '@forge/bridge';

function steps(ticket) {
  const s = ticket.stage;
  const reached = {
    noted: true,
    dispatched: !!ticket.technician || ['awaiting_resident', 'verified', 'closed_unconfirmed', 'reopened', 'needs_help'].includes(s),
    fixed: ['awaiting_resident', 'verified', 'closed_unconfirmed'].includes(s),
    confirmed: s === 'verified',
  };
  const order = ['noted', 'dispatched', 'fixed', 'confirmed'];
  const labels = { noted: 'Noted', dispatched: ticket.technician?.displayName ? `With ${ticket.technician.displayName.split(' ')[0]}` : `With ${ticket.teamLabel || 'the team'}`, fixed: 'They say done', confirmed: 'You confirm' };
  const current = order.find((k) => !reached[k]);
  return order.map((k) => ({ id: k, label: labels[k], percentageComplete: reached[k] ? 100 : 0, status: reached[k] ? 'visited' : k === current ? 'current' : 'unvisited' }));
}

const row = xcss({ padding: 'space.100', borderRadius: 'border.radius.100', backgroundColor: 'color.background.neutral.subtle' });
const TEAM_TEXT = { it: 'IT', hr: 'People / HR', finance: 'Finance', legal: 'Legal', facilities: 'Facilities', general: 'General' };

function StepRow({ st, canAnswer, busy, onAnswer }) {
  const [saying, setSaying] = useState(false);
  const [note, setNote] = useState('');
  const badge = st.status === 'confirmed' ? <Lozenge appearance="success">confirmed</Lozenge> : st.status === 'done' ? <Lozenge appearance="new">they say done</Lozenge> : <Lozenge>in progress</Lozenge>;
  return (
    <Box xcss={row}>
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Text>{`${st.title} · ${TEAM_TEXT[st.team] || st.team}`}</Text>
          {badge}
        </Inline>
        {st.status === 'done' && canAnswer && !saying && (
          <Inline space="space.100">
            <Button appearance="primary" isDisabled={busy} onClick={() => onAnswer(st.id, true, '')}>✓ Yes, sorted</Button>
            <Button appearance="danger" isDisabled={busy} onClick={() => setSaying(true)}>✗ Not yet</Button>
          </Inline>
        )}
        {saying && (
          <Stack space="space.075">
            <TextArea placeholder="What's missing? (optional)" onChange={(e) => setNote(e.target.value)} />
            <Inline space="space.100">
              <Button appearance="danger" isDisabled={busy} onClick={() => { setSaying(false); onAnswer(st.id, false, note); }}>Send this step back</Button>
              <Button appearance="subtle" onClick={() => setSaying(false)}>Cancel</Button>
            </Inline>
          </Stack>
        )}
      </Stack>
    </Box>
  );
}

function App() {
  const [ticket, setTicket] = useState(undefined);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saying, setSaying] = useState(null); // 'no' while typing what's wrong
  const [note, setNote] = useState('');

  const load = () => invoke('getTicket').then((res) => (res.ok ? setTicket(res.data) : setError(res.error)));
  useEffect(() => {
    load();
    const id = setInterval(load, 20000); // pick up "done" from the teams without a manual refresh
    return () => clearInterval(id);
  }, []);

  const answer = async (fixed) => {
    setBusy(true);
    setError(null);
    const res = await invoke('residentAnswer', { fixed, note });
    setBusy(false);
    setSaying(null);
    if (res.ok) setTicket(res.data);
    else setError(res.error);
  };

  if (ticket === undefined && !error) return <Spinner label="Loading" />;
  if (!ticket) return <Text>Tiko is routing your request. Refresh in a moment to see who has it.</Text>;
  if (ticket.stage === 'not_repair') return <Text>This was passed to the service desk.</Text>;

  if (ticket.steps) {
    const confirmed = ticket.steps.filter((x) => x.status === 'confirmed').length;
    const onAnswer = async (stepId, ok, note) => {
      setBusy(true);
      setError(null);
      const res = await invoke('confirmStep', { stepId, ok, note });
      setBusy(false);
      if (res.ok) setTicket(res.data);
      else setError(res.error);
    };
    return (
      <Stack space="space.150">
        {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
        <Heading size="medium">{`${ticket.playbookLabel}: ${confirmed} of ${ticket.steps.length} confirmed`}</Heading>
        <Text>Each team says when its step is done. You confirm each one. It is only finished when you have confirmed every step.</Text>
        {ticket.closedEarly?.kind === 'agent' && ticket.stage !== 'verified' && <SectionMessage appearance="warning" title="An AI agent marked this resolved"><Text>{`${ticket.closedEarly.by || 'An automation'} closed it. Tiko reopened it so you can check each step first.`}</Text></SectionMessage>}
        {ticket.steps.map((st) => (
          <StepRow key={st.id} st={st} canAnswer={ticket.viewerIsResident} busy={busy} onAnswer={onAnswer} />
        ))}
        {ticket.stage === 'verified' && <SectionMessage appearance="success" title="All done"><Text>You confirmed every step. Thank you.</Text></SectionMessage>}
      </Stack>
    );
  }

  return (
    <Stack space="space.200">
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      <ProgressTracker items={steps(ticket)} label="Request progress" />
      {ticket.attempts > 1 && <Text>Attempt {ticket.attempts} — we sent it back when you told us it wasn't sorted.</Text>}

      {ticket.stage === 'awaiting_resident' && ticket.viewerIsResident && !saying && (
        <Stack space="space.100">
          <Heading size="medium">Is it really sorted?</Heading>
          <Text>{ticket.closedEarly?.kind === 'agent' ? `An AI agent (${ticket.closedEarly.by || 'automation'}) marked this resolved. It only counts when you say so.` : "They say it's done. It only counts when you say so."}</Text>
          <Inline space="space.150">
            <Button appearance="primary" isDisabled={busy} onClick={() => answer(true)}>Yes, it's sorted</Button>
            <Button appearance="danger" isDisabled={busy} onClick={() => setSaying('no')}>No, not yet</Button>
          </Inline>
        </Stack>
      )}
      {ticket.stage === 'awaiting_resident' && ticket.viewerIsResident && saying === 'no' && (
        <Stack space="space.100">
          <Label labelFor="what">What's still missing? (optional)</Label>
          <TextArea id="what" placeholder="e.g. laptop arrived but no badge yet" onChange={(e) => setNote(e.target.value)} />
          <Inline space="space.100">
            <Button appearance="danger" isDisabled={busy} onClick={() => answer(false)}>Send it back</Button>
            <Button appearance="subtle" onClick={() => setSaying(null)}>Cancel</Button>
          </Inline>
        </Stack>
      )}
      {ticket.stage === 'awaiting_resident' && !ticket.viewerIsResident && <Text>Waiting for the person who raised this to confirm.</Text>}
      {ticket.stage === 'verified' && <SectionMessage appearance="success" title="Done"><Text>You confirmed it's done. Thank you.</Text></SectionMessage>}
      {ticket.stage === 'closed_unconfirmed' && ticket.viewerIsResident && (
        <SectionMessage appearance="warning" title="Closed — we didn't hear back">
          <Text>Not sorted? Send it back and it goes straight back to the team.</Text>
          <Button appearance="danger" isDisabled={busy} onClick={() => answer(false)}>It's not sorted</Button>
        </SectionMessage>
      )}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
