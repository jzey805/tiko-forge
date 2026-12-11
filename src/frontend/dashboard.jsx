// Building manager view: "noted" vs "really fixed", every request, and setup.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Stack, Inline, Text, Heading, Button, SectionMessage, Spinner, Tabs, TabList, Tab, TabPanel, DynamicTable, Select, UserPicker, Textfield, Label, Toggle, DonutChart, Link, EmptyState, xcss, useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { UrgencyLozenge, StageLozenge, when } from './shared.jsx';

const tile = xcss({ padding: 'space.200', borderRadius: 'border.radius.200', backgroundColor: 'color.background.neutral.subtle' });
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

function Overview({ data, reload }) {
  const m = data.metrics;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  if (!m.reported) {
    return (
      <EmptyState
        header="No repair requests yet"
        description="Choose your service project in Settings, then create the sample requests to see Xiaolin work."
      />
    );
  }
  const stageData = [
    { label: 'Open (with a technician)', value: m.open },
    { label: 'Waiting for the resident', value: m.waitingForResident },
    { label: 'Confirmed by the resident', value: m.verifiedByResident },
    { label: 'Closed, never confirmed', value: m.closedUnconfirmed },
  ].filter((d) => d.value > 0);
  return (
    <Stack space="space.300">
      <SectionMessage appearance={m.verifiedRate != null && m.verifiedRate < 80 ? 'warning' : 'information'} title="Noted is not fixed">
        <Text>
          Technicians marked {m.technicianSaidFixed} jobs fixed. Residents confirmed {m.verifiedByResident}.
          {m.reopened ? ` ${m.reopened} came back after a "fixed".` : ''}
        </Text>
      </SectionMessage>
      <Inline space="space.200" shouldWrap>
        <Stat label="Reported" value={m.reported} sub={`${m.emergencies} emergency`} />
        <Stat label="Open now" value={m.open} />
        <Stat label="Technician said fixed" value={m.technicianSaidFixed} />
        <Stat label="Confirmed by residents" value={m.verifiedByResident} sub={m.verifiedRate != null ? `${m.verifiedRate}% of "fixed"` : null} strong />
        <Stat label="Reopened by residents" value={m.reopened} />
        <Stat label="Waiting for residents" value={m.waitingForResident} />
        <Stat label="Closed, never confirmed" value={m.closedUnconfirmed} />
        <Stat label="Fixed first time" value={m.firstTimeFixRate != null ? `${m.firstTimeFixRate}%` : '—'} sub={m.medianHoursToVerified != null ? `median ${m.medianHoursToVerified} h to confirmed` : null} />
      </Inline>
      {stageData.length > 0 && (
        <DonutChart data={stageData} colorAccessor="label" valueAccessor="value" labelAccessor="label" title="Where every repair stands" subtitle="Only the resident moves a job into 'confirmed'" height={300} showMarkLabels />
      )}
      <Inline space="space.100" alignBlock="center">
        <Button isDisabled={busy} onClick={async () => { setBusy(true); const r = await invoke('runRemindersNow'); setBusy(false); setMsg(r.ok ? `Reminders sent: ${r.data.reminded.length}, closed unconfirmed: ${r.data.closed.length}` : r.error); reload(); }}>
          Nudge residents now
        </Button>
        {msg && <Text>{msg}</Text>}
      </Inline>
    </Stack>
  );
}

