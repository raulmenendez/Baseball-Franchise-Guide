#!/usr/bin/env node
/**
 * Builds the real moves of the 2026 season from the public MLB Stats API:
 *  - public/data/moves-2026.json: trades, free agent signings, waiver claims, releases and retirements
 *    from Opening Day to the day it runs (the winter after the season included).
 *  - public/data/draft-2026.json: every pick of the 2026 draft.
 *
 *   node scripts/build-moves.mjs [movesOut] [draftOut]
 *
 * Moves of the winter before the season are left out: every starting roster already has them.
 * It reads public/data/rosters-2026.json to keep the minor league signings of known players only.
 * The API hardly lists the retirements of big leaguers: those come from Wikipedia's page of the season.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const movesOut = process.argv[2] ?? 'public/data/moves-2026.json';
const draftOut = process.argv[3] ?? 'public/data/draft-2026.json';
const FROM = '2026-03-25';
// The list ends with the winter: from the spring of 2027 on, moves belong to the next season.
const LAST = '2027-03-24';
const today = new Date().toISOString().slice(0, 10);
const until = today < LAST ? today : LAST;

/** Stats API team id → abbreviation used in the app (src/league.ts). */
const ABBR = {
  108: 'LAA', 109: 'ARI', 110: 'BAL', 111: 'BOS', 112: 'CHC', 113: 'CIN', 114: 'CLE', 115: 'COL', 116: 'DET',
  117: 'HOU', 118: 'KC', 119: 'LAD', 120: 'WSH', 121: 'NYM', 133: 'ATH', 134: 'PIT', 135: 'SD', 136: 'SEA',
  137: 'SF', 138: 'STL', 139: 'TB', 140: 'TEX', 141: 'TOR', 142: 'MIN', 143: 'PHI', 144: 'ATL', 145: 'CWS',
  146: 'MIA', 147: 'NYY', 158: 'MIL',
};

const getJson = async (url, tries = 3) => {
  for (let i = 0; ; i++) {
    const res = await fetch(url);
    if (res.ok) return res.json();
    if (i >= tries) throw new Error(`${url} → ${res.status}`);
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
};
const norm = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\b(jr|sr|ii|iii|iv)\b/g, ' ').replace(/\s+/g, ' ').trim();

const rosters = JSON.parse(readFileSync('public/data/rosters-2026.json', 'utf8'));
const known = new Set([...Object.values(rosters.teams).flat(), ...rosters.freeAgents].map((r) => norm(r[0])));

/** What a trade includes besides players → code the app translates. */
const EXTRAS = [[/\bcash\b/i, 'cash'], [/player to be named later/i, 'ptbnl'], [/international bonus pool money/i, 'intl'], [/(future|other) considerations/i, 'other']];
const extrasIn = (s) => EXTRAS.filter(([re]) => re.test(s)).map(([, code]) => code);
/** "... signed free agent RHP Nick Pivetta." → RHP */
const posOf = (text, name) => text.slice(0, Math.max(0, text.indexOf(name))).trim().match(/\b(RHP|LHP|TWP|DH|OF|IF|C|1B|2B|3B|SS|LF|CF|RF)$/)?.[1] ?? '';

const all = (await getJson(`https://statsapi.mlb.com/api/v1/transactions?startDate=${FROM}&endDate=${until}&sportId=1`)).transactions ?? [];
const moves = [];

// Trades come as one row per player (and one per side that only gives cash or similar), with the same text.
const trades = new Map();
for (const x of all) {
  if (x.typeCode !== 'TR' || !ABBR[x.fromTeam?.id] || !ABBR[x.toTeam?.id]) continue;
  const k = `${x.date}|${x.description}`;
  trades.set(k, [...(trades.get(k) ?? []), x]);
}
for (const rows of trades.values()) {
  const text = rows[0].description;
  const legs = new Map();
  const leg = (abbr) => legs.get(abbr) ?? legs.set(abbr, { players: new Map(), extras: [] }).get(abbr);
  for (const x of rows) {
    leg(ABBR[x.fromTeam.id]);
    const to = leg(ABBR[x.toTeam.id]);
    if (x.person?.fullName) to.players.set(x.person.fullName, posOf(text, x.person.fullName));
  }
  // "A traded X and cash to B for Y and Player To Be Named Later." Later sentences can name the pool money or an earlier trade.
  const later = text.match(/player (?:to be )?named later (?:from|in) (?:the )?(.*?)\.?$/i)?.[1];
  const giver = Object.keys(ABBR).find((id) => rows.some((x) => String(x.fromTeam.id) === id && text.startsWith(x.fromTeam.name)));
  if (giver && legs.size === 2) {
    const a = ABBR[giver], b = [...legs.keys()].find((k) => k !== a);
    const at = text.indexOf(' for ');
    leg(b).extras = extrasIn(at < 0 || later ? '' : text.slice(0, at));
    leg(a).extras = extrasIn(at < 0 || later ? '' : text.slice(at));
  }
  moves.push({
    id: `t${Math.min(...rows.map((x) => x.id))}`, d: rows[0].date, k: 't',
    legs: [...legs].map(([team, l]) => [team, [...l.players], l.extras]),
    ...(later ? { later: 1 } : {}),
  });
}

