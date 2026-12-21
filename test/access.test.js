import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleAmong, isAdmin } from '../src/lib/access.js';

const ok = (body) => ({ ok: true, status: 200, json: async () => body });

test('access: a person sees only the requests Jira lets them open', async () => {
  const canOpen = new Set(['HR-1', 'IT-2']);
  const request = async (what, a) => {
    assert.equal(what, 'bulkfetch');
    return ok({ issues: a.issueIdsOrKeys.filter((k) => canOpen.has(k)).map((key) => ({ key })) });
  };
  assert.deepEqual([...(await visibleAmong(request, ['HR-1', 'IT-2', 'LEGAL-3']))], ['HR-1', 'IT-2']);
  assert.deepEqual([...(await visibleAmong(request, []))], []);
});

test('access: more than 100 requests are asked about in batches', async () => {
  const sizes = [];
  const request = async (what, a) => { sizes.push(a.issueIdsOrKeys.length); return ok({ issues: a.issueIdsOrKeys.map((key) => ({ key })) }); };
  const keys = Array.from({ length: 230 }, (_, i) => `XL-${i + 1}`);
  assert.equal((await visibleAmong(request, keys)).size, 230);
  assert.deepEqual(sizes.sort((a, b) => b - a), [100, 100, 30]);
});

test("access: if Jira can't be asked, nothing is shown", async () => {
  await assert.rejects(visibleAmong(async () => ({ ok: false, status: 403 }), ['XL-1']), /403/);
});

const grants = (...list) => async (what, { permission, projectKey }) => ok({ permissions: { [permission]: { havePermission: list.includes(projectKey ? `${permission}:${projectKey}` : permission) } } });

test('access: settings and reminders need a Jira admin or an admin of the project', async () => {
  assert.equal(await isAdmin(grants('ADMINISTER'), ['XL']), true);
  assert.equal(await isAdmin(grants('ADMINISTER'), ['']), true, 'first set-up, no project yet');
  assert.equal(await isAdmin(grants('ADMINISTER_PROJECTS:XL'), ['XL', undefined]), true);
  assert.equal(await isAdmin(grants(), ['XL']), false);
  assert.equal(await isAdmin(grants(), []), false);
  assert.equal(await isAdmin(grants('ADMINISTER_PROJECTS:MINE'), ['XL', 'MINE']), false, "can't point Tiko from someone else's project to your own");
  assert.equal(await isAdmin(async () => ({ ok: false, status: 500 }), ['XL']), false);
});
