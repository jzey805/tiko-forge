// Contract checks: the same checks a legal team runs on every contract, written down once in Settings.
// Tiko's Rovo agent reads the contract against them and translates it, so the AI runs on the
// customer's own Rovo allowance (no Forge LLM). This file is pure: reading the text, the brief the
// agent gets, and parsing what the agent sends back.
import { unzipSync, strFromU8 } from 'fflate';

export const DEFAULT_CHECKS = [
  "Both parties' full legal names and addresses are stated, and match everywhere they appear",
  'Amounts, currency and payment terms are stated, and are the same everywhere they appear',
  'Start date, term, and any renewal or notice period are clear',
  'Governing law and where disputes are settled are stated',
  'There is a confidentiality clause',
  'Liability is capped, and any indemnity is limited',
  'Either side can end it, and the notice period is stated',
  'There is a signature block for each party, with name, title and date',
];

export const DEFAULT_LANGUAGES = ['English', 'Chinese'];

const CONTRACT_WORDS = /\b(contract|agreement|nda|msa|sow|statement of work|terms and conditions|addendum|amendment)\b|合同|协议|合約|契約|عقد|اتفاقية|contrato|vertrag|contrat/i;

export function looksLikeContract(text) {
  return CONTRACT_WORDS.test(String(text || ''));
}

// A .docx is a zip; the words are in word/document.xml.
export function docxToText(bytes) {
  const files = unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), { filter: (f) => f.name === 'word/document.xml' });
  const xml = files['word/document.xml'];
  if (!xml) return '';
  return strFromU8(xml)
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isReadableAttachment(a) {
  const n = (a.filename || '').toLowerCase();
  return n.endsWith('.txt') || n.endsWith('.md') || n.endsWith('.docx');
}

export const MAX_CHARS = 24000;

// What the Rovo agent is handed: the contract, the team's checks, and exactly what to send back.
export function checkBrief({ key, summary, contract, source, checks, languages }) {
  const list = (checks?.length ? checks : DEFAULT_CHECKS).map((c, i) => `${i + 1}. ${c}`).join('\n');
  const langs = (languages?.length ? languages : DEFAULT_LANGUAGES).join(' and ');
  const text = contract.length > MAX_CHARS ? `${contract.slice(0, MAX_CHARS)}\n[… cut at ${MAX_CHARS} characters]` : contract;
  return [
    `Contract on ${key}: "${summary}". Read from: ${source}.`,
    '',
    "Check it against the team's checks, one by one:",
    list,
    '',
    'For each check decide: ok (clearly met), warn (there but unclear, inconsistent or one-sided), or missing (not there). Quote the words you relied on, briefly.',
    `Then translate the whole contract into ${langs} (skip a language the contract is already in). Keep the line breaks: one line per heading, clause and signature line.`,
    'Then call save-contract-check with: issueKey; items, one line per check in order, written as "ok | <check> | <short note with quote>"; sourceLanguage; and one translation per language.',
    'You are not a lawyer and this is not legal advice: you are a first pass so the legal team does not start from zero. Say so in one line to the person.',
    '',
    '--- CONTRACT ---',
    text,
  ].join('\n');
}

const STATUS = { ok: 'ok', pass: 'ok', yes: 'ok', '✓': 'ok', warn: 'warn', warning: 'warn', unclear: 'warn', '⚠': 'warn', '⚠️': 'warn', missing: 'missing', fail: 'missing', no: 'missing', '✗': 'missing' };

// "ok | Governing law | 'laws of Singapore' (clause 12)" -> { status, check, note }
export function parseItems(raw, checks = DEFAULT_CHECKS) {
  const lines = String(raw || '').split(/\n|;(?=\s*(?:ok|warn|missing)\b)/i).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean);
  const items = [];
  for (const l of lines) {
    const parts = l.split(/\s*\|\s*/);
    let status = STATUS[(parts[0] || '').toLowerCase().replace(/[^a-z✓✗⚠️]/g, '')];
    if (status) {
      items.push({ status, check: (parts[1] || checks[items.length] || '').trim(), note: parts.slice(2).join(' | ').trim() });
      continue;
    }
    // Rovo sometimes rewrites the lines as "Warning: <check>. <note>" or "**OK** - <check>: <note>".
    const m = l.replace(/\*+/g, '').match(/^([a-z ✓✗⚠️]+?)\s*[:\-–—]\s*(.+)$/i);
    status = m && STATUS[m[1].toLowerCase().replace(/[^a-z✓✗⚠️]/g, '')];
    if (!status) continue;
    const rest = m[2].trim();
    const known = checks.find((c) => rest.toLowerCase().startsWith(c.toLowerCase()));
    const check = known || rest.split(/(?<=[.:])\s+/)[0].replace(/[.:]$/, '');
    const note = rest.slice(check.length).replace(/^[\s.:\-–—|]+/, '').trim();
    items.push({ status, check, note });
  }
  return items;
}

export function tally(items) {
  return {
    ok: items.filter((i) => i.status === 'ok').length,
    warn: items.filter((i) => i.status === 'warn').length,
    missing: items.filter((i) => i.status === 'missing').length,
  };
}

export const ICON = { ok: '✓', warn: '⚠', missing: '✗' };

export function internalReport({ items, sourceLanguage, languages }) {
  const t = tally(items);
  const head = `Tiko contract check (first pass by Rovo, not legal advice): ${t.ok} ok · ${t.warn} to look at · ${t.missing} missing.${sourceLanguage ? ` Written in ${sourceLanguage}.` : ''}${languages?.length ? ` Translations: ${languages.join(', ')} (in the Tiko panel).` : ''}`;
  return [head, ...items.map((i) => `${ICON[i.status]} ${i.check}${i.note ? ` — ${i.note}` : ''}`)].join('\n');
}