// Signings, waiver claims, releases, and free agency (not listed in the app: it only tells where a player went next).
const seen = new Set();
for (const x of all) {
  const name = x.person?.fullName;
  const to = ABBR[x.toTeam?.id], from = ABBR[x.fromTeam?.id];
  if (!name || !to) continue;
  const text = x.description ?? '';
  const minor = /minor league/i.test(text);
  const isKnown = known.has(norm(name));
  const kind =
    x.typeCode === 'SFA' && (!minor || isKnown) ? 's'
      : x.typeCode === 'SGN' && isKnown && !minor ? 's'
        : x.typeCode === 'CLW' && from ? 'w'
          : x.typeCode === 'REL' ? 'r'
            : x.typeCode === 'DFA' && isKnown ? 'f'
              : null;
  if (!kind) continue;
  const key = `${kind}|${norm(name)}|${to}|${x.date}`;
  if (seen.has(key)) continue;
  seen.add(key);
  moves.push({
    id: `${kind}${x.id}`, d: x.date, k: kind, n: name, p: posOf(text, name),
    ...(kind === 'r' || kind === 'f' ? { from: to } : { to, ...(from ? { from } : {}) }),
    ...(minor && kind === 's' ? { minor: 1 } : {}),
  });
}

// Retirements of players of the rosters. Wikipedia: "*[[Kirby Yates]] &ndash; September 26<ref>…".
/** Reported (MLB Trade Rumors) and not in Wikipedia's list yet; its entry wins once it has one. */
const REPORTED = { 'Rob Refsnyder': '2026-12-11' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
async function retirements() {
  const res = await fetch('https://en.wikipedia.org/w/index.php?title=2026_Major_League_Baseball_season&action=raw', { headers: { 'User-Agent': 'franchise-guide-build/1.0' } });
  if (!res.ok) throw new Error(`Wikipedia → ${res.status}`);
  const section = (await res.text()).split(/^==\s*Retirements\s*==$/m)[1]?.split(/^==[^=]/m)[0] ?? '';
  const found = new Map(); // normalised name → { name, d, announced?, minor? }
  for (const line of section.split('\n')) {
    const who = line.match(/^\*\s*\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
    const text = line.replace(/<ref[\s\S]*$/, '');
    const day = text.match(new RegExp(`(${MONTHS.join('|')}) (\\d{1,2})(?:, (\\d{4}))?`));
    if (!who || !day) continue;
    const name = who[2] ?? who[1];
    const md = `${String(MONTHS.indexOf(day[1]) + 1).padStart(2, '0')}-${day[2].padStart(2, '0')}`;
    const said = `${day[3] ?? (md >= FROM.slice(5) ? 2026 : 2027)}-${md}`;
    // Announced earlier and played the season out: he leaves when his contract ends.
    const end = /end of the (\d{4} )?season/.test(text) && (moves.find((m) => m.k === 'f' && norm(m.n) === norm(name))?.d ?? '2026-10-29');
    found.set(norm(name), { name, d: end || said, ...(end ? { announced: said } : {}) });
  }
  if (found.size < 10) throw new Error(`Only ${found.size} retirements in Wikipedia`);
  for (const [name, d] of Object.entries(REPORTED)) if (!found.has(norm(name))) found.set(norm(name), { name, d });
  for (const x of all) {
    const k = norm(x.person?.fullName ?? '');
    if (x.typeCode === 'RET' && !found.has(k)) found.set(k, { name: x.person.fullName, d: x.date, id: x.person.id, minor: 1, club: x.toTeam?.id });
  }
  const out = [];
  for (const [k, r] of found) {
    if (!known.has(k) || r.d > until) continue;
    const id = r.id ?? (await getJson(`https://statsapi.mlb.com/api/v1/people/search?names=${encodeURIComponent(r.name)}`)).people
      ?.filter((p) => norm(p.fullName) === k && p.mlbDebutDate).sort((a, b) => b.mlbDebutDate.localeCompare(a.mlbDebutDate))[0]?.id;
    if (!id) { console.warn(`Retired, but not found in the API: ${r.name}`); continue; }
    const p = (await getJson(`https://statsapi.mlb.com/api/v1/people/${id}?hydrate=stats(group=[hitting,pitching],type=[yearByYear],sportId=1),awards`)).people[0];
    const years = (p.stats ?? []).flatMap((s) => s.splits).filter((s) => ABBR[s.team?.id]).sort((a, b) => a.season.localeCompare(b.season));
    const won = (...ids) => new Set((p.awards ?? []).filter((a) => ids.includes(a.id)).map((a) => a.season)).size;
    const club = r.club && (await getJson(`https://statsapi.mlb.com/api/v1/teams/${r.club}`)).teams[0];
    const from = ABBR[years.at(-1)?.team.id] ?? ABBR[club?.id] ?? ABBR[club?.parentOrgId];
    out.push({
      id: `x${id}`, d: r.d, k: 'x', n: r.name, p: p.primaryPosition?.abbreviation ?? '', ...(from ? { from } : {}),
      ...(r.announced ? { said: r.announced } : {}), ...(r.minor && !years.length ? { minor: 1 } : {}),
      // [seasons in the majors, first, last, All-Star games, MVPs, Cy Youngs, World Series]
      ...(years.length ? { career: [new Set(years.map((s) => s.season)).size, +years[0].season, +years.at(-1).season, won('ALAS', 'NLAS'), won('ALMVP', 'NLMVP'), won('ALCY', 'NLCY'), won('WSCHAMP')] } : {}),
    });
  }
  return out;
}
const before = existsSync('public/data/moves-2026.json') ? JSON.parse(readFileSync('public/data/moves-2026.json', 'utf8')).moves.filter((m) => m.k === 'x') : [];
moves.push(...await retirements().catch((e) => { console.warn(`Retirements kept as they were: ${e.message}`); return before; }));

moves.sort((a, b) => a.d.localeCompare(b.d) || a.id.localeCompare(b.id));
const count = (k) => moves.filter((m) => m.k === k).length;
if (!count('t') || !count('s')) throw new Error('No trades or no signings: the API answer is not what this script expects');
const json = (head, key, list) => `{${JSON.stringify(head).slice(1, -1)},"${key}":[\n${list.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`;
writeFileSync(movesOut, json({ season: 2026, source: 'MLB Stats API; retirements also from Wikipedia and MLB Trade Rumors', built: today, from: FROM }, 'moves', moves));
console.log(`trades ${count('t')}, signings ${count('s')}, waivers ${count('w')}, releases ${count('r')}, free agency ${count('f')}, retirements ${count('x')} → ${movesOut}`);

const rounds = (await getJson('https://statsapi.mlb.com/api/v1/draft/2026')).drafts?.rounds ?? [];
const fields = ['pick', 'round', 'team', 'name', 'pos', 'school', 'hs', 'age', 'rank', 'bonus'];
const picks = rounds.flatMap((r) => r.picks).filter((p) => p.person?.fullName && ABBR[p.team?.id]).map((p) => [
  p.pickNumber, p.pickRound, ABBR[p.team.id], p.person.fullName, p.person.primaryPosition?.abbreviation ?? '', p.school?.name ?? '',
  /^HS/i.test(p.school?.schoolClass ?? '') ? 1 : 0, p.person.currentAge ?? null, p.rank ?? null, Number(p.signingBonus) || null,
]);
if (picks.length < 300) throw new Error(`Only ${picks.length} draft picks`);
writeFileSync(draftOut, json({ season: 2026, source: 'MLB Stats API', built: today, fields }, 'picks', picks));
console.log(`draft picks ${picks.length} → ${draftOut}`);
