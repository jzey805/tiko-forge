// Portal home: "Waiting for you". Every request where the team says done and only this person can say
// whether it's sorted, each answerable here, without opening it.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Stack, Inline, Text, Heading, Button, Textfield, Lozenge, SectionMessage, xcss } from '@forge/react';
import { invoke, view } from '@forge/bridge';

const card = xcss({ padding: 'space.200', borderRadius: 'border.radius', backgroundColor: 'color.background.accent.blue.subtlest' });
const row = xcss({ paddingBlock: 'space.100', borderBlockEndWidth: 'border.width', borderBlockEndStyle: 'solid', borderBlockEndColor: 'color.border' });

function Row({ r, onDone }) {
  const [mode, setMode] = useState(null); // 'no' while typing what's still wrong
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const send = async (fixed) => {
    setBusy(true);
    setError(null);
    const res = await invoke('requesterAnswer', { key: r.key, fixed, note });
    setBusy(false);
    if (res.ok) onDone(r.key, fixed);
    else setError(res.error);
  };
  return (
    <Box xcss={row}>
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Text weight="bold">{r.key}</Text>
          <Text>{r.summary}</Text>
          {r.byAgent && <Lozenge appearance="moved">AI agent says done</Lozenge>}
          {r.attempts > 1 && <Lozenge>{`attempt ${r.attempts}`}</Lozenge>}
        </Inline>
        <Text>{`${r.saidDoneBy} says it's done. Is it sorted?`}</Text>
        {error && <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>}
        {mode !== 'no' ? (
          <Inline space="space.100">
            <Button appearance="primary" isDisabled={busy} onClick={() => send(true)}>Yes, it's sorted</Button>
            <Button appearance="danger" isDisabled={busy} onClick={() => setMode('no')}>Not yet</Button>
          </Inline>
        ) : (
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Textfield name={`why-${r.key}`} placeholder="What's still wrong? (optional)" onChange={(e) => setNote(e.target.value)} />
            <Button appearance="danger" isDisabled={busy} onClick={() => send(false)}>Send it back</Button>
            <Button appearance="subtle" isDisabled={busy} onClick={() => setMode(null)}>Cancel</Button>
          </Inline>
        )}
      </Stack>
    </Box>
  );
}

function App() {
  const [rows, setRows] = useState(null);
  const [answered, setAnswered] = useState([]);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    // On a single request's page Tiko's own panel already asks, so stay out of the way there.
    view.getContext().then((c) => {
      if (c?.extension?.request?.key) setHidden(true);
    }).catch(() => {});
    invoke('getWaiting').then((res) => setRows(res.ok ? res.data : []));
  }, []);

  if (hidden || !rows || (!rows.length && !answered.length)) return null;
  const done = (key, fixed) => {
    setRows((x) => x.filter((r) => r.key !== key));
    setAnswered((a) => [...a, { key, fixed }]);
  };

  return (
    <Box xcss={card}>
      <Stack space="space.100">
        <Heading size="small">{rows.length ? `Waiting for you: ${rows.length} ${rows.length === 1 ? 'request says' : 'requests say'} done` : 'All answered. Thank you.'}</Heading>
        {rows.length > 0 && <Text>Only you can close these. Answer here, no need to open each one.</Text>}
        {rows.map((r) => <Row key={r.key} r={r} onDone={done} />)}
        {answered.length > 0 && (
          <Text>{answered.map((a) => `${a.key}: ${a.fixed ? 'closed' : 'sent back'}`).join(' · ')}</Text>
        )}
      </Stack>
    </Box>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
