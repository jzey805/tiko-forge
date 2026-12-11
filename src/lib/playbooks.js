// SOPs ("playbooks"): one sentence starts a whole cross-team procedure.
// Each step belongs to one team; each team marks only its own step done; the requester
// confirms every step; the request closes only when every step is confirmed.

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

export function matchPlaybook(text = '') {
  const lower = ` ${text.toLowerCase()} `;
  for (const [key, p] of Object.entries(PLAYBOOKS)) {
    if (p.match.some((w) => lower.includes(w))) return key;
  }
  return null;
}

export function buildSteps(key, pickAssignee) {
  const p = PLAYBOOKS[key];
  if (!p) return null;
  return p.steps.map((s) => ({ id: s.id, team: s.team, title: s.title, zh: s.zh, assignee: pickAssignee(s.team) || null, status: 'open', attempts: 1, doneAt: null, confirmedAt: null }));
}
