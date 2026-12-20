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
    return `${who}说 ${key} 已经办好了${attempt > 1 ? `（第 ${attempt} 次）` : ''}。\n您看，真的好了吗？\n往下滑到本页最下面的「Is it done?」，点「好了」或「还没好」，或者直接回复这条消息。\n${SIGN.zh}`;
  }
  return `${who} says ${key} is done${attempt > 1 ? ` (attempt ${attempt})` : ''}.\nIs it really sorted?\nScroll down to "Is it done?" at the bottom of this page and tap "Yes, it's sorted" or "No, not yet", or just reply to this message.\n${SIGN.en}`;
}

// Someone closed the request in Jira before the person who asked confirmed it: an AI agent, a bot or
// automation rule, or a person. Tiko asks the requester before it counts as done.
export function askAfterClose({ key, closerName, kind, language }) {
  const l = lang(language);
  if (l === 'zh') {
    const who = kind === 'agent' ? `「${closerName || '一个应用'}」（应用账号：AI 代理、机器人或自动化规则）` : (closerName || '负责人');
    return `${who}把 ${key} 标成了已解决。\n真的解决了吗？您确认之前，Tiko 先不关单。\n往下滑到本页最下面的「Is it done?」，点「好了」或「还没好」，或者直接回复这条消息。\n${SIGN.zh}`;
  }
  const who = kind === 'agent' ? `${closerName || 'An app'} (an app account: an AI agent, a bot or an automation rule)` : (closerName || 'Someone on the team');
  return `${who} marked ${key} as resolved.\nIs it actually sorted? Tiko won't count it as done until you say so.\nScroll down to "Is it done?" at the bottom of this page and tap "Yes, it's sorted" or "No, not yet", or just reply to this message.\n${SIGN.en}`;
}

export function internalClosedEarly({ closerName, kind, movedBack, refused = false }) {
  const who = kind === 'agent' ? `${closerName || 'An app'} (an app account: an AI agent, a bot or an automation rule)` : (closerName || 'Someone');
  if (refused) return `${who} tried to close this before the requester confirmed it. Jira refused (Tiko's workflow validator), and Tiko has asked the requester instead: it only counts as done when they say so.`;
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
  if (s.owner === 'requester') return l === 'zh' ? `· ${s.zh || s.title}（您）` : `· ${s.title} (you)`;
  const who = s.assignee?.displayName || teamLabel(s.team, l);
  if (s.signoff) return l === 'zh' ? `· ${s.zh || s.title}` : `· ${s.title}`;
  return l === 'zh' ? `· ${s.zh || s.title}（${teamLabel(s.team, 'zh')} · ${who}）` : `· ${s.title} (${teamLabel(s.team)} · ${who})`;
}

export function notedPlaybook({ key, label, zh, steps, ordered = false, approverName = null, language }) {
  const l = lang(language);
  if (l === 'zh') {
    const how = ordered ? `按顺序一步一步走：每一步轮到谁，我会直接告诉他，不用您去问「到哪了」。` : `每一步办好后我都会来问您。`;
    const end = approverName ? `最后由${approverName}确认，才算完成。` : `每一步您都确认了，才算完成。`;
    return `收到，编号 ${key}。这是「${zh || label}」流程，一共 ${steps.length} 步：\n${steps.map((s) => stepLine(s, 'zh')).join('\n')}\n${how}${end}\n${SIGN.zh}`;
  }
  const how = ordered ? "They go in order. I'll tell each person when it's their turn, so nobody has to ask where it is." : "I'll check with you as each step is done.";
  const end = approverName ? `It's finished when ${approverName} signs it off.` : "It's only closed when you've confirmed every step.";
  return `Got it — ${key}. This is the "${label}" process: ${steps.length} steps.\n${steps.map((s) => stepLine(s, 'en')).join('\n')}\n${how} ${end}\n${SIGN.en}`;
}

function nextLine(next, l) {
  if (!next) return '';
  const who = next.owner === 'requester' ? (l === 'zh' ? '您' : 'you') : next.assignee?.displayName || teamLabel(next.team, l);
  return l === 'zh' ? `\n下一步：「${next.zh || next.title}」，已经交给${who}。` : `\nNext: "${next.title}", now with ${who}.`;
}

