#!/usr/bin/env node
/**
 * Builds the real rosters of the 30 teams for the franchise mode of the game (2026 season), with
 * each player's overall and main ratings, into public/data/rosters-2026.json.
 *
 * Sources, both public:
 *  - The game's public card API (mlb26.theshow.com/apis/items.json, "Live" series): the players
 *    of the latest official Live roster, with team, positions, overall and ratings. A franchise
 *    started from the Live roster uses these players.
 *  - The MLB Stats API: which players were on each active (26-man) roster on a given day, to tell
 *    the first team from the minor leagues.
 *
 * It runs in GitHub Actions (.github/workflows/build-rosters.yml); the sandbox where the app is
 * built can't reach these hosts.
 *
 *   node scripts/build-rosters.mjs [out] [activeRosterDate]
 *
 * Output: { season, source, built, activeDate, fields, teams: { ABBR: [[...fields], ...] }, freeAgents: [[...fields]] }
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const out = process.argv[2] ?? 'public/data/rosters-2026.json';
const activeDate = process.argv[3] ?? '2026-09-27';
const GAME_API = 'https://mlb26.theshow.com/apis/items.json?type=mlb_card';

/** Stats API team id → abbreviation used in the app (src/league.ts). */
const ABBR = {
  108: 'LAA', 109: 'ARI', 110: 'BAL', 111: 'BOS', 112: 'CHC', 113: 'CIN', 114: 'CLE', 115: 'COL', 116: 'DET',
  117: 'HOU', 118: 'KC', 119: 'LAD', 120: 'WSH', 121: 'NYM', 133: 'ATH', 134: 'PIT', 135: 'SD', 136: 'SEA',
  137: 'SF', 138: 'STL', 139: 'TB', 140: 'TEX', 141: 'TOR', 142: 'MIN', 143: 'PHI', 144: 'ATL', 145: 'CWS',
  146: 'MIA', 147: 'NYY', 158: 'MIL',
};
/** Team names as the game writes them → app abbreviation. */
const NAME = {
  'Los Angeles Angels': 'LAA', 'Arizona Diamondbacks': 'ARI', 'Baltimore Orioles': 'BAL', 'Boston Red Sox': 'BOS',
  'Chicago Cubs': 'CHC', 'Cincinnati Reds': 'CIN', 'Cleveland Guardians': 'CLE', 'Colorado Rockies': 'COL',
  'Detroit Tigers': 'DET', 'Houston Astros': 'HOU', 'Kansas City Royals': 'KC', 'Los Angeles Dodgers': 'LAD',
  'Washington Nationals': 'WSH', 'New York Mets': 'NYM', 'Athletics': 'ATH', 'Oakland Athletics': 'ATH',
  'Pittsburgh Pirates': 'PIT', 'San Diego Padres': 'SD', 'Seattle Mariners': 'SEA', 'San Francisco Giants': 'SF',
  'St. Louis Cardinals': 'STL', 'Tampa Bay Rays': 'TB', 'Texas Rangers': 'TEX', 'Toronto Blue Jays': 'TOR',
  'Minnesota Twins': 'MIN', 'Philadelphia Phillies': 'PHI', 'Atlanta Braves': 'ATL', 'Chicago White Sox': 'CWS',
  'Miami Marlins': 'MIA', 'New York Yankees': 'NYY', 'Milwaukee Brewers': 'MIL',
};
const ABBR_VALUES = new Set(Object.values(ABBR));
const SHORT = { AZ: 'ARI', OAK: 'ATH', WAS: 'WSH', CHW: 'CWS', KCR: 'KC', SDP: 'SD', SFG: 'SF', TBR: 'TB' };

const getJson = async (url, tries = 3) => {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; baseball-franchise-guide roster builder)' } });
    if (res.ok) return res.json();
    if (i >= tries) throw new Error(`${url} → ${res.status} ${(await res.text()).slice(0, 300)}`);
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
};

