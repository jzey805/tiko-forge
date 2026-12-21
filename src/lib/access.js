// Who may see and do what on Tiko's own pages. Tiko's storage holds every request's text, and Jira does
// not guard it, so Tiko asks Jira, as the person looking, before it shows a request or changes anything.
// `request(path, options)` is Jira's REST API called as that person (see index.js); tests pass a fake.
// If Jira can't be asked, these say no.

const BATCH = 100; // the most issues Jira's bulk fetch takes in one call

// Of these request keys, the ones this person can open in Jira. Reads the issues themselves rather than
// the search index, so a request raised a second ago is included.
export async function visibleAmong(request, keys) {
  const batches = [];
  for (let i = 0; i < keys.length; i += BATCH) batches.push(keys.slice(i, i + BATCH));
  const seen = new Set();
  await Promise.all(batches.map(async (batch) => {
    const res = await request('bulkfetch', { issueIdsOrKeys: batch, fields: ['summary'] });
    if (!res.ok) throw new Error(`Jira couldn't say which requests you can see (${res.status}). Refresh to try again.`);
    for (const i of (await res.json()).issues || []) seen.add(i.key);
  }));
  // A request that was moved comes back under its new key; only keys we asked about count.
  return new Set(keys.filter((k) => seen.has(k)));
}

// True for a Jira admin, or an admin of every one of these projects.
export async function isAdmin(request, projectKeys = []) {
  const has = async (permission, projectKey) => {
    const res = await request('mypermissions', { permission, projectKey });
    if (!res.ok) return false;
    return (await res.json()).permissions?.[permission]?.havePermission === true;
  };
  if (await has('ADMINISTER', null)) return true;
  const keys = [...new Set(projectKeys.filter(Boolean))];
  if (!keys.length) return false;
  for (const k of keys) if (!(await has('ADMINISTER_PROJECTS', k))) return false;
  return true;
}
