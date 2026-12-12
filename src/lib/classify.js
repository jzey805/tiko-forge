// Triage: turn one plain sentence from an employee into a routed request.
// Which team, what kind of request, how urgent. The LLM is tried first (if an admin
// switched it on); keyword rules are the fallback so the app never stalls.

export const TEAMS = {
  it: { label: 'IT', zh: 'IT' },
  hr: { label: 'People / HR', zh: '人事' },
  finance: { label: 'Finance', zh: '财务' },
  legal: { label: 'Legal', zh: '法务' },
  facilities: { label: 'Facilities', zh: '行政设施' },
  general: { label: 'General', zh: '综合' },
};

export const URGENCY = ['emergency', 'urgent', 'routine'];

// Keyword rules per team (English + Chinese, lower-cased substring match). Most hits wins;
// ties go to the earlier team, so specific workplace words beat generic ones.
const RULES = [
  { team: 'facilities', category: 'Meeting rooms & AV', words: ['meeting room', 'boardroom', 'projector', 'conference room', '会议室', '投影', 'room booking', 'book a room', 'book the big room', 'all hands', 'screen in', '会議室', 'sala de reuniones', 'salle de réunion', 'besprechungsraum'] },
  { team: 'facilities', category: 'Badges & building access', words: ['badge', 'swipe card', 'access card', 'card reader', 'door access', '门禁', '门卡', '刷卡', '工牌', '工卡', 'cant get in', "can't get in", 'lanyard'] },
  { team: 'hr', category: 'Onboarding & offboarding', words: ['onboard', 'new starter', 'new hire', 'joins on', 'starting on', 'first day', 'offboard', 'leaving the company', 'last day', '入职', '新同事', '新员工', '离职', 'exit interview', 'final pay', 'leaves friday', 'leaving on'] },
  { team: 'hr', category: 'Pay & payslips', words: ['payslip', 'pay slip', 'payroll', 'salary', 'overtime', 'pay rise', '工资', '加班费', '工资条', '薪资', 'paid wrong', 'underpaid', 'bonus', 'p60', 'p45', 'tax form', 'pension', 'gehalt', 'lohn', 'salaire', 'fiche de paie', 'nómina', 'salário', 'holerite', '給与', '给料', 'راتب', 'वेतन'] },
  { team: 'hr', category: 'Leave & policies', words: ['annual leave', 'sick leave', 'parental leave', 'holiday balance', 'leave balance', 'policy', 'employment contract', 'benefits', '年假', '请假', '病假', '产假', '福利', '劳动合同', 'visa', 'work permit', 'grievance', 'complaint about my manager', 'doctor', 'sick', 'medical cover', 'health insurance', 'maternity', 'paternity', 'employment letter', 'confirming my employment', 'reference letter', 'surname', 'name change', 'appraisal', 'performance review', 'training course', 'urlaub', 'attestation de travail', 'congé', 'vacaciones', 'férias', '休暇', '有給', 'إجازة', 'छुट्टी'] },
  { team: 'it', category: 'Accounts & access', words: ['password', 'log in', 'login', 'locked out', 'account', 'access to', 'permission', 'mfa', '2fa', 'sso', '密码', '登录', '登不上', '账号', '权限', 'contraseña', 'mot de passe', 'passwort', 'senha', 'パスワード', 'كلمة المرور', 'पासवर्ड', 'sign in', 'signin'] },
  { team: 'it', category: 'Network & VPN', words: ['vpn', 'wifi', 'wi-fi', 'internet', 'network', '网络', '连不上', '网速'] },
  { team: 'it', category: 'Software', words: ['install', 'software', 'licence', 'license', 'outlook', 'email', 'slack', 'zoom', 'excel', 'app ', '软件', '安装', '邮箱', '许可证'] },
  { team: 'it', category: 'Devices', words: ['laptop', 'computer', 'monitor', 'keyboard', 'mouse', 'headset', 'phone', 'printer', 'macbook', 'charger', '电脑', '显示器', '键盘', '鼠标', '打印机', '耳机', '笔记本', 'camera', 'webcam', 'teams', 'screen flicker', 'won’t turn on', '开不了机', '开不了', 'ordinateur', 'computadora', 'portátil', 'notebook', 'パソコン', 'كمبيوتر', 'लैपटॉप'] },
  { team: 'finance', category: 'Expenses & reimbursements', words: ['expense', 'reimburse', 'receipt', 'per diem', 'mileage', 'corporate card', 'company card', '报销', '发票', '差旅', 'card limit', 'card declined', 'travel advance', 'cash advance', 'reembols', 'gastos', 'rembourse', 'note de frais', 'erstattung', 'spesen', 'reembolso', '経費', '精算', 'استرداد', 'प्रतिपूर्ति'] },
  { team: 'finance', category: 'Purchasing & invoices', words: ['purchase order', 'invoice', 'supplier', 'vendor payment', 'quote', 'budget', '采购', '付款', '供应商', '预算', '报价', 'vendor', 'bank details', 'credit note', 'refund', 'payment', 'factura', 'facture', 'rechnung', 'fatura', '請求書', 'فاتورة', 'चालान'] },
  // A contract outweighs a supplier or an amount mentioned in it: "check the supplier contract" is Legal's.
  { team: 'legal', category: 'Contracts & NDAs', words: ['contract', 'nda', 'agreement', 'terms', 'legal review', 'redline', 'sign off', '合同', '协议', '保密', '法务', '条款', 'عقد', 'اتفاقية', 'dpa', 'vereinbarung', 'vertrag', 'contrat', 'contrato', '契約', 'अनुबंध'], strong: ['contract', 'agreement', 'nda', '合同', '协议', 'عقد', 'اتفاقية', 'vereinbarung', 'vertrag', 'contrat', 'contrato', '契約'] },
  { team: 'legal', category: 'Compliance & privacy', words: ['gdpr', 'privacy', 'compliance', 'data request', 'trademark', '合规', '隐私', '商标', 'subject access', 'dsar', 'personal data', 'delete their data', 'delete all their data', 'data protection', ' sue ', ' sue.', 'suing', 'lawsuit', 'legal action', 'solicitor', 'lawyer', 'court', 'record client calls', 'record calls', 'logo', 'copyright', 'patent', 'export licence', 'export license', 'sanction', 'conflict of interest', 'declare it', 'gifts', 'hospitality', 'wrong person', 'rgpd', 'dsgvo', 'datenschutz', 'lgpd', 'données personnelles', '個人情報', 'البيانات'] },
  { team: 'facilities', category: 'Building repairs', words: ['leak', 'drip', 'tap', 'toilet', 'light', 'bulb', 'socket', 'power', 'air con', 'aircon', 'air-con', 'too hot', 'too cold', 'heating', 'lift', 'elevator', 'door', 'window', 'blind', 'lock', '漏水', '水龙头', '厕所', '灯', '插座', '空调', '太热', '太冷', '电梯', '门', '窗', 'ceiling', 'water', 'wet floor', 'smell', 'pest', ' mice', 'rats', 'cockroach', 'aire acondicionado', 'gotea', 'climatisation', 'fuite', 'heizung', 'klimaanlage', 'ar condicionado', 'vazamento', 'エアコン', '水漏れ', 'الباب', 'مكسور', 'تكييف', 'दरवाज़ा'] },
  { team: 'facilities', category: 'Workplace services', words: ['desk', 'chair', 'parking', 'car park', 'cleaning', 'kitchen', 'coffee', 'locker', 'mail room', 'catering', 'bin', 'cabinet', 'spare key', 'key to the', '工位', '椅子', '停车', '保洁', '茶水间', '咖啡', '快递', '垃圾'] },
];

