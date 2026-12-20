// Assignee view inside the Jira issue: what Tiko understood, and two big buttons.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Stack, Inline, Text, Heading, Button, SectionMessage, Spinner, TextArea, Label, List, ListItem, Lozenge, DynamicTable, Link, xcss } from '@forge/react';
import { invoke, rovo } from '@forge/bridge';
import { UrgencyLozenge, StageLozenge, EVENT_TEXT, when } from './shared.jsx';

const card = xcss({ padding: 'space.150', borderRadius: 'border.radius.200', backgroundColor: 'color.background.neutral.subtle', borderWidth: 'border.width', borderStyle: 'solid', borderColor: 'color.border' });

const STEP_APPEARANCE = { waiting: 'default', open: 'inprogress', done: 'new', confirmed: 'success' };
const STEP_TEXT = { waiting: 'not its turn yet', open: 'their turn', done: 'waiting for requester', confirmed: 'confirmed' };
const CHECK_APPEARANCE = { ok: 'success', warn: 'moved', missing: 'removed' };
const CHECK_TEXT = { ok: 'ok', warn: 'look at this', missing: 'missing' };

// Tiko's first pass on a contract: the team's own checks, read by Rovo, decided by the legal team.
function ContractCheck({ ticket, busy, call }) {
  const [showLang, setShowLang] = useState(null);
  const [rovoMsg, setRovoMsg] = useState(null);
  const c = ticket.contractCheck;
  const ask = async () => {
    setRovoMsg(null);
    try {
      await rovo.open({ type: 'forge', agentKey: 'tiko-agent', agentName: 'Tiko', prompt: `Check the contract on ${ticket.key} and translate it` });
    } catch (e) {
      setRovoMsg(`Open Rovo and ask Tiko: "Check the contract on ${ticket.key} and translate it".`);
    }
  };
  if (!c) {
    return (
      <Box xcss={card}>
        <Stack space="space.100">
          <Heading size="xsmall">Contract check</Heading>
          <Text>Tiko's Rovo agent reads this contract against your team's checks (Tiko page → Settings) and translates it. It runs on your Rovo allowance; the legal team decides.</Text>
          <Inline space="space.100"><Button appearance="primary" isDisabled={busy} onClick={ask}>Check with Tiko in Rovo</Button></Inline>
          {rovoMsg && <Text>{rovoMsg}</Text>}
        </Stack>
      </Box>
    );
  }
  const n = { ok: 0, warn: 0, missing: 0 };
  for (const i of c.items) n[i.status] += 1;
  const langs = Object.keys(c.translations || {});
  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Heading size="xsmall">{`Contract check · ${n.ok} ok · ${n.warn} to look at · ${n.missing} missing`}</Heading>
        <Text>{`First pass by ${c.by}, ${when(c.at)}${c.sourceLanguage ? ` · written in ${c.sourceLanguage}` : ''}. Not legal advice.`}</Text>
        <DynamicTable
          head={{ cells: [{ key: 's', content: 'Result' }, { key: 'c', content: 'Check' }, { key: 'n', content: 'What the contract says' }] }}
          rows={c.items.map((i, k) => ({ key: `c${k}`, cells: [{ key: 's', content: <Lozenge appearance={CHECK_APPEARANCE[i.status]}>{CHECK_TEXT[i.status]}</Lozenge> }, { key: 'c', content: i.check }, { key: 'n', content: i.note || '' }] }))}
        />
        {langs.length > 0 && (
          <Inline space="space.100" shouldWrap>
            {langs.map((l) => <Button key={l} appearance={showLang === l ? 'primary' : 'default'} onClick={() => setShowLang(showLang === l ? null : l)}>{`${l} translation`}</Button>)}
          </Inline>
        )}
        {showLang && <Stack space="space.050">{c.translations[showLang].split('\n').filter((l) => l.trim()).map((l, k) => <Text key={k}>{l}</Text>)}</Stack>}
        {c.reviewed ? (
          <SectionMessage appearance={c.reviewed.agree ? 'success' : 'warning'} title={c.reviewed.agree ? 'Legal team agreed' : 'Legal team changed the check'}>
            <Text>{`${c.reviewed.by}, ${when(c.reviewed.at)}${c.reviewed.note ? `: "${c.reviewed.note}"` : ''}`}</Text>
          </SectionMessage>
        ) : (
          <Inline space="space.100">
            <Button appearance="primary" isDisabled={busy} onClick={() => call('reviewContract', { agree: true })}>Check looks right</Button>
            <Button isDisabled={busy} onClick={ask}>Check again</Button>
          </Inline>
        )}
      </Stack>
    </Box>
  );
}

const TEAM_TEXT = { it: 'IT', hr: 'People / HR', finance: 'Finance', legal: 'Legal', facilities: 'Facilities', general: 'General' };

