// Requester view on the JSM portal request page: where the request is, and "is it really done?".
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Stack, Inline, Text, Heading, Button, SectionMessage, Spinner, TextArea, Label, ProgressTracker, Lozenge, xcss } from '@forge/react';
import { invoke } from '@forge/bridge';

function steps(ticket) {
  const s = ticket.stage;
  const reached = {
    noted: true,
    dispatched: !!ticket.technician || ['awaiting_requester', 'verified', 'closed_unconfirmed', 'reopened', 'needs_help'].includes(s),
    fixed: ['awaiting_requester', 'verified', 'closed_unconfirmed'].includes(s),
    confirmed: s === 'verified',
  };
  const order = ['noted', 'dispatched', 'fixed', 'confirmed'];
  const labels = { noted: 'Noted', dispatched: ticket.technician?.displayName ? `With ${ticket.technician.displayName.split(' ')[0]}` : `With ${ticket.teamLabel || 'the team'}`, fixed: 'They say done', confirmed: 'You confirm' };
  const current = order.find((k) => !reached[k]);
  return order.map((k) => ({ id: k, label: labels[k], percentageComplete: reached[k] ? 100 : 0, status: reached[k] ? 'visited' : k === current ? 'current' : 'unvisited' }));
}

const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const sinceText = (iso) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m} min` : m < 2880 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} days`;
};

const row = xcss({ padding: 'space.100', borderRadius: 'border.radius.100', backgroundColor: 'color.background.neutral.subtle' });
const TEAM_TEXT = { it: 'IT', hr: 'People / HR', finance: 'Finance', legal: 'Legal', facilities: 'Facilities', general: 'General' };