const EMERGENCY_WORDS = ['burning smell', 'flood', 'flooding', 'sparks', 'spark', 'electric shock', 'trapped', 'stuck in the lift', 'injured', 'injury', 'is hurt', 'are hurt', 'got hurt', 'bleeding', 'unconscious', 'collapsed', 'ambulance', 'broken wrist', 'broken arm', 'broken leg', 'pouring through', 'water pouring', 'pouring from',
  // Other languages (added after the held-out test in docs/CLAIMS.md, so not measured there):
  'swollen battery', 'battery swollen', 'battery is swelling', 'fumée', 'incendie', 'coincé dans', 'bloqué dans l', 'blessé', 'saigne', 'humo', 'incendio', 'fuego', 'atrapad', 'herido', 'sangr', 'eingeschlossen', 'verletzt', 'blutet', 'fumaça', 'incêndio', 'preso no elevador', 'ferido', '火事', '煙が', 'ガス漏れ', '閉じ込め', 'けが', '出血', 'حريق', 'دخان', 'غاز', 'محاصر', 'نزيف', 'आग', 'धुआं', 'गैस', 'फंस', 'खून', 'data breach', 'security incident', 'phishing', '煤气', '燃气', '着火', '冒烟', '烧焦', '火花', '漏电', '被困', '受伤', '数据泄露', '钓鱼邮件'];