export function askStep({ key, step, who, next = null, language }) {
  const l = lang(language);
  if (l === 'zh') return `${who || teamLabel(step.team, 'zh')}说「${step.zh || step.title}」已经办好了（${key}）。真的好了吗？请在服务门户的清单里点 ✓ 或 ✗。${nextLine(next, 'zh')}\n${SIGN.zh}`;
  return `${who || teamLabel(step.team)} says "${step.title}" is done (${key}). Is it? Tick ✓ or ✗ on the checklist in the portal.${nextLine(next, 'en')}\n${SIGN.en}`;
}

// Progress for the person who asked, when a lead (not they) signs the process off: nothing to do, nothing to chase.
export function stepProgress({ key, step, by, next = null, language }) {
  const l = lang(language);
  if (l === 'zh') return `${key}：「${step.zh || step.title}」${by ? `由${by}` : ''}完成了。${nextLine(next, 'zh')}\n${SIGN.zh}`;
  return `${key}: "${step.title}" is done${by ? ` by ${by}` : ''}.${nextLine(next, 'en')}\n${SIGN.en}`;
}

// Internal note that @mentions whoever has the step now.
export function yourTurn({ step, prev = null, prevBy = null, rush = false }) {
  const before = prev ? ` "${prev.title}" is done${prevBy ? ` (${prevBy})` : ''}.` : '';
  const r = rush ? 'Rush — ' : '';
  if (step.signoff) return `${r}Your turn to sign this off.${before} Every step is done: press "Sign off" in the Tiko panel when you're happy, or send a step back.`;
  return `${r}Your turn: "${step.title}".${before} Press Done in the Tiko panel when it's finished, and Tiko passes it on.`;
}

// Rush lane: the person after the current step hears it's coming before it arrives, so nobody has to phone ahead.
export function comingUp({ step, current }) {
  return `Rush, heads-up: "${step.title}" comes to you next, right after "${current.title}". Nothing to do yet; Tiko tells you the moment it's yours.`;
}

// A request made a rush after it started: whoever has a step now is told, with the shorter wait.
export function rushNow({ step, hours, by }) {
  return `Rush${by ? `, from ${by}` : ''}: "${step.title}" is with you, and this request is now a rush. Tiko nudges after ${hours}h instead of the usual wait.`;
}

// Public: a step that belongs to the person who asked.
export function yourTurnRequester({ key, step, prev = null, prevBy = null, language, rush = false }) {
  const l = lang(language);
  if (rush) return l === 'zh' ? `【加急】${yourTurnRequester({ key, step, prev, prevBy, language })}` : `Rush — ${yourTurnRequester({ key, step, prev, prevBy, language })}`;
  if (l === 'zh') return `${key}：轮到您了——「${step.zh || step.title}」。${prev ? `「${prev.zh || prev.title}」已经完成${prevBy ? `（${prevBy}）` : ''}。` : ''}做好后，在服务门户点「我做好了」，我会交给下一步。\n${SIGN.zh}`;
  return `${key}: your turn — "${step.title}".${prev ? ` "${prev.title}" is done${prevBy ? ` (${prevBy})` : ''}.` : ''} When it's finished, press "I've done this" on the portal and I'll pass it on.\n${SIGN.en}`;
}

export function requesterStepReminder({ key, step, language }) {
  if (lang(language) === 'zh') return `${key}：「${step.zh || step.title}」还在等您。做好后在服务门户点「我做好了」。\n${SIGN.zh}`;
  return `${key}: "${step.title}" is still waiting for you. Press "I've done this" on the portal when it's finished.\n${SIGN.en}`;
}

// Internal: a step has waited longer than the team said it should.
export function stepWaiting({ step, hours, escalated = false, rush = false, last = false }) {
  return `${rush ? 'Rush: ' : ''}"${step.title}" has been waiting ${hours}h. It's with you: press Done in the Tiko panel when it's finished, or "I need help".${escalated ? ' The service desk lead has been told too.' : ''}${last ? " This is Tiko's last reminder about it: it stays on the lead's Stuck now list." : ''}`;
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

export function internalPlaybook({ label, steps, ordered = false }) {
  return `Tiko playbook · ${label} · ${steps.length} steps${ordered ? ', in order: each one starts when the one before is done' : ''}:\n${steps.map((s) => `- ${s.title} → ${s.owner === 'requester' ? 'the person who asked' : teamLabel(s.team)}${s.assignee?.displayName ? ` (${s.assignee.displayName})` : ' (unassigned)'}`).join('\n')}`;
}
