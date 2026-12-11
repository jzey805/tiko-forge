// Triage: turn one plain sentence from a resident into a structured repair job.
// The LLM is tried first; keyword rules are the fallback so the app never stalls.

export const TRADES = {
  plumbing: { label: 'Plumbing', zh: '水管' },
  electrical: { label: 'Electrical', zh: '电路' },
  doors_windows: { label: 'Doors & windows', zh: '门窗' },
  appliances: { label: 'Appliances', zh: '电器' },
  heating_cooling: { label: 'Heating & cooling', zh: '暖气空调' },
  lift: { label: 'Lift', zh: '电梯' },
  common_area: { label: 'Common area', zh: '公共区域' },
  pest: { label: 'Pest control', zh: '虫害' },
  damp_mould: { label: 'Damp & mould', zh: '潮湿发霉' },
  other: { label: 'General maintenance', zh: '综合维修' },
};

export const URGENCY = ['emergency', 'urgent', 'routine'];

// Keyword rules, checked in order. English and Chinese, lower-cased match.
const RULES = [
  { trade: 'damp_mould', words: ['mould', 'mold', 'damp', 'condensation', '发霉', '霉', '潮湿', '返潮'] },
  { trade: 'plumbing', words: ['leak', 'leaking', 'drip', 'toilet', 'tap', 'faucet', 'sink', 'drain', 'blocked', 'clog', 'pipe', 'water', 'flood', 'shower', '漏水', '水管', '马桶', '堵', '水龙头', '下水', '渗水', '淹'] },
  { trade: 'lift', words: ['lift', 'elevator', '电梯'] },
  { trade: 'electrical', words: ['light', 'lamp', 'bulb', 'socket', 'outlet', 'power', 'switch', 'fuse', 'breaker', 'electric', 'spark', 'wire', '灯', '插座', '停电', '跳闸', '开关', '电线', '没电'] },
  { trade: 'heating_cooling', words: ['heater', 'heating', 'radiator', 'boiler', 'air con', 'aircon', 'air-con', 'ac ', 'cooling', 'hot water', '暖气', '空调', '热水器', '热水'] },
  { trade: 'appliances', words: ['oven', 'stove', 'fridge', 'dishwasher', 'washing machine', 'dryer', 'microwave', '冰箱', '洗衣机', '烤箱', '灶', '油烟机', '微波炉'] },
  { trade: 'doors_windows', words: ['door', 'window', 'lock', 'key', 'handle', 'hinge', 'glass', 'latch', '门', '窗', '锁', '钥匙', '把手', '玻璃'] },
  { trade: 'pest', words: ['cockroach', 'roach', 'mice', 'mouse', 'rat', 'ants', 'bed bug', 'termite', '蟑螂', '老鼠', '蚂蚁', '虫'] },
  { trade: 'common_area', words: ['corridor', 'hallway', 'stair', 'lobby', 'car park', 'parking', 'garden', 'bin', 'rubbish', 'gate', 'intercom', '楼道', '走廊', '楼梯', '大堂', '车库', '垃圾', '门禁', '花园'] },
];

const EMERGENCY_WORDS = ['gas', 'smell of gas', 'fire', 'smoke', 'flood', 'flooding', 'sparks', 'spark', 'no power', 'burst', 'electric shock', 'trapped', 'stuck in the lift', '煤气', '燃气', '着火', '冒烟', '火花', '漏电', '爆管', '淹了', '被困', '困在电梯'];
const URGENT_WORDS = ['lift', 'elevator', '电梯', 'stopped', 'out of order', 'cannot walk', "can't walk", '腿不好', '上不去', 'no hot water', 'leak', 'leaking', 'toilet', "won't lock", 'cannot lock', "can't lock", 'broken lock', 'no heating', 'mould', 'mold', 'elderly', 'baby', 'disabled', '漏水', '锁不上', '没有热水', '没热水', '马桶', '老人', '婴儿', '暖气不热', '发霉'];

export function detectLanguage(text = '') {
  const cjk = (text.match(/[一-鿿]/g) || []).length;
  if (cjk >= 2) return 'zh';
  return 'en';
}

