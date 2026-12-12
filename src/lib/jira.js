// Jira / JSM REST calls used by flow.js. Only needs @forge/api's route, so it runs in tests against a fake Jira.
import { route } from '@forge/api';
import { docxToText, isReadableAttachment } from './contract.js';

// ---------- helpers ----------
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  const inner = (node.content || []).map(adfToText).join(node.type === 'doc' ? '\n' : '');
  return ['paragraph', 'heading', 'listItem'].includes(node.type) ? `${inner}\n` : inner;
}

export function textToAdf(text) {
  return {
    type: 'doc',
    version: 1,
    content: String(text)
      .split('\n')
      .map((line) => (line ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph', content: [] })),
  };
}

export async function jsonOrThrow(res, what) {
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${what} failed: ${res.status} ${body.slice(0, 300)}`);
  }
  if (res.status === 204) return null;
  const t = await res.text();
  return t ? JSON.parse(t) : null;
}

// ---------- Jira / JSM ----------
// requestJira: (route, options) => Response, as api.asApp().requestJira. sleep is injectable so tests run fast.
export function makeJiraClient(requestJira, { sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const req = (r, opts) => requestJira(r, { headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, ...opts });

  async function comment(key, text, isPublic) {
    // JSM endpoint first (customer-visible vs internal), plain Jira comment as fallback.
    const res = await req(route`/rest/servicedeskapi/request/${key}/comment`, { method: 'POST', body: JSON.stringify({ body: text, public: isPublic }) });
    if (res.ok) return;
    const body = { body: textToAdf(text) };
    if (!isPublic) body.properties = [{ key: 'sd.public.comment', value: { internal: true } }];
    await jsonOrThrow(await req(route`/rest/api/3/issue/${key}/comment`, { method: 'POST', body: JSON.stringify(body) }), 'comment');
  }

  return {
    async getIssue(key) {
      const data = await jsonOrThrow(await req(route`/rest/api/3/issue/${key}?fields=summary,description,reporter,assignee,project,status`), 'get issue');
      const f = data.fields || {};
      return {
        key: data.key,
        id: data.id,
        summary: f.summary || '',
        description: adfToText(f.description).trim(),
        reporterId: f.reporter?.accountId || null,
        reporterName: f.reporter?.displayName || null,
        assigneeId: f.assignee?.accountId || null,
        projectKey: f.project?.key || null,
        status: f.status?.name || null,
      };
    },
    // The contract's words: readable attachments (.docx, .txt) first, else the request description.
    async getContractText(key) {
      const data = await jsonOrThrow(await req(route`/rest/api/3/issue/${key}?fields=summary,description,attachment`), 'get issue');
      const f = data.fields || {};
      const files = (f.attachment || []).filter(isReadableAttachment);
      for (const a of files) {
        const res = await req(route`/rest/api/3/attachment/content/${a.id}`, { headers: { Accept: '*/*' } });
        if (!res.ok) continue;
        const bytes = new Uint8Array(await res.arrayBuffer());
        const text = a.filename.toLowerCase().endsWith('.docx') ? docxToText(bytes) : new TextDecoder().decode(bytes);
        if (text.trim()) return { summary: f.summary || '', text: text.trim(), source: `attachment ${a.filename}` };
      }
      const other = (f.attachment || []).find((a) => !isReadableAttachment(a));
      return { summary: f.summary || '', text: adfToText(f.description).trim(), source: 'request description', unreadable: other ? other.filename : null };
    },
    publicComment: (key, text) => comment(key, text, true),
    internalComment: (key, text) => comment(key, text, false),
    // Internal note that starts with @mentions, so Jira notifies those people (agents only; customers can't see it).
    async mentionNote(key, text, accountIds) {
      const doc = textToAdf(text);
      const first = doc.content[0] || { type: 'paragraph', content: [] };
      first.content = [...accountIds.flatMap((id) => [{ type: 'mention', attrs: { id } }, { type: 'text', text: ' ' }]), ...first.content];
      doc.content[0] = first;
      const body = { body: doc, properties: [{ key: 'sd.public.comment', value: { internal: true } }] };
      await jsonOrThrow(await req(route`/rest/api/3/issue/${key}/comment`, { method: 'POST', body: JSON.stringify(body) }), 'mention note');
    },
    async assign(key, accountId) {
      await jsonOrThrow(await req(route`/rest/api/3/issue/${key}/assignee`, { method: 'PUT', body: JSON.stringify({ accountId }) }), 'assign');
    },
    // Read by Tiko's workflow validator: false while Tiko tracks the request, true only while Tiko closes it.
    async setCloseGate(key, allowed) {
      const res = await req(route`/rest/api/3/issue/${key}/properties/tiko-close`, { method: 'PUT', body: JSON.stringify({ allowed, at: new Date().toISOString() }) });
      if (!res.ok) throw new Error(`close gate failed: ${res.status}`);
    },
    // A service project's "reopen on comment" rule runs a moment after a comment lands. Give it time
    // to run on the still-open request, so it doesn't reopen the request Tiko is about to close.
    async letRulesRun() {
      await sleep(4000);
    },
    async addLabels(key, labels) {
      const update = { labels: labels.map((l) => ({ add: l })) };
      await jsonOrThrow(await req(route`/rest/api/3/issue/${key}`, { method: 'PUT', body: JSON.stringify({ update }) }), 'labels');
    },
    // kind: 'done' | 'open' | 'waiting'. Works with any workflow: picks by status category / name,
    // and for 'done' walks forward through multi-step workflows (e.g. Facilities: Assessment → Review → Resolved).
    async transitionTo(key, kind) {
      const cat = (t) => t.to?.statusCategory?.key;
      const name = (t) => `${t.name} ${t.to?.name || ''}`.toLowerCase();
      const fieldsFor = (t) => {
        const fields = {};
        for (const [id, f] of Object.entries(t.fields || {})) {
          if (!f.required || f.hasDefaultValue) continue;
          if (id === 'resolution') {
            const v = (f.allowedValues || []).find((a) => /done|fixed|resolved|complete/i.test(a.name)) || (f.allowedValues || [])[0];
            if (v) fields.resolution = { id: v.id }; // no options on some sites: Jira accepts the transition without it
          } else return null; // other required fields: can't fill them, skip this transition
        }
        return fields;
      };
      const doTransition = async (t) => {
        const fields = fieldsFor(t);
        if (fields === null) return false;
        const body = { transition: { id: t.id } };
        if (Object.keys(fields).length) body.fields = fields;
        const res = await req(route`/rest/api/3/issue/${key}/transitions`, { method: 'POST', body: JSON.stringify(body) });
        if (res.ok) await sleep(1000); // let Jira settle before reading the next transitions
        return res.ok;
      };
      const list = async () => (await jsonOrThrow(await req(route`/rest/api/3/issue/${key}/transitions?expand=transitions.fields`), 'transitions')).transitions || [];

      if (kind === 'waiting') {
        const t = (await list()).find((x) => /waiting for customer|awaiting|pending/.test(name(x)));
        return t && (await doTransition(t)) ? { to: t.to?.name } : { skipped: true };
      }
      if (kind === 'open') {
        const ts = await list();
        const mid = ts.filter((t) => cat(t) === 'indeterminate');
        const t = mid.find((x) => /reopen|progress|work/.test(name(x))) || mid[0] || ts.find((x) => cat(x) === 'new');
        return t && (await doTransition(t)) ? { to: t.to?.name } : { skipped: true };
      }
      // kind === 'done'
      const closeOnce = async () => {
        const visited = new Set();
        const rank = (t) => {
          const n = name(t);
          if (/cancel|declin|reject|won.?t|duplicate|escalat/.test(n)) return 9;
          if (/resolv|complete|done|fix|close/.test(n)) return 0;
          if (/review|verif|outcome|decid|determin/.test(n)) return 1;
          if (/progress|work|implement|repair|start/.test(n)) return 2;
          if (/investigat|assess|triage/.test(n)) return 3;
          return 5;
      };
      for (let step = 0; step < 6; step += 1) {
        const ts = await list();
        // Never close by cancelling, declining or rejecting: the requester said it IS done.
        const done = ts.filter((t) => cat(t) === 'done' && rank(t) < 9).sort((a, b) => rank(a) - rank(b));
        for (const t of done) if (await doTransition(t)) return { to: t.to?.name, steps: step + 1 };
        const next = ts
          .filter((t) => cat(t) === 'indeterminate' && !visited.has(t.to?.id) && rank(t) < 9)
          .sort((a, b) => rank(a) - rank(b));
        let moved = false;
        for (const t of next) {
          if (await doTransition(t)) {
            visited.add(t.to?.id);
            moved = true;
            break;
          }
        }
        if (!moved) return { skipped: true, steps: step };
      }
      return { skipped: true, steps: 6 };
      };
      const r = await closeOnce();
      if (r.skipped) return r;
      // Many service projects reopen a request when a comment lands on it, and that rule runs a moment
      // later, so our own thank-you can reopen what we just closed. Check, and close it again once.
      await sleep(3500);
      const issue = await jsonOrThrow(await req(route`/rest/api/3/issue/${key}?fields=status`), 'status');
      if (issue.fields?.status?.statusCategory?.key === 'done') return r;
      const again = await closeOnce();
      return again.skipped ? { ...again, reopenedByRule: true } : { ...again, reclosed: true };
    },
  };
}