function StepChecklist({ ticket, busy, onDone, onRush }) {
  const lead = ticket.signOff === 'lead';
  const head = { cells: ['Step', 'Who', 'Status', ''].map((c) => ({ key: c || 'act', content: c })) };
  const rows = ticket.steps.map((st) => ({
    key: st.id,
    cells: [
      { key: 't', content: st.title },
      { key: 'who', content: st.owner === 'requester' ? `${ticket.reporterName || 'The person who asked'} (asked)` : `${st.assignee?.displayName || 'unassigned'}${st.signoff ? '' : ` · ${TEAM_TEXT[st.team] || st.team}`}` },
      { key: 's', content: <Lozenge appearance={STEP_APPEARANCE[st.status]}>{`${st.status === 'confirmed' && lead ? 'done' : STEP_TEXT[st.status]}${st.attempts > 1 ? ` · attempt ${st.attempts}` : ''}${st.nudges ? ` · nudged ${st.nudges}×` : ''}`}</Lozenge> },
      { key: 'a', content: st.status === 'open' ? <Button appearance="primary" isDisabled={busy} onClick={() => onDone(st.id)}>{st.signoff ? 'Sign off' : 'Done'}</Button> : '' },
    ],
  }));
  const finished = ticket.steps.filter((x) => x.status === 'confirmed').length;
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Heading size="xsmall">{`${ticket.playbookLabel} · ${finished} of ${ticket.steps.length} ${lead ? 'done' : 'confirmed by the requester'}`}</Heading>
        {ticket.rush && <Lozenge appearance="removed" isBold>Rush</Lozenge>}
        {!ticket.rush && ['dispatched', 'needs_help', 'reopened'].includes(ticket.stage) && <Button isDisabled={busy} onClick={onRush}>Make it a rush</Button>}
      </Inline>
      {ticket.rush && <Text>Rush lane: each next person hears it's coming before it reaches them, and a waiting step is nudged sooner.</Text>}
      <Text>{`Now with: ${ticket.nowWith || '—'}`}</Text>
      <Text>
        {ticket.ordered ? 'In order: when a step is done, Tiko tells the next person it is their turn, so nobody has to ask where it is. ' : 'Each team marks only its own step done. '}
        {lead ? `${ticket.approverName || 'The lead'} signs it off at the end.` : 'The requester confirms each step; the request closes when every step is confirmed.'}
      </Text>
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
        {ticket.attempts > 1 && <Text>Attempt {ticket.attempts}</Text>}
      </Inline>

      <Box xcss={card}>
        <Stack space="space.075">
          <Heading size="xsmall">What Tiko understood</Heading>
          <Text>{t.summaryEn || ticket.text}</Text>
          <Text>Team: {ticket.teamLabel} · {ticket.playbookLabel ? `Playbook: ${ticket.playbookLabel}` : ticket.category} · Location: {t.location || 'not given'} · Language: {t.language}</Text>
          <Text>Why: {t.reason}</Text>
          <Text>{t.source === 'llm' ? `Routed by Forge LLM · confidence ${Math.round((t.confidence || 0) * 100)}%` : 'Routed by Tiko rules (Forge LLM is off in Settings)'}</Text>
          <Text>Assignee: {ticket.technician?.displayName ? `${ticket.technician.displayName}${ticket.technician.fromJira ? ' (assigned in Jira)' : ''}` : 'nobody yet — assign it in Jira, or pick one per team in Tiko settings'}</Text>
        </Stack>
      </Box>

      {(ticket.isContract || ticket.contractCheck) && <ContractCheck ticket={ticket} busy={busy} call={call} />}
      {ticket.steps && <StepChecklist ticket={ticket} busy={busy} onDone={(stepId) => call('markStepDone', { stepId })} onRush={() => call('setRush', { on: true })} />}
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
      {ticket.closedEarly && ['awaiting_requester', 'reopened'].includes(ticket.stage) && (
        <SectionMessage appearance="warning" title={ticket.closedEarly.refused ? (ticket.closedEarly.kind === 'agent' ? 'An AI agent or automation tried to close it — Jira refused' : 'Someone tried to close it — Jira refused') : (ticket.closedEarly.kind === 'agent' ? 'Closed by an AI agent — not confirmed' : 'Closed before the requester confirmed')}>
          <Text>{`${ticket.closedEarly.by || 'Someone'} ${ticket.closedEarly.refused ? 'tried to close' : 'closed'} this${ticket.closedEarly.kind === 'agent' ? ' (an app: AI agent, bot or automation)' : ''}. ${ticket.closedEarly.refused ? 'Jira refused the close' : 'Tiko moved it back'} and asked ${ticket.reporterName || 'the requester'}. Agents don't grade their own homework.`}</Text>
        </SectionMessage>
      )}
      {ticket.stage === 'awaiting_requester' && !ticket.steps && !ticket.closedEarly && (
        <SectionMessage appearance="information" title="Waiting for the requester">
          <Text>You said it's done. It closes only when the requester confirms — agents (human or AI) don't grade their own homework. If they say it's not sorted, it comes straight back to you.</Text>
        </SectionMessage>
      )}
      {ticket.stage === 'awaiting_requester' && ticket.portalUrl && (
        <Text><Link href={ticket.portalUrl} openNewTab>Open it in the customer portal</Link>, where {ticket.reporterName || 'the requester'} answers.</Text>
      )}
      {ticket.stage === 'verified' && (
        <SectionMessage appearance="success" title={ticket.signOff === 'lead' ? `Signed off by ${ticket.approverName || 'the lead'}` : 'Confirmed by the requester'}>
          <Text>{ticket.signOff === 'lead' ? `${ticket.approverName || 'The lead'} signed it off` : `${ticket.reporterName || 'The requester'} confirmed it's done`}{ticket.verifiedAt ? ` on ${when(ticket.verifiedAt)}` : ''}.</Text>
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
              <Text>{when(h.at)} · {h.type === 'technician_fixed' && h.by && h.by !== 'assignee' ? `${h.by} said done` : EVENT_TEXT[h.type] || h.type}{h.note && h.type !== 'reported' ? ` — ${h.note}` : ''}</Text>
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
