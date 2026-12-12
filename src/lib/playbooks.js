// Processes ("playbooks"): one sentence starts the steps a company already follows.
// Built in: three cross-team procedures where every step starts at once and the requester confirms each.
// Teams add their own in Settings: steps in order, each person told when it's their turn,
// and either the person who asked or a lead decides when it's done.

export const PLAYBOOKS = {
  onboarding: {
    label: 'New starter',
    zh: '新员工入职',
    owner: 'hr',
    match: ['new starter', 'new hire', 'joins on', 'joining on', 'starts on', 'starting on', 'starts monday', 'first day', 'onboard', '入职', '新同事', '新员工'],
    steps: [
      { id: 'laptop', team: 'it', title: 'Laptop ready and set up', zh: '电脑准备好并装好软件' },
      { id: 'accounts', team: 'it', title: 'Email, chat and app accounts', zh: '邮箱、聊天和系统账号' },
      { id: 'badge', team: 'facilities', title: 'Building badge', zh: '门卡' },
      { id: 'desk', team: 'facilities', title: 'Desk and chair', zh: '工位和椅子' },
      { id: 'payroll', team: 'hr', title: 'Contract signed and payroll set up', zh: '合同签好、工资录入' },
    ],
  },
  offboarding: {
    label: 'Leaver',
    zh: '员工离职',
    owner: 'hr',
    match: ['last day', 'leaving the company', 'is leaving', 'resigned', 'offboard', 'leaver', '离职', '最后一天'],
    steps: [
      { id: 'access', team: 'it', title: 'Accounts closed, files handed over', zh: '账号关闭、文件交接' },
      { id: 'device', team: 'it', title: 'Laptop returned', zh: '电脑归还' },
      { id: 'badge', team: 'facilities', title: 'Badge returned', zh: '门卡归还' },
      { id: 'final_pay', team: 'finance', title: 'Final pay and expenses settled', zh: '最后工资和报销结清' },
      { id: 'exit', team: 'hr', title: 'Exit paperwork done', zh: '离职手续办完' },
    ],
  },
  office_move: {
    label: 'Team move',
    zh: '团队搬工位',
    owner: 'facilities',
    match: ['moving desks', 'move desks', 'desk move', 'office move', 'team move', 'moving to level', 'relocating', '搬工位', '换工位', '搬办公室'],
    steps: [
      { id: 'desks', team: 'facilities', title: 'New desks ready', zh: '新工位准备好' },
      { id: 'network', team: 'it', title: 'Network and screens connected', zh: '网络和显示器接好' },
      { id: 'access', team: 'facilities', title: 'Badge access for the new floor', zh: '新楼层门禁开通' },
    ],
  },
};

// Your team's own processes (Settings → Your own processes) come first, then the built-in ones.
export function playbooksOf(settings = {}) {
  const custom = (settings.playbooks || []).filter((p) => p && p.key && p.steps?.length);
  return Object.fromEntries([...custom.map((p) => [p.key, p]), ...Object.entries(PLAYBOOKS)]);
}

export function matchPlaybook(text = '', book = PLAYBOOKS) {
  const lower = ` ${text.toLowerCase()} `;
  for (const [key, p] of Object.entries(book)) {
    if ((p.match || []).some((w) => w && lower.includes(String(w).toLowerCase()))) return key;
  }
  return null;
}

// One step per line of the process. A step belongs to a team, to one named person, or to the person
// who asked. In an ordered process only the first step starts; each later one waits for the one before.
// With sign-off by a lead, a last step is added: the request closes when the lead signs it off.
export function buildSteps(pb, { pickAssignee = () => null, reporter = null, at = null } = {}) {
  if (!pb) return null;
  const steps = pb.steps.map((s, i) => {
    const owner = s.owner || 'team';
    const assignee = owner === 'requester' ? (reporter?.accountId ? reporter : null) : owner === 'person' && s.person?.accountId ? s.person : pickAssignee(s.team || pb.owner) || null;
    return { id: s.id || `s${i + 1}`, team: s.team || pb.owner || 'general', title: s.title, zh: s.zh, owner, assignee, status: 'open', attempts: 1, openedAt: at, doneAt: null, confirmedAt: null };
  });
  if (pb.signOff === 'lead') {
    steps.push({ id: 'signoff', team: pb.owner || 'general', title: `${pb.lead?.displayName || 'The lead'} signs it off`, zh: `${pb.lead?.displayName || '负责人'}最后确认`, owner: 'lead', assignee: pb.lead || null, signoff: true, status: 'open', attempts: 1, openedAt: at, doneAt: null, confirmedAt: null });
  }
  if (pb.ordered) steps.forEach((s, i) => { if (i > 0) { s.status = 'waiting'; s.openedAt = null; } });
  return steps;
}

