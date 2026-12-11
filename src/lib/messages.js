// Every message a resident or technician sees. English and Chinese; other languages fall back to English.
import { TRADES } from './classify.js';

const URGENCY_TEXT = {
  en: { emergency: 'within 4 hours', urgent: 'within 24 hours', routine: 'within 5 working days' },
  zh: { emergency: '4 小时内', urgent: '24 小时内', routine: '5 个工作日内' },
};

function lang(l) {
  return l === 'zh' ? 'zh' : 'en';
}

export function tradeLabel(trade, l = 'en') {
  const t = TRADES[trade] || TRADES.other;
  return lang(l) === 'zh' ? t.zh : t.label;
}

export const SIGN = { en: '— Xiaolin, your building helper', zh: '—— 小邻' };

export function noted({ key, trade, urgency, technicianName, language }) {
  const l = lang(language);
  const who = technicianName || (l === 'zh' ? '维修组' : 'the maintenance team');
  if (l === 'zh') {
    return `已记下，编号 ${key}。\n类别：${tradeLabel(trade, 'zh')} · 负责人：${who} · 预计 ${URGENCY_TEXT.zh[urgency]} 处理。\n师傅说修好后，我们会先来问您：真的修好了吗？您说好了才算完。\n${SIGN.zh}`;
  }
  return `Noted — your request is ${key}.\nType: ${tradeLabel(trade)} · Owner: ${who} · Expected ${URGENCY_TEXT.en[urgency]}.\nWhen the technician says it's fixed, we'll ask you first. It's only done when you say so.\n${SIGN.en}`;
}

export function emergencyNotice(language) {
  if (lang(language) === 'zh') {
    return '⚠️ 如果有燃气味、起火、冒烟或有人受伤，请立刻离开并拨打 119 / 120（香港 999，澳洲 000）。这个工具不处理紧急情况。';
  }
  return '⚠️ If you smell gas, see fire or smoke, or anyone is hurt, leave and call your local emergency number now (000 in Australia, 999 in the UK and Hong Kong, 911 in the US). This app does not handle emergencies.';
}

export function askResident({ key, technicianName, attempt, language }) {
  const l = lang(language);
  const who = technicianName || (l === 'zh' ? '师傅' : 'The technician');
  if (l === 'zh') {
    return `${who}说 ${key} 已经修好了${attempt > 1 ? `（第 ${attempt} 次）` : ''}。\n您看，真的好了吗？\n在服务门户点「修好了」或「还没好」，或者直接回复这条消息。\n${SIGN.zh}`;
  }
  return `${who} says ${key} is fixed${attempt > 1 ? ` (visit ${attempt})` : ''}.\nIs it really working now?\nTap "Yes, it's fixed" or "No, still broken" on the portal, or just reply to this message.\n${SIGN.en}`;
}

export function thanksVerified({ key, language }) {
  if (lang(language) === 'zh') return `谢谢确认，${key} 已完成。\n${SIGN.zh}`;
  return `Thanks for confirming — ${key} is closed.\n${SIGN.en}`;
}

export function reopened({ key, attempt, technicianName, language }) {
  const l = lang(language);
  const who = technicianName || (l === 'zh' ? '维修组' : 'the maintenance team');
  if (l === 'zh') return `收到，${key} 还没好。已重新派给 ${who}（第 ${attempt} 次），这次修完还会再问您。\n${SIGN.zh}`;
  return `Got it — ${key} isn't fixed yet. Sent back to ${who} (visit ${attempt}). We'll ask you again when it's done.\n${SIGN.en}`;
}

export function reminder({ key, language }) {
  if (lang(language) === 'zh') return `提醒一下：${key} 修好了吗？回复「好了」或「还没好」就行。\n${SIGN.zh}`;
  return `Quick check: is ${key} working now? Reply "yes" or "still broken".\n${SIGN.en}`;
}

export function closedUnconfirmed({ key, language }) {
  if (lang(language) === 'zh') return `我们没收到您的回复，${key} 先关闭，记为「未经住户确认」。如果还有问题，直接回复这条消息就会重新打开。\n${SIGN.zh}`;
  return `We didn't hear back, so ${key} is closed and marked "not confirmed by resident". If it's still broken, reply here and it reopens.\n${SIGN.en}`;
}

export function unclearReply({ language }) {
  if (lang(language) === 'zh') return `不好意思，没看明白。是「修好了」还是「还没好」？\n${SIGN.zh}`;
  return `Sorry, I couldn't tell. Is it fixed, or still broken?\n${SIGN.en}`;
}

export function notARepair({ language }) {
  if (lang(language) === 'zh') return `收到。这条看起来不是报修，已转给物业经理处理。\n${SIGN.zh}`;
  return `Thanks. This doesn't look like a repair, so it's been passed to the building manager.\n${SIGN.en}`;
}

// Internal notes (agents only, English).
export function internalTriage(t) {
  return `Xiaolin triage · ${tradeLabel(t.trade)} · ${t.urgency} · ${t.location || 'no location'} · language ${t.language} · confidence ${Math.round((t.confidence || 0) * 100)}% (${t.source}).\n${t.reason}`;
}

export function internalNeedHelp({ technicianName, note }) {
  return `Technician ${technicianName || ''} asked for help${note ? `: "${note}"` : '.'} Urgency raised; building manager notified.`;
}