export function extractLocation(text = '') {
  const patterns = [
    /\b(?:flat|unit|apt|apartment|room|suite)\s*#?\s*([0-9]{1,4}[a-z]?)\b/i,
    /\b(block|building|tower)\s*([a-z0-9]{1,3})\b/i,
    /([0-9一二三四五六七八九十]+)\s*(?:号楼|栋|幢)/,
    /([0-9]{1,4})\s*(?:室|号房)/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[0].trim();
  }
  const rooms = ['kitchen', 'bathroom', 'bedroom', 'living room', 'balcony', 'laundry', 'hallway', 'toilet', '厨房', '卫生间', '厕所', '浴室', '卧室', '客厅', '阳台'];
  const lower = text.toLowerCase();
  const room = rooms.find((r) => lower.includes(r));
  return room || null;
}

function hasAny(lower, words) {
  return words.some((w) => lower.includes(w));
}

const PROBLEM_WORDS = ['broken', 'broke', 'leak', 'drip', 'not working', "doesn't work", "won't", 'stuck', ' is out', ' are out', 'went out', 'gone out', 'out of order', 'light out', 'lights out', 'power out', 'lamp out', 'bulb out', 'blocked', 'smell', 'noise', 'crack', 'damage', 'mould', 'mold', 'stopped', 'fault', 'fix', 'repair', '坏', '漏', '堵', '不亮', '停了', '不能', '不行', '修', '响', '裂', '霉', '味'];
const QUESTION_START = /^\s*(when|what|where|how|who|which|can i|could i|is there|do you|does|are there|请问|什么时候|哪天|几点|怎么|如何|是否)/i;

export function looksLikeQuestionNotRepair(text = '') {
  const lower = ` ${text.toLowerCase()} `;
  const isQuestion = QUESTION_START.test(text) || /[?？]\s*$/.test(text.split('\n')[0]);
  return isQuestion && !hasAny(lower, PROBLEM_WORDS);
}

export function classifyByRules(text = '') {
  const lower = ` ${text.toLowerCase()} `;
  if (looksLikeQuestionNotRepair(text)) {
    return { isRepair: false, trade: 'other', urgency: 'routine', location: extractLocation(text), language: detectLanguage(text), summaryEn: text.trim().slice(0, 120), confidence: 0.5, reason: 'Reads as a question, not a repair; passed to the building manager.', source: 'rules' };
  }
  const hit = RULES.find((r) => hasAny(lower, r.words));
  const trade = hit ? hit.trade : 'other';
  let urgency = 'routine';
  if (hasAny(lower, EMERGENCY_WORDS)) urgency = 'emergency';
  else if (hasAny(lower, URGENT_WORDS)) urgency = 'urgent';
  const language = detectLanguage(text);
  return {
    isRepair: text.trim().length > 0,
    trade,
    urgency,
    location: extractLocation(text),
    language,
    summaryEn: text.trim().slice(0, 120),
    confidence: hit ? 0.6 : 0.3,
    reason: hit ? `Matched keywords for ${TRADES[trade].label.toLowerCase()}.` : 'No keyword matched; sent to general maintenance.',
    source: 'rules',
  };
}

export const TRIAGE_SYSTEM_PROMPT = `You triage maintenance requests for a residential building.
A resident wrote one message, in any language. Decide:
- isRepair: true if it asks for something in the home or building to be fixed or checked; false for questions, complaints about neighbours, payments, etc.
- trade: one of ${Object.keys(TRADES).join(', ')}
- urgency: emergency (risk to safety or property right now: gas smell, fire, smoke, flooding, sparks, no power, someone trapped), urgent (fix within 24 hours: active leak, no hot water or heating, door will not lock, toilet unusable, mould affecting health, vulnerable resident), routine (everything else)
- location: flat / room / area if mentioned, else null
- language: ISO 639-1 code of the resident's message
- summaryEn: one short English line a technician can act on (max 12 words)
- confidence: 0 to 1
- reason: one short English sentence explaining the trade and urgency
Never give safety or first-aid instructions. Reply with JSON only, no prose.`;