function StepRow({ st, lead, canAnswer, busy, onAnswer, onMine }) {
  const [saying, setSaying] = useState(false);
  const [note, setNote] = useState('');
  const mine = st.owner === 'requester';
  const badge =
    st.status === 'confirmed' ? <Lozenge appearance="success">{lead ? 'done' : 'confirmed'}</Lozenge>
    : st.status === 'done' ? <Lozenge appearance="new">they say done</Lozenge>
    : st.status === 'waiting' ? <Lozenge>not yet</Lozenge>
    : mine ? <Lozenge appearance="moved">your turn</Lozenge>
    : <Lozenge appearance="inprogress">in progress</Lozenge>;
  const who = mine ? 'you' : st.signoff ? '' : st.assignee?.displayName?.split(' ')[0] || TEAM_TEXT[st.team] || st.team;
  return (
    <Box xcss={row}>
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Text>{who ? `${st.title} · ${who}` : st.title}</Text>
          {badge}
        </Inline>
        {st.status === 'confirmed' && st.confirmedAt && <Text>{`${lead ? 'Done' : 'Confirmed'} ${when(st.confirmedAt)}`}</Text>}
        {st.status === 'done' && st.doneAt && <Text>{`Said done ${when(st.doneAt)}`}</Text>}
        {st.status === 'open' && st.openedAt && <Text>{`Waiting ${sinceText(st.openedAt)}, since ${when(st.openedAt)}`}</Text>}
        {mine && st.status === 'open' && canAnswer && (
          <Inline space="space.100">
            <Button appearance="primary" isDisabled={busy} onClick={() => onMine(st.id)}>I've done this</Button>
          </Inline>
        )}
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

// Reference number, who did what and when, and who has it now and for how long.
function Trail({ trail, limit = 6, showWaiting = true }) {
  const [all, setAll] = useState(false);
  if (!trail) return null;
  const rows = all ? trail.rows : trail.rows.slice(-limit);
  return (
    <Stack space="space.075">
      <Inline space="space.100" alignBlock="center" spread="space-between">
        <Text weight="bold">{`Reference ${trail.reference}`}</Text>
        <Text>{`Raised ${when(trail.raisedAt)}`}</Text>
      </Inline>
      {showWaiting && trail.waiting.map((w, i) => (
        <Inline key={`w${i}`} space="space.100" alignBlock="center">
          <Lozenge appearance="moved">{`waiting ${w.waited}`}</Lozenge>
          <Text>{`Now with ${w.who}${w.what ? ` · ${w.what}` : ''}`}</Text>
        </Inline>
      ))}
      {rows.map((r, i) => (
        <Text key={`r${i}`}>{`${when(r.at)} · ${r.who} · ${r.what}`}</Text>
      ))}
      {trail.rows.length > limit && (
        <Button appearance="subtle" onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${trail.rows.length}`}</Button>
      )}
    </Stack>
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
    const res = await invoke('requesterAnswer', { fixed, note });
    setBusy(false);
    setSaying(null);
    if (res.ok) setTicket(res.data);
    else setError(res.error);
  };

  if (ticket === undefined && !error) return <Inline space="space.100" alignBlock="center"><Spinner label="Loading" /><Text>Loading Tiko. The first load can take up to 20 seconds.</Text></Inline>;
  if (!ticket) return <Text>Tiko is routing your request. Refresh in a moment to see who has it.</Text>;
  if (ticket.stage === 'not_request') return <Text>This was passed to the service desk.</Text>;

  if (ticket.steps) {
    const lead = ticket.signOff === 'lead';
    const confirmed = ticket.steps.filter((x) => x.status === 'confirmed').length;
    const call = async (name, payload) => {
      setBusy(true);
      setError(null);
      const res = await invoke(name, payload);
      setBusy(false);
      if (res.ok) setTicket(res.data);
      else setError(res.error);
    };
    const onAnswer = (stepId, ok, note) => call('confirmStep', { stepId, ok, note });
    const onMine = (stepId) => call('requesterStepDone', { stepId });
    return (
      <Stack space="space.150">
        {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
        <Heading size="medium">{`${ticket.playbookLabel}: ${confirmed} of ${ticket.steps.length} ${lead ? 'done' : 'confirmed'}`}</Heading>
        <Trail trail={ticket.trail} limit={3} showWaiting={false} />
        <Text>
          {ticket.ordered ? 'Each step is passed to the next person as soon as the one before is done, so you never have to ask where it is. ' : 'Each team says when its step is done. '}
          {lead ? `${ticket.approverName || 'The lead'} signs it off at the end.` : 'You confirm each one. It is only finished when you have confirmed every step.'}
        </Text>
        {ticket.closedEarly?.kind === 'agent' && ticket.stage !== 'verified' && <SectionMessage appearance="warning" title="An AI agent marked this resolved"><Text>{ticket.closedEarly.refused ? `${ticket.closedEarly.by || 'An automation'} tried to close it. Jira refused, so you can check each step first.` : `${ticket.closedEarly.by || 'An automation'} closed it. Tiko reopened it so you can check each step first.`}</Text></SectionMessage>}
        {ticket.steps.map((st) => (
          <StepRow key={st.id} st={st} lead={lead} canAnswer={ticket.viewerIsRequester} busy={busy} onAnswer={onAnswer} onMine={onMine} />
        ))}
        {ticket.stage === 'verified' && <SectionMessage appearance="success" title="All done"><Text>{lead ? `${ticket.approverName || 'The lead'} signed it off. Thank you.` : 'You confirmed every step. Thank you.'}</Text></SectionMessage>}
      </Stack>
    );
  }

  return (
    <Stack space="space.200">
      {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
      <ProgressTracker items={steps(ticket)} label="Request progress" />
      <Trail trail={ticket.trail} />
      {ticket.attempts > 1 && <Text>Attempt {ticket.attempts} — we sent it back when you told us it wasn't sorted.</Text>}

      {ticket.stage === 'awaiting_requester' && ticket.viewerIsRequester && !saying && (
        <Stack space="space.100">
          <Heading size="medium">Is it really sorted?</Heading>
          <Text>{ticket.closedEarly?.kind === 'agent' ? `An AI agent (${ticket.closedEarly.by || 'automation'}) marked this resolved. It only counts when you say so.` : "They say it's done. It only counts when you say so."}</Text>
          <Inline space="space.150">
            <Button appearance="primary" isDisabled={busy} onClick={() => answer(true)}>Yes, it's sorted</Button>
            <Button appearance="danger" isDisabled={busy} onClick={() => setSaying('no')}>No, not yet</Button>
          </Inline>
        </Stack>
      )}
      {ticket.stage === 'awaiting_requester' && ticket.viewerIsRequester && saying === 'no' && (
        <Stack space="space.100">
          <Label labelFor="what">What's still missing? (optional)</Label>
          <TextArea id="what" placeholder="e.g. laptop arrived but no badge yet" onChange={(e) => setNote(e.target.value)} />
          <Inline space="space.100">
            <Button appearance="danger" isDisabled={busy} onClick={() => answer(false)}>Send it back</Button>
            <Button appearance="subtle" onClick={() => setSaying(null)}>Cancel</Button>
          </Inline>
        </Stack>
      )}
      {ticket.stage === 'awaiting_requester' && !ticket.viewerIsRequester && <Text>Waiting for the person who raised this to confirm.</Text>}
      {ticket.stage === 'verified' && <SectionMessage appearance="success" title="Done"><Text>You confirmed it's done. Thank you.</Text></SectionMessage>}
      {ticket.stage === 'closed_unconfirmed' && ticket.viewerIsRequester && (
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