// Short words matched as whole words ("gastos" is not gas); fire exits and drills are not fires.
const EMERGENCY_RE = [/\bgas\b/, /\bfire\b/, /\bsmoke\b/, /\bsmoking\b(?! area)/, /\brauch\b/, /\bfeuer\b/, /\bbrand\b/];
const NOT_EMERGENCY = /fire (exit|drill|door|alarm test|extinguisher|warden)s?|smoke (alarm|detector) (test|battery|beeping)/g;
const URGENT_WORDS = ['right now', ' now ', ' now.', 'in 10', 'minutes', 'starts in', "can't sign in", 'cant sign in', "can't get in", 'cant get in', 'card declined', 'declined at', 'lost my', 'stolen', 'expires', 'threatening', 'lawsuit', 'solicitor', 'wrong person', 'demo', '演示', '催','urgent', 'asap', 'today', 'tomorrow', 'tonight', 'this morning', 'client meeting', 'customer meeting', "can't work", 'cannot work', 'blocked', 'deadline', 'locked out', 'joins on monday', 'starts monday', 'first day', 'leak', 'lift', 'elevator', 'stuck', ' is down', 'went down', '急', '今天', '明天', '马上', '见客户', '没法工作', '截止', '下周一', '漏水', '电梯', '卡住'];

// A near deadline makes a request urgent: "at 2pm", "before Friday", "overdue", "下午3点".
const DEADLINE_PATTERNS = [
  /\b\d{1,2}(:\d{2})?\s?(am|pm)\b/,
  /\b(before|by|until)\s+(monday|tuesday|wednesday|thursday|friday|eod|end of day|noon)\b/,
  /\boverdue\b/,
  /\bboard meeting\b/,
  /(上午|下午|晚上)\s*[0-9一二三四五六七八九十]+\s*点/,
  /(周|星期)[一二三四五]前/,
];

export function detectLanguage(text = '') {
  const cjk = (text.match(/[一-鿿]/g) || []).length;
  return cjk >= 2 ? 'zh' : 'en';
}

export function extractLocation(text = '') {
  const patterns = [
    /\b(?:meeting|conference)\s+room\s*[a-z0-9]{1,4}\b/i,
    /\b(?:level|floor)\s*[0-9]{1,3}\b/i,
    /\b[0-9]{1,2}(?:st|nd|rd|th)\s+floor\b/i,
    /\b(?:room|desk|office)\s*#?\s*[0-9]{1,4}[a-z]?\b/i,
    /\b(?:flat|unit|apt|apartment|suite)\s*#?\s*[0-9]{1,4}[a-z]?\b/i,
    /[0-9一二三四五六七八九十]+\s*(?:楼|层|号楼|栋)/,
    /[0-9]{1,4}\s*(?:室|号会议室)/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[0].trim();
  }
  const places = ['kitchen', 'reception', 'lobby', 'car park', 'bathroom', 'toilet', 'boardroom', '茶水间', '前台', '大堂', '车库', '卫生间', '厕所'];
  const lower = text.toLowerCase();
  return places.find((r) => lower.includes(r)) || null;
}

function hasAny(lower, words) {
  return words.some((w) => lower.includes(w));
}

// Short Latin keywords ("nda", "vpn", "tap") only count as whole words (plural allowed):
// otherwise "Monday" contains "nda" and a new starter is sent to Legal.
const shortWord = (w) => /^[a-z0-9]{1,3}$/.test(w);
function hit(lower, w) {
  if (!shortWord(w)) return lower.includes(w);
  return new RegExp(`(^|[^a-z0-9])${w}s?([^a-z0-9]|$)`).test(lower);
}

function countHits(lower, words) {
  return words.reduce((n, w) => n + (hit(lower, w) ? 1 : 0), 0);
}

export function classifyByRules(text = '') {
  const lower = ` ${text.toLowerCase()} `;
  const language = detectLanguage(text);
  let best = null;
  for (const r of RULES) {
    const hits = countHits(lower, r.words) + (r.strong ? countHits(lower, r.strong) : 0);
    if (hits > 0 && (!best || hits > best.hits)) best = { ...r, hits };
  }
  const team = best ? best.team : 'general';
  const category = best ? best.category : 'General request';
  let urgency = 'routine';
  const safety = lower.replace(NOT_EMERGENCY, ' ');
  if (hasAny(safety, EMERGENCY_WORDS) || EMERGENCY_RE.some((re) => re.test(safety))) urgency = 'emergency';
  else if (hasAny(lower, URGENT_WORDS) || DEADLINE_PATTERNS.some((re) => re.test(lower))) urgency = 'urgent';
  return {
    isRequest: text.trim().length >= 3,
    team,
    category,
    urgency,
    location: extractLocation(text),
    language,
    summaryEn: text.trim().split('\n')[0].slice(0, 120),
    confidence: best ? Math.min(0.9, 0.5 + 0.1 * best.hits) : 0.3,
    reason: best ? `Matched ${TEAMS[team].label} keywords (${category.toLowerCase()}).` : 'No keyword matched; sent to the general queue.',
    source: 'rules',
  };
}

