// Right-sidebar card on every issue: where this request stands, at a glance, with the main action.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Stack, Inline, Text, Button, Spinner, SectionMessage } from '@forge/react';
import { invoke } from '@forge/bridge';
import { UrgencyLozenge, StageLozenge } from './shared.jsx';

function App() {
  const [ticket, setTicket] = useState(undefined);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => invoke('getTicket').then((r) => (r.ok ? setTicket(r.data) : setError(r.error)));
  useEffect(() => {
    load();
    const id = setInterval(load, 20000); // pick up requester answers without a manual refresh
    return () => clearInterval(id);
  }, []);

  const call = async (name, payload) => {
    setBusy(true);
    setError(null);
    const r = await invoke(name, payload);
    setBusy(false);
    if (r.ok) setTicket(r.data);
    else setError(r.error);
  };

  if (ticket === undefined && !error) return <Spinner size="small" />;
  if (!ticket) {
    return (
      <Stack space="space.100">
        <Text>Not routed yet.</Text>
        <Button isDisabled={busy} onClick={() => call('triageNow')}>Route with Xiaolin</Button>
      </Stack>
    );
  }
  const t = ticket.triage || {};
  const open = !ticket.steps && ['dispatched', 'needs_help', 'reopened'].includes(ticket.stage);
  const confirmed = ticket.steps ? ticket.steps.filter((x) => x.status === 'confirmed').length : 0;
  return (
    <Stack space="space.100">
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      <Inline space="space.050" shouldWrap>
        <StageLozenge stage={ticket.stage} label={ticket.stageLabel} />
        <UrgencyLozenge urgency={t.urgency} />
      </Inline>
      <Text>{ticket.steps ? `SOP: ${ticket.playbookLabel}` : `${ticket.teamLabel} · ${ticket.category}`}</Text>
      {ticket.steps && <Text>{`${confirmed} of ${ticket.steps.length} steps confirmed by the requester`}</Text>}
      {!ticket.steps && <Text>{`Assignee: ${ticket.technician?.displayName || 'unassigned'}${ticket.attempts > 1 ? ` · attempt ${ticket.attempts}` : ''}`}</Text>}
      {open && (
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={busy} onClick={() => call('markFixed')}>Done</Button>
        </Inline>
      )}
      {ticket.stage === 'awaiting_resident' && <Text>Waiting for the requester to confirm. Only they can close it.</Text>}
      {ticket.steps && ticket.stage !== 'verified' && <Text>Mark steps done in the Xiaolin panel under the description.</Text>}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