export function parseTriageJson(raw) {
  if (!raw) return null;
  const text = typeof raw === 'string' ? raw : String(raw);
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let obj;
  try {
    obj = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object') return null;
  const trade = TRADES[obj.trade] ? obj.trade : 'other';
  const urgency = URGENCY.includes(obj.urgency) ? obj.urgency : 'routine';
  const confidence = Number.isFinite(Number(obj.confidence)) ? Math.max(0, Math.min(1, Number(obj.confidence))) : 0.5;
  return {
    isRepair: obj.isRepair !== false,
    trade,
    urgency,
    location: obj.location ? String(obj.location).slice(0, 80) : null,
    language: typeof obj.language === 'string' ? obj.language.slice(0, 5).toLowerCase() : 'en',
    summaryEn: obj.summaryEn ? String(obj.summaryEn).slice(0, 140) : '',
    confidence,
    reason: obj.reason ? String(obj.reason).slice(0, 240) : '',
    source: 'llm',
  };
}

// llmChat: async (systemPrompt, userText) => string | null
export async function classify(text, llmChat) {
  const rules = classifyByRules(text);
  if (!llmChat) return rules;
  try {
    const raw = await llmChat(TRIAGE_SYSTEM_PROMPT, text);
    if (raw == null) return rules; // AI switched off: rules are the answer, nothing went wrong
    const parsed = parseTriageJson(raw);
    if (!parsed) return { ...rules, reason: `${rules.reason} (AI reply unreadable, used rules.)` };
    // Safety net: never let the model downgrade an emergency the rules caught.
    if (rules.urgency === 'emergency' && parsed.urgency !== 'emergency') {
      parsed.urgency = 'emergency';
      parsed.reason = `${parsed.reason} Raised to emergency by safety keywords.`.trim();
    }
    if (!parsed.location) parsed.location = rules.location;
    if (!parsed.summaryEn) parsed.summaryEn = rules.summaryEn;
    return parsed;
  } catch (e) {
    return { ...rules, reason: `${rules.reason} (AI unavailable, used rules.)` };
  }
}

// Interpret a resident's reply when we asked "is it fixed?".
const YES_WORDS = ['yes', 'yep', 'yeah', 'fixed', 'works', 'working', 'all good', 'good now', 'done', 'thank', 'resolved', 'sorted', 'perfect', '好了', '修好了', '可以了', '没问题', '谢谢', '正常了', '好的'];
const NO_WORDS = ['no', 'not fixed', 'still', 'again', 'broken', "doesn't work", 'does not work', "isn't", 'not working', 'worse', 'came back', '没好', '还是', '又', '没修好', '不行', '坏', '没用', '还漏', '还不'];

export function interpretReplyByRules(text = '') {
  const lower = ` ${text.toLowerCase().replace(/[!.,?！。，？]/g, ' ')} `;
  const no = NO_WORDS.some((w) => (w === 'no' ? /\sno\s/.test(lower) : lower.includes(w)));
  const yes = YES_WORDS.some((w) => lower.includes(w));
  if (no) return 'not_fixed'; // "no, still leaking, thanks" -> not fixed wins
  if (yes) return 'fixed';
  return 'unclear';
}

export const REPLY_SYSTEM_PROMPT = `A technician said a repair was finished and we asked the resident whether it is really fixed.
Classify the resident's reply as exactly one word: fixed, not_fixed, or unclear.
If the resident says anything is still wrong, answer not_fixed. Reply with the single word only.`;

export async function interpretReply(text, llmChat) {
  const rules = interpretReplyByRules(text);
  if (!llmChat || rules === 'not_fixed') return rules;
  try {
    const out = await llmChat(REPLY_SYSTEM_PROMPT, text);
    if (out == null) return rules;
    const raw = String(out).toLowerCase();
    if (raw.includes('not_fixed')) return 'not_fixed';
    if (raw.includes('unclear')) return rules === 'fixed' ? 'fixed' : 'unclear';
    if (raw.includes('fixed')) return 'fixed';
    return rules;
  } catch {
    return rules;
  }
}
