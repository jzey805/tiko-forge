// Service desk lead view: "marked done" vs "confirmed done", every request, examples, and setup.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Stack, Inline, Text, Lozenge, Heading, Button, SectionMessage, Spinner, Tabs, TabList, Tab, TabPanel, DynamicTable, Select, UserPicker, Textfield, TextArea, Label, Toggle, DonutChart, BarChart, Link, EmptyState, xcss, useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { UrgencyLozenge, StageLozenge, when } from './shared.jsx';
import { confirmedSub } from './confirmed.js';
import { heldUp, notAnswered } from '../lib/scorecard.js';

const tile = xcss({ padding: 'space.200', borderRadius: 'border.radius.200', backgroundColor: 'color.background.neutral.subtle' });
const stepBox = xcss({ padding: 'space.150', borderRadius: 'border.radius.100', borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid' });
const bigTile = xcss({ padding: 'space.200', borderRadius: 'border.radius.200', backgroundColor: 'color.background.accent.green.subtlest' });

function Stat({ label, value, sub, strong }) {
  return (
    <Box xcss={strong ? bigTile : tile}>
      <Stack space="space.050">
        <Text size="small">{label}</Text>
        <Heading size="large">{value ?? '—'}</Heading>
        {sub && <Text size="small">{sub}</Text>}
      </Stack>
    </Box>
  );
}

// What people can say, team by team. Shown on an empty site and kept in the Examples tab.
const EXAMPLES = [
  { team: 'IT', say: "VPN won't connect and I have a client call at 9 tomorrow", who: 'IT on call', confirm: 'The employee, once they are connected' },
  { team: 'People / HR', say: 'New starter joins on Monday and has no laptop or badge yet', who: 'People team (with IT and Facilities)', confirm: 'The hiring manager, when everything is ready' },
  { team: 'People / HR', say: "My payslip is missing last month's overtime", who: 'Payroll', confirm: 'The employee, when the money is right' },
  { team: 'Finance', say: 'Please reimburse my taxi receipts from the Melbourne trip', who: 'Accounts payable', confirm: 'The employee, when the money arrives' },
  { team: 'Legal', say: 'Can legal review this customer contract before Friday?', who: 'Legal counsel', confirm: 'The account owner, when they have the redline' },
  { team: 'Facilities', say: "The screen in meeting room 3 won't turn on", who: 'Facilities / AV', confirm: 'The person who booked the room' },
  { team: 'Facilities', say: '3楼靠窗那边空调太热了 (any language)', who: 'Building services', confirm: 'The employee who reported it' },
];

function StuckTable({ stuck, siteUrl }) {
  const head = { cells: ['Request', 'Step', 'With', 'Waiting', 'Nudged'].map((c) => ({ key: c, content: c })) };
  const rows = stuck.map((x, i) => ({
    key: `st-${i}`,
    cells: [
      { key: 'k', content: siteUrl ? <Link href={`${siteUrl}/browse/${x.key}`}>{x.key}</Link> : x.key },
      { key: 's', content: x.rush ? <Inline space="space.050" alignBlock="center"><Lozenge appearance="removed">Rush</Lozenge><Text>{x.step}</Text></Inline> : x.step },
      { key: 'w', content: x.who },
      { key: 'h', content: x.hours >= 48 ? `${Math.round(x.hours / 24)} days` : `${x.hours}h` },
      { key: 'n', content: x.nudges ? `${x.nudges}×` : '—' },
    ],
  }));
  return <DynamicTable head={head} rows={rows} />;
}

// Whose "done" held up: each AI agent, bot or rule, graded by the people who asked.
function ReportCard({ rows }) {
  const head = { cells: ['AI agent, bot or rule', 'Said done', 'Jira refused', 'Requester said yes', 'Sent back', 'No answer', 'Held up'].map((c) => ({ key: c, content: c })) };
  const body = rows.map((r) => ({
    key: `rc-${r.name}`,
    cells: [
      { key: 'n', content: r.name },
      { key: 'd', content: String(r.saidDone) },
      { key: 'j', content: String(r.refused) },
      { key: 'y', content: String(r.confirmed) },
      { key: 'b', content: String(r.sentBack) },
      { key: 'w', content: notAnswered(r) },
      { key: 'h', content: <Lozenge appearance={!(r.confirmed + r.sentBack) ? 'default' : r.sentBack ? 'moved' : 'success'}>{heldUp(r)}</Lozenge> },
    ],
  }));
  return (
    <Stack space="space.100">
      <Heading size="small">AI report card: whose "done" held up?</Heading>
      <Text>Graded by the people who asked, not by another AI. Silence never counts as a yes.</Text>
      <DynamicTable head={head} rows={body} />
    </Stack>
  );
}

function ExamplesTable() {
  const head = { cells: ['Team', 'Someone says…', 'Tiko sends it to', 'Closed only when…'].map((c) => ({ key: c, content: c })) };
  const rows = EXAMPLES.map((e, i) => ({ key: `ex-${i}`, cells: [{ key: 't', content: e.team }, { key: 's', content: `"${e.say}"` }, { key: 'w', content: e.who }, { key: 'c', content: e.confirm }] }));
  return <DynamicTable head={head} rows={rows} />;
}

function FirstSteps({ steps, admin, reload, siteUrl }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  if (!steps || !admin) return null; // its buttons are for admins
  const done = [steps.setUp, steps.examples, !!steps.bot, !!steps.answered];
  const count = done.filter(Boolean).length;
  const run = async (name, payload, ok) => {
    setBusy(true);
    setMsg({ appearance: 'information', text: name === 'createSamples' ? 'Creating 18 example requests and routing them. About a minute; keep this page open.' : 'The bot is trying to close an example request…' });
    const r = await invoke(name, payload);
    setBusy(false);
    setMsg(r.ok ? { appearance: 'success', text: ok(r.data) } : { appearance: 'error', text: r.error });
    reload();
  };
  const tick = (i) => (done[i] ? <Lozenge appearance="success">Done</Lozenge> : <Lozenge>{`Step ${i + 1}`}</Lozenge>);
  const open = (key) => (siteUrl ? <Link href={`${siteUrl}/browse/${key}`} openNewTab>{key}</Link> : <Text>{key}</Text>);
  return (
    <Box xcss={xcss({ borderColor: 'color.border', borderWidth: 'border.width', borderStyle: 'solid', borderRadius: 'border.radius', padding: 'space.200' })}>
      <Stack space="space.150">
        <Inline spread="space-between" alignBlock="center">
          <Heading size="small">Try Tiko in four steps</Heading>
          <Text>{`${count} of 4 done`}</Text>
        </Inline>
        <Inline space="space.100" alignBlock="center">
          {tick(0)}
          <Text>Set up: in the Settings tab pick your service project, click Testing alone? Make me every assignee, then Save settings.</Text>
        </Inline>
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {tick(1)}
          <Text>Load the 18 example requests.</Text>
          {!done[1] && <Button isDisabled={busy || !done[0]} onClick={() => run('createSamples', { packs: [] }, (d) => `Created ${d.created.length} example requests. Tiko routes each one within seconds.`)}>Load examples</Button>}
        </Inline>
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {tick(2)}
          <Text>Let a bot try to close one, the way an AI agent would.</Text>
          {!done[2] && <Button isDisabled={busy || !done[1]} onClick={() => run('botTriesToClose', {}, (d) => (d.refused ? `Jira refused the bot on ${d.key}. Tiko is asking the person who asked.` : `The bot closed ${d.key}; Tiko moved it back and is asking the person who asked.`))}>Let a bot try</Button>}
          {steps.bot && <Text>{steps.bot.refused ? 'Jira refused the close on' : 'Tiko moved it back on'}</Text>}
          {steps.bot && open(steps.bot.key)}
          {steps.bot && !steps.bot.refused && <Text>(add the validator, Settings section 3, to see Jira refuse)</Text>}
        </Inline>
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {tick(3)}
          <Text>{steps.bot && !steps.answered ? 'Answer as the person who asked: open' : 'Answer as the person who asked, in the customer portal.'}</Text>
          {steps.bot && !steps.answered && open(steps.bot.key)}
          {steps.bot && !steps.answered && <Text>, then Open it in the customer portal in the Tiko panel, and press Yes or No, not yet at the bottom.</Text>}
          {steps.answered && <Text>{steps.answered.yes ? `They said yes on ${steps.answered.key}, so it closed.` : `They said not yet on ${steps.answered.key}, so it went back to the team.`}</Text>}
        </Inline>
        {msg && <SectionMessage appearance={msg.appearance}><Text>{msg.text}</Text></SectionMessage>}
      </Stack>
    </Box>
  );
}

function Overview({ data, reload, siteUrl }) {
  const m = data.metrics;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  if (!m.reported) {
    return (
      <Stack space="space.200">
        <FirstSteps steps={data.firstSteps} admin={data.admin} reload={reload} siteUrl={siteUrl} />
        <EmptyState
          header="No requests yet"
          description="Say it once, in one sentence. Tiko routes it to the right team, and it's only closed when the person who asked says it's done. Choose your service project in Settings, then load an example pack."
        />
        <Heading size="small">What people can ask Tiko</Heading>
        <ExamplesTable />
      </Stack>
    );
  }
  const stageData = [
    { label: 'Open (with the team)', value: m.open },
    { label: 'Waiting for the requester', value: m.waitingForRequester },
    { label: 'Confirmed by the requester', value: m.confirmedByRequester },
    { label: 'Closed, never confirmed', value: m.closedUnconfirmed },
  ].filter((d) => d.value > 0);
  const teamData = Object.entries(m.byTeam || {}).map(([team, v]) => ({ team, requests: v.total }));
  return (
    <Stack space="space.300">
      <FirstSteps steps={data.firstSteps} admin={data.admin} reload={reload} siteUrl={siteUrl} />
      <SectionMessage appearance={m.stuck?.length ? 'warning' : 'information'} title={'Nobody had to ask "where is it?"'}>
        <Text>
          {`Tiko passed ${m.handoffs || 0} steps to the next person the moment the one before was done. `}
          {m.stuck?.length ? `${m.stuck.length} ${m.stuck.length === 1 ? 'step is' : 'steps are'} waiting longer than ${data.settings?.stepHours || 24}h: the people who have them were nudged.` : 'Nothing is stuck right now.'}
        </Text>
        <Text>
          {m.technicianSaidFixed} requests were marked done, by teams or bots, and requesters confirmed {m.doneThenConfirmed ?? m.confirmedByRequester} of them.
          {m.reopened ? ` ${m.reopened} came back after a "done".` : ''}
          {m.agentClosed ? ` AI agents and bots said "done" ${m.agentClosed} ${m.agentClosed === 1 ? 'time' : 'times'}: the people who asked confirmed ${m.agentConfirmed} and sent ${m.agentSentBack} back.` : ''}
        </Text>
      </SectionMessage>
      {m.reportCard?.length > 0 && <ReportCard rows={m.reportCard} />}
      <Inline space="space.200" shouldWrap>
        <Stat label="Passed on, nobody asked" value={m.handoffs || 0} sub="steps handed to the next person" strong />
        <Stat label="Stuck now" value={m.stuck?.length || 0} sub={`waiting over ${data.settings?.stepHours || 24}h`} />
        <Stat label="Raised" value={m.reported} sub={m.emergencies ? `${m.emergencies} emergency` : null} />
        <Stat label="Open now" value={m.open} />
        <Stat label="Marked done" value={m.technicianSaidFixed} />
        <Stat label="Confirmed by requesters" value={m.doneThenConfirmed ?? m.confirmedByRequester} sub={confirmedSub(m)} strong />
        <Stat label="Sent back by requesters" value={m.reopened} sub={m.firstTimeFixRate != null ? `${m.firstTimeFixRate}% done first time` : null} />
        <Stat label="Closed, never confirmed" value={m.closedUnconfirmed} sub={m.waitingForRequester ? `${m.waitingForRequester} waiting now` : null} />
        <Stat label="Closed by AI agents and bots" value={m.agentClosed || 0} sub={m.agentClosed ? `${m.agentConfirmed} confirmed · ${m.agentSentBack} sent back` : 'none yet'} />
      </Inline>
      {m.stuck?.length > 0 && (
        <Stack space="space.100">
          <Heading size="small">Where it's stuck</Heading>
          <StuckTable stuck={m.stuck} siteUrl={siteUrl} />
        </Stack>
      )}
      <Stack space="space.200">
        {stageData.length > 0 && (
          <Box>
            <DonutChart data={stageData} colorAccessor="label" valueAccessor="value" labelAccessor="label" title="Where every request stands" subtitle="Only the requester moves a request into 'confirmed'" height={280} />
          </Box>
        )}
        {teamData.length > 1 && (
          <Box>
            <BarChart data={teamData} xAccessor="team" yAccessor="requests" title="Requests by team" subtitle="One front door for every team" height={280} />
          </Box>
        )}
      </Stack>
      {data.admin && <Inline space="space.100" alignBlock="center">
        <Button isDisabled={busy} onClick={async () => { setBusy(true); const r = await invoke('runRemindersNow'); setBusy(false); setMsg(r.ok ? `Nudged ${r.data.nudgedSteps?.length || 0} waiting steps · reminded ${r.data.reminded.length} requesters · closed unconfirmed: ${r.data.closed.length}` : r.error); reload(); }}>
          Send reminders now
        </Button>
        <Button isDisabled={busy} onClick={async () => { setBusy(true); const r = await invoke('letADayPass'); setBusy(false); setMsg(r.ok ? `A day passed on ${r.data.moved.length} open requests · nudged ${r.data.nudgedSteps?.length || 0} waiting steps · reminded ${r.data.reminded.length} requesters` : r.error); reload(); }}>
          Demo: let a day pass
        </Button>
        {msg && <Text>{msg}</Text>}
      </Inline>}
    </Stack>
  );
}

function Requests({ data, siteUrl }) {
  const head = { cells: ['Request', 'What they said', 'Team', 'Kind', 'Urgency', 'Stage', 'Attempt', 'Now with', 'Raised'].map((c) => ({ key: c, content: c })) };
  const rows = data.tickets.map((t) => ({
    key: t.key,
    cells: [
      { key: 'k', content: siteUrl ? <Link href={`${siteUrl}/browse/${t.key}`}>{t.key}</Link> : t.key },
      { key: 's', content: (t.text || '').split('\n')[0].slice(0, 70) },
      { key: 't', content: t.teamLabel },
      { key: 'cat', content: t.category },
      { key: 'u', content: <UrgencyLozenge urgency={t.triage?.urgency} /> },
      { key: 'st', content: <StageLozenge stage={t.stage} label={t.stageLabel} /> },
      { key: 'a', content: String(t.attempts) },
      { key: 'tech', content: t.nowWith || '—' },
      { key: 'c', content: when(t.createdAt) },
    ],
  }));
  return <DynamicTable head={head} rows={rows} rowsPerPage={15} emptyView="No requests yet" />;
}

const NEW_STEP = { title: '', owner: 'team', team: 'general', personId: null };

function toDraft(p, leadDefault) {
  return {
    key: p.custom ? p.key : null,
    label: p.label || '',
    match: (p.match || []).join(', '),
    ordered: p.ordered !== false,
    signOff: p.signOff || 'requester',
    leadId: p.lead?.accountId || leadDefault || null,
    steps: (p.steps || []).map((s) => ({ title: s.title, owner: s.owner || 'team', team: s.team || p.owner || 'general', personId: s.person?.accountId || null })),
  };
}

// A team writes down how it already works, once. Tiko then runs every matching request through it.
function Processes({ setup, onSaved }) {
  const [list, setList] = useState(setup.settings.playbooks || []);
  const [draft, setDraft] = useState(null);
  const [rev, setRev] = useState(0);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const teamName = Object.fromEntries(setup.teams.map((t) => [t.value, t.label]));
  const ownerOpts = [...setup.teams.map((t) => ({ label: `Team: ${t.label}`, value: `team:${t.value}` })), { label: 'The person who asked', value: 'requester' }, { label: 'One person (pick below)', value: 'person' }];
  const signOpts = [{ label: 'The person who asked', value: 'requester' }, { label: 'A lead signs it off', value: 'lead' }];
  const open = (d) => { setDraft(d); setRev((r) => r + 1); setMsg(null); };
  const setStep = (i, patch) => setDraft({ ...draft, steps: draft.steps.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const save = async () => {
    setBusy(true);
    const owner = draft.steps.find((x) => x.owner === 'team')?.team || 'general';
    const r = await invoke('saveProcess', { ...draft, owner });
    setBusy(false);
    if (!r.ok) return setMsg({ appearance: 'error', text: r.error });
    setList(r.data);
    setMsg({ appearance: 'success', text: `Saved "${draft.label}". New requests that mention "${draft.match.split(',')[0].trim()}" now follow it.` });
    setDraft(null);
    onSaved();
  };
  const remove = async (key) => {
    setBusy(true);
    const r = await invoke('deleteProcess', { key });
    setBusy(false);
    if (r.ok) setList(r.data);
  };
  const who = (p) => (p.signOff === 'lead' ? `${p.lead?.displayName || 'A lead'} signs off` : 'The person who asked');
  const head = { cells: ['Process', 'Used when a request mentions', 'Steps', 'Decides it is done', ''].map((c) => ({ key: c || 'act', content: c })) };
  const rows = list.map((p) => ({
    key: p.key,
    cells: [
      { key: 'n', content: p.label },
      { key: 'm', content: p.match.slice(0, 4).join(', ') },
      { key: 's', content: `${p.steps.length}${p.ordered ? ', in order' : ''}` },
      { key: 'd', content: who(p) },
      { key: 'a', content: <Inline space="space.050"><Button appearance="subtle" isDisabled={busy} onClick={() => open(toDraft(p))}>Edit</Button><Button appearance="subtle" isDisabled={busy} onClick={() => remove(p.key)}>Remove</Button></Inline> },
    ],
  }));

  return (
    <Stack space="space.150">
      <Heading size="small">5. Your own processes</Heading>
      <Text>Write down how your team already does it, once: the steps, who does each, and who decides it's done. When a request mentions one of its words, Tiko splits it into these steps, tells each person when it's their turn, and nudges anyone who has had a step too long. Chat stays for ideas; nobody has to ask "where is it?".</Text>
      {msg && <SectionMessage appearance={msg.appearance}><Text>{msg.text}</Text></SectionMessage>}
      {list.length > 0 && <DynamicTable head={head} rows={rows} />}
      <Text size="small">{`Built in, every step at once: ${(setup.builtIn || []).map((b) => b.label).join(', ')}.`}</Text>
      {!draft && (
        <Inline space="space.100" shouldWrap>
          <Button appearance="primary" isDisabled={busy} onClick={() => open({ key: null, label: '', match: '', ordered: true, signOff: 'requester', leadId: null, steps: [{ ...NEW_STEP }] })}>New process</Button>
          {(setup.templates || []).map((t) => (
            <Button key={t.value} isDisabled={busy} onClick={() => open(toDraft(t, setup.settings.managerAccountId))}>{`Start from: ${t.label}`}</Button>
          ))}
        </Inline>
      )}
      {draft && (
        <Box xcss={tile}>
          <Stack space="space.150">
            <Heading size="xsmall">{draft.key ? `Edit "${draft.label}"` : 'New process'}</Heading>
            <Label labelFor="p-name">Name</Label>
            <Textfield id="p-name" value={draft.label} placeholder="Client campaign" onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
            <Label labelFor="p-words">Tiko uses it when a request mentions (comma separated)</Label>
            <Textfield id="p-words" value={draft.match} placeholder="campaign, pitch for, 广告方案" onChange={(e) => setDraft({ ...draft, match: e.target.value })} />
            <Text weight="medium">Steps</Text>
            {draft.steps.map((x, i) => (
              <Box key={`step-${rev}-${i}`} xcss={stepBox}>
                <Stack space="space.075">
                  <Label labelFor={`p-step-${i}`}>{`Step ${i + 1}`}</Label>
                  <Textfield id={`p-step-${i}`} value={x.title} placeholder="What happens in this step" onChange={(e) => setStep(i, { title: e.target.value })} />
                  <Select inputId={`p-owner-${i}`} options={ownerOpts} value={ownerOpts.find((o) => o.value === (x.owner === 'team' ? `team:${x.team}` : x.owner))} onChange={(o) => { const v = o?.value || 'team:general'; setStep(i, v.startsWith('team:') ? { owner: 'team', team: v.slice(5), personId: null } : { owner: v }); }} />
                  {x.owner === 'person' && <UserPicker name={`p-person-${i}`} label="Who does this step" defaultValue={x.personId || undefined} onChange={(u) => setStep(i, { personId: u?.id || null })} />}
                  {x.owner === 'team' && <Text size="small">{`Goes to whoever handles ${teamName[x.team] || x.team} (section 2).`}</Text>}
                  {draft.steps.length > 1 && <Inline><Button appearance="subtle" onClick={() => { setDraft({ ...draft, steps: draft.steps.filter((_, j) => j !== i) }); setRev((r) => r + 1); }}>Remove this step</Button></Inline>}
                </Stack>
              </Box>
            ))}
            <Inline><Button onClick={() => setDraft({ ...draft, steps: [...draft.steps, { ...NEW_STEP }] })}>Add a step</Button></Inline>
            <Inline space="space.100" alignBlock="center">
              <Toggle id="p-ordered" isChecked={draft.ordered} onChange={() => setDraft({ ...draft, ordered: !draft.ordered })} />
              <Label labelFor="p-ordered">In order: a step starts when the one before is done, and its owner is told it's their turn</Label>
            </Inline>
            <Label labelFor="p-sign">Who decides it's done</Label>
            <Select inputId="p-sign" options={signOpts} value={signOpts.find((o) => o.value === draft.signOff)} onChange={(o) => setDraft({ ...draft, signOff: o?.value || 'requester' })} />
            {draft.signOff === 'lead' && <UserPicker key={`lead-${rev}`} name="p-lead" label="Lead who signs it off" defaultValue={draft.leadId || undefined} onChange={(u) => setDraft({ ...draft, leadId: u?.id || null })} />}
            <Inline space="space.100">
              <Button appearance="primary" isDisabled={busy} onClick={save}>Save process</Button>
              <Button appearance="subtle" isDisabled={busy} onClick={() => setDraft(null)}>Cancel</Button>
            </Inline>
          </Stack>
        </Box>
      )}
    </Stack>
  );
}

function Settings({ onSaved }) {
  const [setup, setSetup] = useState(null);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pickerKey, setPickerKey] = useState(0);

  useEffect(() => {
    invoke('getSetup').then((r) => {
      if (!r.ok) return setMsg({ appearance: 'error', text: r.error });
      setSetup(r.data);
      const s = r.data.settings;
      setForm({
        projectKey: s.projectKey,
        technicians: Object.fromEntries(Object.entries(s.technicians || {}).map(([k, v]) => [k, v.accountId])),
        managerAccountId: s.managerAccountId,
        reminderHours: s.reminderHours,
        maxReminders: s.maxReminders,
        stepHours: s.stepHours || 24,
        rushHours: s.rushHours || 4,
        aiEnabled: s.aiEnabled === true,
        contractChecks: (s.contractChecks?.length ? s.contractChecks : r.data.defaultChecks || []).join('\n'),
        translateTo: (s.translateTo?.length ? s.translateTo : r.data.defaultLanguages || []).join(', '),
      });
    });
  }, []);

  if (!setup || !form) return msg ? <SectionMessage appearance="error"><Text>{msg.text}</Text></SectionMessage> : <Spinner />;

  const deskOptions = setup.desks.map((d) => ({ label: `${d.name} (${d.projectKey})`, value: d.projectKey }));
  const save = async () => {
    setBusy(true);
    const r = await invoke('saveSettings', { ...form, contractChecks: String(form.contractChecks || '').split('\n'), translateTo: String(form.translateTo || '').split(',') });
    setBusy(false);
    setMsg(r.ok ? { at: 'save', appearance: 'success', text: 'Saved.' } : { at: 'save', appearance: 'error', text: r.error });
    if (r.ok) onSaved();
  };
  const samples = async (packs) => {
    setBusy(true);
    setMsg({ at: 'samples', working: true, text: `Creating ${packs.length ? 'the' : '18'} example requests and routing them. This takes about a minute; keep this page open.` });
    await invoke('saveSettings', form);
    const r = await invoke('createSamples', { packs });
    setBusy(false);
    setMsg(r.ok ? { at: 'samples', appearance: 'success', text: `Created ${r.data.created.length} synthetic requests (${r.data.created.join(', ')}) using request type "${r.data.requestType}". Tiko routes each one within a few seconds; see them on the Requests tab (Refresh).` } : { at: 'samples', appearance: 'error', text: r.error });
    if (r.ok) onSaved();
  };

  // Each result shows next to the button that was pressed, not at the top of this long page.
  const note = (at) => (msg && msg.at === at ? (msg.working
    ? <Inline space="space.100" alignBlock="center"><Spinner size="small" /><Text>{msg.text}</Text></Inline>
    : <SectionMessage appearance={msg.appearance}><Text>{msg.text}</Text></SectionMessage>) : null);

  return (
    <Stack space="space.300">
      {msg && !msg.at && <SectionMessage appearance={msg.appearance}><Text>{msg.text}</Text></SectionMessage>}
      <Stack space="space.100">
        <Heading size="small">1. Service project</Heading>
        <Text>New requests in this Jira Service Management project are read and routed by Tiko.</Text>
        {deskOptions.length ? (
          <Select inputId="desk" options={deskOptions} value={deskOptions.find((o) => o.value === form.projectKey)} onChange={(o) => setForm({ ...form, projectKey: o?.value })} />
        ) : (
          <SectionMessage appearance="warning"><Text>No service projects found. Create one from the "Facilities" or "General service management" template first.</Text></SectionMessage>
        )}
      </Stack>
      <Stack space="space.100">
        <Heading size="small">2. Who handles what</Heading>
        <Text>Pick who handles requests for each team. "General" catches everything else. Leave blank to keep requests unassigned.</Text>
        <Inline space="space.100" alignBlock="center">
          <Button isDisabled={busy} onClick={async () => {
            setBusy(true);
            await invoke('saveSettings', { projectKey: form.projectKey, reminderHours: form.reminderHours, maxReminders: form.maxReminders, aiEnabled: form.aiEnabled });
            const r = await invoke('assignAllToMe');
            setBusy(false);
            if (r.ok) {
              setForm({ ...form, technicians: Object.fromEntries(Object.entries(r.data.technicians).map(([k, v]) => [k, v.accountId])), managerAccountId: r.data.managerAccountId });
              setMsg({ at: 'assign', appearance: 'success', text: 'You now handle every team and are the service desk lead. Good for a one-person test site. Press Save settings below to keep the rest.' });
              setPickerKey((k) => k + 1);
              onSaved();
            } else setMsg({ at: 'assign', appearance: 'error', text: r.error });
          }}>Testing alone? Make me every assignee</Button>
        </Inline>
        {note('assign')}
        {setup.teams.map((tr) => (
          <UserPicker key={`${tr.value}-${pickerKey}`} name={`tech-${tr.value}`} label={tr.label} defaultValue={form.technicians[tr.value]} onChange={(u) => setForm((f) => ({ ...f, technicians: { ...f.technicians, [tr.value]: u?.id || null } }))} />
        ))}
        <UserPicker key={`manager-${pickerKey}`} name="manager" label="Service desk lead (gets help requests and anything that is not a request)" defaultValue={form.managerAccountId || undefined} onChange={(u) => setForm((f) => ({ ...f, managerAccountId: u?.id || null }))} />
      </Stack>
      <Stack space="space.100">
        <Heading size="small">3. Reminders</Heading>
        <Label labelFor="hours">Hours before reminding a requester who hasn't answered</Label>
        <Textfield id="hours" type="number" value={String(form.reminderHours)} onChange={(e) => setForm({ ...form, reminderHours: e.target.value })} />
        <Label labelFor="max">Reminders before closing as "not confirmed"</Label>
        <Textfield id="max" type="number" value={String(form.maxReminders)} onChange={(e) => setForm({ ...form, maxReminders: e.target.value })} />
        <Label labelFor="stephours">Hours a step can wait before Tiko nudges whoever has it (the second nudge also tells the lead)</Label>
        <Textfield id="stephours" type="number" value={String(form.stepHours)} onChange={(e) => setForm({ ...form, stepHours: e.target.value })} />
        <Label labelFor="rushhours">Hours a rush step can wait: urgent requests, and any request someone marks "Make it a rush"</Label>
        <Textfield id="rushhours" type="number" value={String(form.rushHours)} onChange={(e) => setForm({ ...form, rushHours: e.target.value })} />
        <Inline space="space.100" alignBlock="center">
          <Toggle id="ai" isChecked={form.aiEnabled} onChange={() => setForm({ ...form, aiEnabled: !form.aiEnabled })} />
          <Label labelFor="ai">Use Forge LLM for triage (off = keyword rules only)</Label>
        </Inline>
        <Text>On: the request's summary and description go to a model hosted by Atlassian through Forge LLM, inside Atlassian. Off: nothing is sent to any model.</Text>
        <SectionMessage appearance="information" title="Make Jira itself refuse an early close (recommended)">
          <Text>Tiko ships a workflow validator, "Only the requester closes it (Tiko)". Add it to the transitions into Done or Resolved in this project's workflow (Space settings → Request management → Workflows → edit → the transition → Rules → Validate details). Then nobody can close a request Tiko tracks, not a person, an automation rule or an AI agent, until the requester confirms. Without it, Tiko moves an early close back and asks the requester.</Text>
          <Text>Testing alone? You raised the example requests, so if you close one yourself, that counts as your own yes and it closes. To see Jira refuse, press Let a bot try to close one below (guide section 4).</Text>
        </SectionMessage>
      </Stack>
      <Stack space="space.100">
        <Heading size="small">4. Contract checks</Heading>
        <Text>The checks your legal team runs on every contract, one per line. Tiko's Rovo agent reads each contract against them and translates it; your team makes the call.</Text>
        <Label labelFor="checks">Checks</Label>
        <TextArea id="checks" value={form.contractChecks} onChange={(e) => setForm({ ...form, contractChecks: e.target.value })} />
        <Label labelFor="langs">Translate contracts into (comma separated)</Label>
        <Textfield id="langs" value={form.translateTo} onChange={(e) => setForm({ ...form, translateTo: e.target.value })} />
      </Stack>
      <Button appearance="primary" isDisabled={busy} onClick={save}>Save settings</Button>
      {note('save')}
      <Processes setup={setup} onSaved={onSaved} />
      <Stack space="space.100">
        <Heading size="small">6. Load example requests</Heading>
        <Text>See how each team uses Tiko. Each pack adds a few synthetic requests from a fictional company, Maple &amp; Co.</Text>
        <Inline space="space.100" shouldWrap>
          <Button appearance="primary" isDisabled={busy || !form.projectKey} onClick={() => samples([])}>All examples</Button>
          {(setup.packs || []).map((p) => (
            <Button key={p.value} isDisabled={busy || !form.projectKey} onClick={() => samples([p.value])}>{`${p.label} (${p.count})`}</Button>
          ))}
        </Inline>
        {note('samples')}
        <Text>Then see what an AI agent or a bot meets when it tries to close a request.</Text>
        <Inline space="space.100">
          <Button isDisabled={busy} onClick={async () => {
            setBusy(true);
            setMsg({ at: 'bot', working: true, text: 'The bot is trying to close an example request…' });
            const r = await invoke('botTriesToClose');
            setBusy(false);
            setMsg(r.ok
              ? { at: 'bot', appearance: r.data.refused ? 'success' : 'warning', text: r.data.refused
                ? `The bot tried to close ${r.data.key} (${r.data.summary}). Jira refused: only the person who asked can close it. Tiko is asking them now. Open ${r.data.key} to see it, then answer in the customer portal.`
                : `The bot closed ${r.data.key} (${r.data.summary}), because the validator isn't on this workflow yet (step 3). Tiko moved it back and is asking the person who asked. Add the validator and Jira refuses instead.` }
              : { at: 'bot', appearance: 'error', text: r.error });
            if (r.ok) onSaved();
          }}>Let a bot try to close one</Button>
        </Inline>
        {note('bot')}
      </Stack>
      <Stack space="space.100">
        <Heading size="small">7. Start over</Heading>
        <Text>Remove example requests deletes only the Jira requests Tiko created from example packs. Clear tracked requests makes Tiko forget everything it tracks; Jira requests stay.</Text>
        <Inline space="space.100" shouldWrap>
          <Button appearance="danger" isDisabled={busy} onClick={async () => { setBusy(true); const r = await invoke('removeSamples'); setBusy(false); setMsg(r.ok ? { at: 'reset', appearance: r.data.failed.length ? 'warning' : 'success', text: `Deleted ${r.data.deleted} example requests.${r.data.failed.length ? ` Could not delete: ${r.data.failed.join(', ')} (you need permission to delete issues).` : ''}` } : { at: 'reset', appearance: 'error', text: r.error }); if (r.ok) onSaved(); }}>Remove example requests</Button>
          <Button appearance="subtle" isDisabled={busy} onClick={async () => { setBusy(true); const r = await invoke('clearTracked'); setBusy(false); setMsg(r.ok ? { at: 'reset', appearance: 'success', text: `Tiko forgot ${r.data.cleared} tracked requests.` } : { at: 'reset', appearance: 'error', text: r.error }); if (r.ok) onSaved(); }}>Clear Tiko's tracked requests</Button>
        </Inline>
        {note('reset')}
      </Stack>
    </Stack>
  );
}

function App() {
  const context = useProductContext();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = () => invoke('getDashboard').then((r) => (r.ok ? setData(r.data) : setError(r.error)));
  useEffect(() => {
    load();
  }, []);
  if (error) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!data) return <Spinner label="Loading Tiko" />;
  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Stack space="space.050">
          <Text>An AI agent can say it's done. Only the person who asked can close it. Every step knows whose turn it is, so nobody has to chase.</Text>
        </Stack>
        <Button appearance="subtle" onClick={load}>Refresh</Button>
      </Inline>
      <Tabs id="tiko-tabs">
        <TabList>
          <Tab>Overview</Tab>
          <Tab>Requests</Tab>
          <Tab>Examples</Tab>
          <Tab>Settings</Tab>
        </TabList>
        <TabPanel>
          <Box paddingBlock="space.200"><Overview data={data} reload={load} siteUrl={context?.siteUrl} /></Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.200"><Requests data={data} siteUrl={context?.siteUrl} /></Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.200">
            <Stack space="space.200">
              <Text>Anything an employee would otherwise chase in chat can be said once, routed, and closed only when they confirm.</Text>
              <ExamplesTable />
            </Stack>
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.200"><Settings onSaved={load} /></Box>
        </TabPanel>
      </Tabs>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