function norm(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}
const num = (v) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const hand = (v) => (/^l/i.test(String(v ?? '')) ? 'L' : /^s/i.test(String(v ?? '')) ? 'S' : 'R');
const POS = { 'C': 'C', '1B': '1B', '2B': '2B', '3B': '3B', 'SS': 'SS', 'LF': 'LF', 'CF': 'CF', 'RF': 'RF', 'DH': 'DH', 'SP': 'SP', 'RP': 'RP', 'CP': 'CP' };
const pos = (v) => POS[String(v ?? '').trim().toUpperCase()] ?? null;

// 1) Each team's 40-man roster and who was on the active (26-man) roster on the given day.
const POS_FROM_API = { P: 'RP', TWP: 'DH', OF: 'CF', IF: '2B' };
const base = {}; // abbr → [{ name, pos, age, bats, throws, mlb }]
const active = new Set();
for (const [id, abbr] of Object.entries(ABBR)) {
  const hydrate = 'person(stats(type=[season],group=[pitching],season=2026))';
  const forty = await getJson(`https://statsapi.mlb.com/api/v1/teams/${id}/roster?rosterType=40Man&date=${activeDate}&hydrate=${encodeURIComponent(hydrate)}`);
  const act = await getJson(`https://statsapi.mlb.com/api/v1/teams/${id}/roster?rosterType=active&date=${activeDate}`);
  for (const x of act.roster ?? []) active.add(norm(x.person?.fullName ?? ''));
  base[abbr] = (forty.roster ?? []).map((x) => {
    const pp = x.person ?? {};
    let p = x.position?.abbreviation ?? pp.primaryPosition?.abbreviation ?? '';
    p = pos(p) ?? POS_FROM_API[p] ?? 'DH';
    if (p === 'RP') {
      const st = pp.stats?.[0]?.splits?.[0]?.stat;
      if (st && Number(st.gamesStarted ?? 0) >= 5 && Number(st.gamesStarted) * 2 >= Number(st.gamesPlayed ?? 0)) p = 'SP';
    }
    return { name: pp.fullName ?? '', pos: p, age: num(pp.currentAge), bats: hand(pp.batSide?.code), throws: hand(pp.pitchHand?.code) };
  }).filter((x) => x.name);
}
console.log(`40-man players ${Object.values(base).flat().length}, active on ${activeDate}: ${active.size}`);

// 2) Overall and ratings from the game's Live cards. The site can refuse automated requests
//    (it answers 403 to GitHub's servers); then the file keeps names, teams and positions only
//    and the ratings come from photos. Run the script from a home connection to include them.
const cards = [];
try {
  const first = await getJson(`${GAME_API}&page=1`, 1);
  const pages = first.total_pages ?? 1;
  cards.push(...(first.items ?? []));
  for (let p = 2; p <= pages; p++) cards.push(...((await getJson(`${GAME_API}&page=${p}`)).items ?? []));
} catch (e) {
  console.warn('Game card API not reachable, writing rosters without ratings:', e.message.slice(0, 120));
}
const live = cards.filter((c) => /live/i.test(String(c.series ?? '')));
if (!live.length && existsSync(out)) {
  try {
    if (JSON.parse(readFileSync(out, 'utf8')).ratings) {
      console.log('Keeping the existing file: it has the ratings and the game API could not be read now.');
      process.exit(0);
    }
  } catch { /* rebuild */ }
}
console.log(`cards ${cards.length}, live ${live.length}`);
if (live[0]) console.log('sample', JSON.stringify(live[0]).slice(0, 1500));

/** Order of the values in each player row (kept short: the file is downloaded by the app). */
const fields = [
  'name', 'pos', 'sec', 'age', 'ovr', 'bats', 'throws', 'mlb',
  'contactR', 'contactL', 'powerR', 'powerL', 'vision', 'discipline', 'clutch',
  'fielding', 'armStrength', 'armAccuracy', 'reaction', 'speed', 'stealing',
  'stamina', 'hPer9', 'kPer9', 'bbPer9', 'hrPer9', 'pitchingClutch', 'velocity', 'control', 'pitchBreak',
];