// Examples a team can add in Settings and then change: who does each step is theirs to pick.
export const TEMPLATES = {
  contract: {
    label: 'Supplier contract',
    zh: '供应商合同',
    owner: 'legal',
    ordered: true,
    signOff: 'lead',
    match: ['supplier contract', 'contract from', 'sign this contract', 'review this contract', '合同'],
    steps: [
      { title: "Read it against legal's checks, translated", zh: '翻译，并按法务的规则逐条看', owner: 'team', team: 'legal' },
      { title: 'Make the changes the checks found', zh: '按检查结果改好', owner: 'requester' },
      { title: 'Legal looks at the changed version', zh: '法务看改过的版本', owner: 'team', team: 'legal' },
    ],
  },
  campaign: {
    label: 'Client campaign',
    zh: '客户广告方案',
    owner: 'general',
    ordered: true,
    signOff: 'lead',
    match: ['campaign', 'pitch for', 'proposal for', '广告方案', '提案'],
    steps: [
      { title: 'Kick-off: write down what the client wants', zh: '开会，写下客户要什么', owner: 'requester' },
      { title: 'Three ideas', zh: '出三个点子', owner: 'team', team: 'general' },
      { title: 'Budget agreed', zh: '预算定下来', owner: 'team', team: 'finance' },
      { title: 'Draft the proposal', zh: '写方案初稿', owner: 'requester' },
    ],
  },
};

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'process';

// Check and tidy a process a team wrote in Settings. Throws a plain-English message when something is missing.
// people: accountId -> displayName, looked up by the caller.
export function normalizeProcess(raw = {}, { teams = [], people = {}, key = null } = {}) {
  const label = String(raw.label || '').trim().slice(0, 60);
  if (!label) throw new Error('Give the process a name.');
  const match = (Array.isArray(raw.match) ? raw.match : String(raw.match || '').split(','))
    .map((w) => String(w).trim().toLowerCase())
    .filter((w) => w.length >= 2)
    .slice(0, 20);
  if (!match.length) throw new Error('Add at least one word that tells Tiko a request is this process, e.g. "campaign".');
  const owner = teams.includes(raw.owner) ? raw.owner : 'general';
  const steps = (raw.steps || [])
    .map((s, i) => {
      const title = String(s.title || '').trim().slice(0, 80);
      if (!title) return null;
      const kind = ['team', 'requester', 'person'].includes(s.owner) ? s.owner : 'team';
      const personId = kind === 'person' ? s.person?.accountId || s.personId : null;
      if (kind === 'person' && !personId) throw new Error(`Pick the person for "${title}".`);
      return {
        id: `s${i + 1}`,
        title,
        owner: kind,
        team: teams.includes(s.team) ? s.team : owner,
        person: personId ? { accountId: personId, displayName: people[personId] || s.person?.displayName || 'Someone' } : null,
      };
    })
    .filter(Boolean)
    .map((s, i) => ({ ...s, id: `s${i + 1}` }))
    .slice(0, 12);
  if (!steps.length) throw new Error('Add at least one step.');
  const signOff = raw.signOff === 'lead' ? 'lead' : 'requester';
  const leadId = raw.lead?.accountId || raw.leadId || null;
  if (signOff === 'lead' && !leadId) throw new Error('Pick the lead who signs it off, or let the person who asked decide.');
  return {
    key: key || raw.key || `c-${slug(label)}`,
    label,
    owner,
    ordered: raw.ordered !== false,
    signOff,
    lead: signOff === 'lead' ? { accountId: leadId, displayName: people[leadId] || raw.lead?.displayName || 'The lead' } : null,
    match,
    steps,
    custom: true,
  };
}
