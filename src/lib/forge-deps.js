// Real implementations of the `deps` used by flow.js: Jira / JSM REST, Forge KVS, Forge LLM.
import { makeJiraClient, jsonOrThrow } from './jira.js';
import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { chat, list } from '@forge/llm';

export { adfToText } from './jira.js';

export function makeJira(asWho = 'app') {
  const client = () => (asWho === 'user' ? api.asUser() : api.asApp());
  return makeJiraClient((r, opts) => client().requestJira(r, opts));
}

export async function appAccountId() {
  const cached = await kvs.get('meta:appAccountId');
  if (cached) return cached;
  const me = await jsonOrThrow(await api.asApp().requestJira(route`/rest/api/3/myself`, { headers: { Accept: 'application/json' } }), 'myself');
  await kvs.set('meta:appAccountId', me.accountId);
  return me.accountId;
}

import { upgradeTicket } from './upgrade.js';
// ---------- storage ----------
export const store = {
  getTicket: async (key) => upgradeTicket(await kvs.get(`ticket:${key}`)),
  saveTicket: (t) => kvs.set(`ticket:${t.key}`, t),
  deleteTicket: (key) => kvs.delete(`ticket:${key}`),
  async listTickets() {
    const out = [];
    let cursor;
    do {
      let q = kvs.query().where('key', WhereConditions.beginsWith('ticket:')).limit(100);
      if (cursor) q = q.cursor(cursor);
      const page = await q.getMany();
      out.push(...page.results.map((r) => upgradeTicket(r.value)));
      cursor = page.nextCursor;
    } while (cursor && out.length < 2000);
    return out;
  },
  // The close gate's state (see closeAllowed in flow.js). Tiko's storage, not Jira: nobody else can write it.
  getGate: (key) => kvs.get(`gate:${key}`),
  setGate: (key, value) => kvs.set(`gate:${key}`, value),
  // A close the gate refused: someone said "done". Picked up within five minutes (onAskQueue).
  addAsk: (key, value) => kvs.set(`ask:${key}`, value),
  deleteAsk: (key) => kvs.delete(`ask:${key}`),
  async listAsks() {
    const page = await kvs.query().where('key', WhereConditions.beginsWith('ask:')).limit(50).getMany();
    return page.results.map((r) => ({ key: r.key.slice(4), ...r.value }));
  },
  getSettings: () => kvs.get('settings'),
  saveSettings: (s) => kvs.set('settings', s),
};

// ---------- LLM ----------
let modelCache = null;
async function pickModel() {
  if (modelCache) return modelCache;
  const res = await list();
  const active = (res.models || []).filter((m) => m.status === 'active');
  const haiku = active.find((m) => m.class === 'haiku');
  modelCache = (haiku || active[0])?.model;
  return modelCache;
}

export async function llmChat(systemPrompt, userText) {
  const settings = (await store.getSettings()) || {};
  if (settings.aiEnabled !== true) return null; // off by default: Forge LLM is billed per call
  const model = await pickModel();
  if (!model) return null;
  const res = await chat({
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: String(userText).slice(0, 2000) },
    ],
    temperature: 0,
    max_completion_tokens: 300,
  });
  const content = res?.choices?.[0]?.message?.content;
  if (Array.isArray(content)) return content.map((p) => p.text || '').join('');
  return content || null;
}

export function deps(asWho = 'app') {
  return { jira: makeJira(asWho), store, llmChat, now: () => new Date() };
}
