// Every message a requester or assignee sees. English and Chinese; other languages fall back to English.
import { TEAMS } from './classify.js';

const URGENCY_TEXT = {
  en: { emergency: 'right away', urgent: 'today', routine: 'within 3 working days' },
  zh: { emergency: '马上', urgent: '今天内', routine: '3 个工作日内' },
};

function lang(l) {
  return l === 'zh' ? 'zh' : 'en';
}

export function teamLabel(team, l = 'en') {
  const t = TEAMS[team] || TEAMS.general;
  return lang(l) === 'zh' ? t.zh : t.label;
}

export const SIGN = { en: '— Tiko', zh: '—— Tiko' };

export function noted({ key, team, category, urgency, assigneeName, language }) {
  const l = lang(language);
  const who = assigneeName || (l === 'zh' ? `${teamLabel(team, 'zh')}团队` : `the ${teamLabel(team)} team`);
  if (l === 'zh') {
    return `收到，编号 ${key}。\n${teamLabel(team, 'zh')} · ${category} · 负责人：${who} · 预计${URGENCY_TEXT.zh[urgency]}处理。\n对方说「办好了」之后，我会先来问您：真的好了吗？您说好了才算完。\n${SIGN.zh}`;
  }
  return `Got it — ${key}.\n${teamLabel(team)} · ${category} · Owner: ${who} · Expected ${URGENCY_TEXT.en[urgency]}.\nWhen they say it's done, I'll check with you first. It's only closed when you say so.\n${SIGN.en}`;
}

export function emergencyNotice(language) {
  if (lang(language) === 'zh') {
    return '⚠️ 如果有起火、冒烟、燃气味或有人受伤，请立刻离开并拨打 119 / 120（香港 999，澳洲 000）。这个工具不处理紧急情况。';
  }
  return '⚠️ If there is fire, smoke, a gas smell or anyone is hurt, leave and call your local emergency number now (000 in Australia, 999 in the UK and Hong Kong, 911 in the US). This app does not handle emergencies.';
}

export function askRequester({ key, assigneeName, attempt, language }) {
  const l = lang(language);
  const who = assigneeName || (l === 'zh' ? '负责人' : 'The assignee');
  if (l === 'zh') {
    return `${who}说 ${key} 已经办好了${attempt > 1 ? `（第 ${attempt} 次）` : ''}。\n您看，真的好了吗？\n在服务门户点「好了」或「还没好」，或者直接回复这条消息。\n${SIGN.zh}`;
  }
  return `${who} says ${key} is done${attempt > 1 ? ` (attempt ${attempt})` : ''}.\nIs it really sorted?\nTap "Yes, it's sorted" or "No, not yet" on the portal, or just reply to this message.\n${SIGN.en}`;
}

// Someone closed the request in Jira before the person who asked confirmed it: an AI agent, a bot or
// automation rule, or a person. Tiko asks the requester before it counts as done.
export function askAfterClose({ key, closerName, kind, language }) {
  const l = lang(language);
  if (l === 'zh') {
    const who = kind === 'agent' ? `「${closerName || '一个应用'}」（应用账号：AI 代理、机器人或自动化规则）` : (closerName || '负责人');
    return `${who}把 ${key} 标成了已解决。\n真的解决了吗？您确认之前，Tiko 先不关单。\n在服务门户点「好了」或「还没好」，或者直接回复这条消息。\n${SIGN.zh}`;
  }
  const who = kind === 'agent' ? `${closerName || 'An app'} (an app account: an AI agent, a bot or an automation rule)` : (closerName || 'Someone on the team');
  return `${who} marked ${key} as resolved.\nIs it actually sorted? Tiko won't count it as done until you say so.\nTap "Yes, it's sorted" or "No, not yet" on the portal, or just reply to this message.\n${SIGN.en}`;
}

export function internalClosedEarly({ closerName, kind, movedBack }) {
  const who = kind === 'agent' ? `${closerName || 'An app'} (an app account: an AI agent, a bot or an automation rule)` : (closerName || 'Someone');
  return `${who} closed this before the requester confirmed it. ${movedBack ? 'Tiko moved it back out of Done and asked the requester' : 'Tiko could not move it back in this workflow, but is asking the requester'}: it only counts as done when they say so. Add Tiko's workflow validator to the Done transition and Jira will refuse closes like this one.`;
}

export function thanksVerified({ key, language, closed = true }) {
  if (!closed) {
    // The Jira workflow has a step Tiko can't take for you (an approval, say): be honest about it.
    if (lang(language) === 'zh') return `请求人已确认 ${key} 办好了，但 Jira 流程还有一步Tiko做不了（比如审批）。请在 Jira 里关单。\n${SIGN.zh}`;
    return `The requester confirmed ${key} is done, but this Jira workflow has a step Tiko can't take (an approval, for example). Please close it in Jira.\n${SIGN.en}`;
  }
  if (lang(language) === 'zh') return `谢谢确认，${key} 现在关单。\n${SIGN.zh}`;
  return `Thanks for confirming — closing ${key} now.\n${SIGN.en}`;
}