export const TRIAGE_SYSTEM_PROMPT = `You route employee requests inside a company's service desk.
An employee wrote one message, in any language. Decide:
- isRequest: true if they ask for something to be done, fixed, answered or checked; false only for empty messages, thanks or chit-chat
- team: one of ${Object.keys(TEAMS).join(', ')} (it = accounts, devices, network, software; hr = onboarding, pay, leave, policies; finance = expenses, purchasing, invoices; legal = contracts, compliance, privacy; facilities = building repairs, meeting rooms, desks, access badges, workplace services)
- category: a short label for the kind of request, for example "Accounts & access", "Onboarding & offboarding", "Expenses & reimbursements", "Contracts & NDAs", "Building repairs"
- urgency: emergency (risk to people, property or data right now: fire, smoke, gas, flooding, someone trapped or hurt, security breach), urgent (someone cannot work or a near deadline: today/tomorrow, client meeting, locked out, new starter arriving, active leak, lift stuck), routine (everything else)
- location: room / floor / site if mentioned, else null
- language: ISO 639-1 code of the message
- summaryEn: one short English line the assignee can act on (max 12 words)
- confidence: 0 to 1
- reason: one short English sentence explaining the team and urgency
Never give medical, safety or legal advice. Reply with JSON only, no prose.`;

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
  const team = TEAMS[obj.team] ? obj.team : 'general';
  const urgency = URGENCY.includes(obj.urgency) ? obj.urgency : 'routine';
  const confidence = Number.isFinite(Number(obj.confidence)) ? Math.max(0, Math.min(1, Number(obj.confidence))) : 0.5;
  return {
    isRequest: obj.isRequest !== false,
    team,
    category: obj.category ? String(obj.category).slice(0, 60) : 'General request',
    urgency,
    location: obj.location ? String(obj.location).slice(0, 80) : null,
    language: typeof obj.language === 'string' ? obj.language.slice(0, 5).toLowerCase() : 'en',
    summaryEn: obj.summaryEn ? String(obj.summaryEn).slice(0, 140) : '',
    confidence,
    reason: obj.reason ? String(obj.reason).slice(0, 240) : '',
    source: 'llm',
  };
}

// llmChat: async (systemPrompt, userText) => string | null (null = AI switched off)
export async function classify(text, llmChat) {
  const rules = classifyByRules(text);
  if (!llmChat) return rules;
  try {
    const raw = await llmChat(TRIAGE_SYSTEM_PROMPT, text);
    if (raw == null) return rules;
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
  } catch {
    return { ...rules, reason: `${rules.reason} (AI unavailable, used rules.)` };
  }
}

// Interpret the requester's reply when we asked "is it really done?".
const YES_WORDS = ['yes', 'yep', 'yeah', 'fixed', 'works', 'working', 'all good', 'good now', 'done', 'thank', 'resolved', 'sorted', 'perfect', 'received', 'got it', 'arrived', '好了', '修好了', '可以了', '没问题', '谢谢', '正常了', '好的', '收到了', '到了', '搞定'];
const NO_WORDS = ['no', 'not fixed', 'not yet', 'still', 'again', 'broken', "doesn't work", 'does not work', "isn't", 'not working', 'worse', 'came back', 'missing', 'wrong', "haven't", 'have not', '没好', '还是', '又', '没修好', '不行', '坏', '没用', '还不', '没收到', '还没', '不对', '少了'];

export function interpretReplyByRules(text = '') {
  const lower = ` ${text.toLowerCase().replace(/[!.,?！。，？]/g, ' ')} `;
  const no = NO_WORDS.some((w) => (w === 'no' ? /\sno\s/.test(lower) : lower.includes(w)));
  const yes = YES_WORDS.some((w) => lower.includes(w));
  if (no) return 'not_fixed'; // "no, still broken, thanks" -> not done wins
  if (yes) return 'fixed';
  return 'unclear';
}

export const REPLY_SYSTEM_PROMPT = `Someone handling a request said it was done, and we asked the person who asked for it whether it is really done.
Classify their reply as exactly one word: fixed (it is done / sorted), not_fixed (anything still wrong or missing), or unclear.
Reply with the single word only.`;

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
