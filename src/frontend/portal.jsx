// Requester view on the JSM portal request page: where the request is, and "is it really done?".
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Inline, Text, Heading, Button, SectionMessage, Spinner, TextArea, Label, ProgressTracker } from '@forge/react';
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

function App() {
  const [ticket, setTicket] = useState(undefined);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saying, setSaying] = useState(null); // 'no' while typing what's wrong
  const [note, setNote] = useState('');

  const load = () => invoke('getTicket').then((res) => (res.ok ? setTicket(res.data) : setError(res.error)));
  useEffect(() => {
    load();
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
  if (!ticket) return <Text>Xiaolin is routing your request. Refresh in a moment to see who has it.</Text>;
  if (ticket.stage === 'not_repair') return <Text>This was passed to the service desk.</Text>;

  return (
    <Stack space="space.200">
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      <ProgressTracker items={steps(ticket)} label="Request progress" />
      {ticket.attempts > 1 && <Text>Attempt {ticket.attempts} — we sent it back when you told us it wasn't sorted.</Text>}

      {ticket.stage === 'awaiting_resident' && ticket.viewerIsResident && !saying && (
        <Stack space="space.100">
          <Heading size="medium">Is it really sorted?</Heading>
          <Text>They say it's done. It only counts when you say so.</Text>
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