export function reopened({ key, attempt, assigneeName, language }) {
  const l = lang(language);
  const who = assigneeName || (l === 'zh' ? '负责人' : 'the team');
  if (l === 'zh') return `收到，${key} 还没好。已退回给 ${who}（第 ${attempt} 次），这次办完还会再问您。\n${SIGN.zh}`;
  return `Got it — ${key} isn't sorted yet. Sent back to ${who} (attempt ${attempt}). I'll check with you again when it's done.\n${SIGN.en}`;
}

export function reminder({ key, language }) {
  if (lang(language) === 'zh') return `提醒一下：${key} 真的办好了吗？回复「好了」或「还没好」就行。\n${SIGN.zh}`;
  return `Quick check: is ${key} really sorted? Reply "yes" or "not yet".\n${SIGN.en}`;
}

export function closedUnconfirmed({ key, language }) {
  if (lang(language) === 'zh') return `没收到您的回复，${key} 先关闭，记为「未经提单人确认」。如果还有问题，直接回复这条消息就会重新打开。\n${SIGN.zh}`;
  return `I didn't hear back, so ${key} is closed and marked "not confirmed by requester". If it's not sorted, reply here and it reopens.\n${SIGN.en}`;
}

export function unclearReply({ language }) {
  if (lang(language) === 'zh') return `不好意思，没看明白。是「好了」还是「还没好」？\n${SIGN.zh}`;
  return `Sorry, I couldn't tell. Is it sorted, or not yet?\n${SIGN.en}`;
}

export function notARequest({ language }) {
  if (lang(language) === 'zh') return `收到。这条看起来不需要处理，已转给服务台。\n${SIGN.zh}`;
  return `Thanks. This doesn't look like something to action, so it's been passed to the service desk.\n${SIGN.en}`;
}

// Internal notes (agents only, English).
export function internalTriage(t) {
  return `Tiko triage · ${teamLabel(t.team)} · ${t.category} · ${t.urgency} · ${t.location || 'no location'} · language ${t.language} · confidence ${Math.round((t.confidence || 0) * 100)}% (${t.source}).\n${t.reason}`;
}

export function internalNeedHelp({ assigneeName, note }) {
  return `${assigneeName || 'The assignee'} asked for help${note ? `: "${note}"` : '.'} Urgency raised; service desk lead notified.`;
}

// ---- SOP (playbook) messages ----
function stepLine(s, l) {
  const who = s.assignee?.displayName || teamLabel(s.team, l);
  return l === 'zh' ? `· ${s.zh || s.title}（${teamLabel(s.team, 'zh')} · ${who}）` : `· ${s.title} (${teamLabel(s.team)} · ${who})`;
}

export function notedPlaybook({ key, label, zh, steps, language }) {
  const l = lang(language);
  if (l === 'zh') {
    return `收到，编号 ${key}。这是「${zh || label}」流程，我已经拆成 ${steps.length} 步派给各部门：\n${steps.map((s) => stepLine(s, 'zh')).join('\n')}\n每一步办好后我都会来问您。每一步您都确认了，才算完成。\n${SIGN.zh}`;
  }
  return `Got it — ${key}. This is the "${label}" playbook, so I've split it into ${steps.length} steps:\n${steps.map((s) => stepLine(s, 'en')).join('\n')}\nI'll check with you as each step is done. It's only closed when you've confirmed every step.\n${SIGN.en}`;
}

export function askStep({ key, step, who, language }) {
  const l = lang(language);
  if (l === 'zh') return `${who || teamLabel(step.team, 'zh')}说「${step.zh || step.title}」已经办好了（${key}）。真的好了吗？请在服务门户的清单里点 ✓ 或 ✗。\n${SIGN.zh}`;
  return `${who || teamLabel(step.team)} says "${step.title}" is done (${key}). Is it? Tick ✓ or ✗ on the checklist in the portal.\n${SIGN.en}`;
}

export function stepReopened({ key, step, language }) {
  const l = lang(language);
  if (l === 'zh') return `收到，「${step.zh || step.title}」还没好，已退回给${teamLabel(step.team, 'zh')}（第 ${step.attempts} 次）。其他已确认的步骤不受影响。\n${SIGN.zh}`;
  return `Got it — "${step.title}" isn't sorted yet, so it's back with ${teamLabel(step.team)} (attempt ${step.attempts}). Steps you already confirmed stay confirmed.\n${SIGN.en}`;
}

export function useChecklist({ language }) {
  if (lang(language) === 'zh') return `这个请求有好几步。请在服务门户的清单里告诉我哪一步还没好（点 ✗），我就退回给对应的部门。\n${SIGN.zh}`;
  return `This request has several steps. Use the checklist in the portal to tell me which one isn't sorted (tap ✗), and I'll send just that step back.\n${SIGN.en}`;
}

export function internalPlaybook({ label, steps }) {
  return `Tiko playbook · ${label} · ${steps.length} steps:\n${steps.map((s) => `- ${s.title} → ${teamLabel(s.team)}${s.assignee?.displayName ? ` (${s.assignee.displayName})` : ' (unassigned)'}`).join('\n')}`;
}