const teams = {};
const freeAgents = [];
const r0 = (v) => (num(v) ? num(v) : null);
const ratingsRow = (c) => c ? [
  r0(c.contact_right), r0(c.contact_left), r0(c.power_right), r0(c.power_left), r0(c.plate_vision), r0(c.plate_discipline), r0(c.batting_clutch),
  r0(c.fielding_ability), r0(c.arm_strength), r0(c.arm_accuracy), r0(c.reaction_time), r0(c.speed), r0(c.baserunning_ability),
  r0(c.stamina), r0(c.hits_per_bf), r0(c.k_per_bf), r0(c.bb_per_bf), r0(c.hr_per_bf), r0(c.pitching_clutch), r0(c.pitch_velocity), r0(c.pitch_control), r0(c.pitch_movement),
] : Array(22).fill(null);
const cardsByName = new Map();
for (const c of live.sort((a, b) => (num(b.ovr) ?? 0) - (num(a.ovr) ?? 0))) {
  const k = norm(String(c.name ?? ''));
  if (k && !cardsByName.has(k)) cardsByName.set(k, c);
}
const used = new Set();
const noTeam = new Set();
const cardTeam = (c) => (ABBR_VALUES.has(c.team_short_name) ? c.team_short_name : SHORT[c.team_short_name] ?? NAME[c.team] ?? null);
if (live.length) {
  // With the game's cards, the teams are the game's Live roster.
  for (const [k, c] of cardsByName) {
    const p = pos(c.display_position);
    if (!p) continue;
    const abbr = cardTeam(c);
    const sec = String(c.display_secondary_positions ?? '').split(/[,/ ]+/).map(pos).filter((x) => x && x !== p);
    const row = [String(c.name).trim(), p, sec.join(','), num(c.age), num(c.ovr), hand(c.bat_hand), hand(c.throw_hand), active.size ? (active.has(k) ? 1 : 0) : 1, ...ratingsRow(c)];
    used.add(k);
    if (abbr) (teams[abbr] ??= []).push(row);
    else if (/free|^fa$/i.test(String(c.team ?? '')) || /^FA$/i.test(String(c.team_short_name ?? ''))) freeAgents.push(row);
    else noTeam.add(`${c.team}/${c.team_short_name}`);
  }
}
// Players of a 40-man roster without a card (or every player, when the cards could not be read).
for (const [abbr, list] of Object.entries(base)) {
  for (const x of list) {
    const k = norm(x.name);
    if (used.has(k)) continue;
    used.add(k);
    (teams[abbr] ??= []).push([x.name, x.pos, '', x.age, null, x.bats, x.throws, active.has(k) ? 1 : 0, ...ratingsRow(null)]);
  }
}
console.log('cards without a known team', [...noTeam].slice(0, 20));
console.log(`teams ${Object.keys(teams).length}, free agents ${freeAgents.length}`);
for (const [k, v] of Object.entries(teams)) console.log(k, v.length, 'first team', v.filter((r) => r[7]).length);
if (Object.keys(teams).length < 30) throw new Error('Some teams have no players');

// With the game's cards the teams are the current Live roster (later signings included), so the
// first team is each club's 13 best pitchers and 13 best position players, as the game sets it.
if (live.length) {
  const isP = (r) => ['SP', 'RP', 'CP'].includes(r[1]);
  for (const rows of Object.values(teams)) {
    const best = (list) => new Set(list.sort((a, b) => (b[4] ?? 0) - (a[4] ?? 0)).slice(0, 13));
    const top = new Set([...best(rows.filter(isP)), ...best(rows.filter((r) => !isP(r)))]);
    for (const r of rows) r[7] = top.has(r) ? 1 : 0;
  }
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({
  season: 2026,
  source: live.length ? 'Live roster of the game (public card API) + MLB Stats API 40-man rosters' : 'MLB Stats API 40-man rosters (no ratings)',
  ratings: live.length > 0,
  built: new Date().toISOString().slice(0, 10),
  activeDate,
  fields,
  teams,
  freeAgents,
}));
console.log('written', out);