function Requests({ data, siteUrl }) {
  const head = { cells: ['Request', 'What the resident said', 'Trade', 'Urgency', 'Stage', 'Visit', 'Technician', 'Reported'].map((c) => ({ key: c, content: c })) };
  const rows = data.tickets.map((t) => ({
    key: t.key,
    cells: [
      { key: 'k', content: siteUrl ? <Link href={`${siteUrl}/browse/${t.key}`}>{t.key}</Link> : t.key },
      { key: 's', content: (t.text || '').split('\n')[0].slice(0, 70) },
      { key: 't', content: t.tradeLabel },
      { key: 'u', content: <UrgencyLozenge urgency={t.triage?.urgency} /> },
      { key: 'st', content: <StageLozenge stage={t.stage} label={t.stageLabel} /> },
      { key: 'a', content: String(t.attempts) },
      { key: 'tech', content: t.technician?.displayName || '—' },
      { key: 'c', content: when(t.createdAt) },
    ],
  }));
  return <DynamicTable head={head} rows={rows} rowsPerPage={15} emptyView="No requests yet" />;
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
        aiEnabled: s.aiEnabled === true,
      });
    });
  }, []);

  if (!setup || !form) return msg ? <SectionMessage appearance="error"><Text>{msg.text}</Text></SectionMessage> : <Spinner />;

  const deskOptions = setup.desks.map((d) => ({ label: `${d.name} (${d.projectKey})`, value: d.projectKey }));
  const save = async () => {
    setBusy(true);
    const r = await invoke('saveSettings', form);
    setBusy(false);
    setMsg(r.ok ? { appearance: 'success', text: 'Saved.' } : { appearance: 'error', text: r.error });
    if (r.ok) onSaved();
  };
  const samples = async () => {
    setBusy(true);
    await invoke('saveSettings', form);
    const r = await invoke('createSamples');
    setBusy(false);
    setMsg(r.ok ? { appearance: 'success', text: `Created ${r.data.created.length} synthetic requests (${r.data.created.join(', ')}) using request type "${r.data.requestType}". Xiaolin triages each one within a few seconds.` } : { appearance: 'error', text: r.error });
    if (r.ok) onSaved();
  };

  return (
    <Stack space="space.300">
      {msg && <SectionMessage appearance={msg.appearance}><Text>{msg.text}</Text></SectionMessage>}
      <Stack space="space.100">
        <Heading size="small">1. Service project</Heading>
        <Text>New requests in this Jira Service Management project are read and dispatched by Xiaolin.</Text>
        {deskOptions.length ? (
          <Select inputId="desk" options={deskOptions} value={deskOptions.find((o) => o.value === form.projectKey)} onChange={(o) => setForm({ ...form, projectKey: o?.value })} />
        ) : (
          <SectionMessage appearance="warning"><Text>No service projects found. Create one from the "Facilities" or "General service management" template first.</Text></SectionMessage>
        )}
      </Stack>
      <Stack space="space.100">
        <Heading size="small">2. Who fixes what</Heading>
        <Text>Pick a technician for each trade. "General maintenance" catches everything else. Leave blank to keep requests unassigned.</Text>
        <Inline space="space.100" alignBlock="center">
          <Button isDisabled={busy} onClick={async () => {
            setBusy(true);
            await invoke('saveSettings', { projectKey: form.projectKey, reminderHours: form.reminderHours, maxReminders: form.maxReminders, aiEnabled: form.aiEnabled });
            const r = await invoke('assignAllToMe');
            setBusy(false);
            if (r.ok) {
              setForm({ ...form, technicians: Object.fromEntries(Object.entries(r.data.technicians).map(([k, v]) => [k, v.accountId])), managerAccountId: r.data.managerAccountId });
              setMsg({ appearance: 'success', text: 'You are now the technician for every trade and the building manager. Good for a one-person test site.' });
              setPickerKey((k) => k + 1);
              onSaved();
            } else setMsg({ appearance: 'error', text: r.error });
          }}>Testing alone? Make me every technician</Button>
        </Inline>
        {setup.trades.map((tr) => (
          <UserPicker key={`${tr.value}-${pickerKey}`} name={`tech-${tr.value}`} label={tr.label} defaultValue={form.technicians[tr.value]} onChange={(u) => setForm({ ...form, technicians: { ...form.technicians, [tr.value]: u?.id || null } })} />
        ))}
        <UserPicker key={`manager-${pickerKey}`} name="manager" label="Building manager (gets non-repairs and help requests)" defaultValue={form.managerAccountId || undefined} onChange={(u) => setForm({ ...form, managerAccountId: u?.id || null })} />
      </Stack>
      <Stack space="space.100">
        <Heading size="small">3. Asking residents</Heading>
        <Label labelFor="hours">Hours before reminding a resident who hasn't answered</Label>
        <Textfield id="hours" type="number" value={String(form.reminderHours)} onChange={(e) => setForm({ ...form, reminderHours: e.target.value })} />
        <Label labelFor="max">Reminders before closing as "not confirmed"</Label>
        <Textfield id="max" type="number" value={String(form.maxReminders)} onChange={(e) => setForm({ ...form, maxReminders: e.target.value })} />
        <Inline space="space.100" alignBlock="center">
          <Toggle id="ai" isChecked={form.aiEnabled} onChange={() => setForm({ ...form, aiEnabled: !form.aiEnabled })} />
          <Label labelFor="ai">Use Forge LLM for triage (off = keyword rules only)</Label>
        </Inline>
      </Stack>
      <Inline space="space.100">
        <Button appearance="primary" isDisabled={busy} onClick={save}>Save settings</Button>
        <Button isDisabled={busy || !form.projectKey} onClick={samples}>Create sample requests</Button>
      </Inline>
      <Text size="small">Sample requests are synthetic: "Maple Court" is a fictional building.</Text>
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
  if (!data) return <Spinner label="Loading Xiaolin" />;
  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Stack space="space.050">
          <Text>The context your repair tickets are missing: did the person who reported it say it's fixed?</Text>
        </Stack>
        <Button appearance="subtle" onClick={load}>Refresh</Button>
      </Inline>
      <Tabs id="xiaolin-tabs">
        <TabList>
          <Tab>Overview</Tab>
          <Tab>Requests</Tab>
          <Tab>Settings</Tab>
        </TabList>
        <TabPanel>
          <Box paddingBlock="space.200"><Overview data={data} reload={load} /></Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlock="space.200"><Requests data={data} siteUrl={context?.siteUrl} /></Box>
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
