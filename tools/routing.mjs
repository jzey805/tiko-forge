// Routing accuracy of Tiko's keyword rules (the default; AI is off on a fresh install) on two
// labelled sets of 100 employee requests each, written by a separate writer who never saw the rules.
//   node tools/routing.mjs            summary
//   node tools/routing.mjs --misses   every miss, so you can judge them yourself
// Set 1 was used to improve the rules, so it is no longer blind. Set 2 is the held-out set:
// its first measurement is recorded in docs/CLAIMS.md and the rules were not tuned on its team misses.
import fs from 'node:fs';
import { classifyByRules } from '../src/lib/classify.js';
import { matchPlaybook, PLAYBOOKS } from '../src/lib/playbooks.js';

export function score(set) {
  const out = { n: set.length, rightTeam: 0, toDesk: 0, wrongTeam: 0, urgencyRight: 0, emergencies: 0, emergencyMissed: 0, falseEmergency: 0, misses: [] };
  for (const r of set) {
    const text = [r.summary, r.description].filter(Boolean).join('\n');
    const t = classifyByRules(text);
    const pb = matchPlaybook(text);
    const team = pb ? PLAYBOOKS[pb].owner : t.team;
    if (team === r.team) out.rightTeam += 1;
    else if (team === 'general') out.toDesk += 1;
    else out.wrongTeam += 1;
    if (team !== r.team) out.misses.push(`${r.team} → ${team === 'general' ? 'desk' : team}: ${r.summary}`);
    if (t.urgency === r.urgency) out.urgencyRight += 1;
    if (r.urgency === 'emergency') out.emergencies += 1;
    if (r.urgency === 'emergency' && t.urgency !== 'emergency') { out.emergencyMissed += 1; out.misses.push(`MISSED EMERGENCY: ${r.summary}`); }
    if (r.urgency !== 'emergency' && t.urgency === 'emergency') { out.falseEmergency += 1; out.misses.push(`marked emergency (${r.urgency}): ${r.summary}`); }
  }
  return out;
}

export const SETS = {
  'Set 1 (used to improve the rules)': 'test/fixtures/blind-requests.json',
  'Set 2 (held out)': 'test/fixtures/blind-requests-2.json',
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const showMisses = process.argv.includes('--misses');
  for (const [name, file] of Object.entries(SETS)) {
    const s = score(JSON.parse(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')));
    console.log(`\n${name}: ${s.rightTeam}/${s.n} right team · ${s.toDesk} to the desk for a person · ${s.wrongTeam} wrong team · urgency right ${s.urgencyRight}/${s.n} · emergencies caught ${s.emergencies - s.emergencyMissed}/${s.emergencies} · false emergencies ${s.falseEmergency}`);
    if (showMisses) for (const m of s.misses) console.log(`  ${m}`);
  }
}
