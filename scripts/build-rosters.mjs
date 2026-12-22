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
import { mkdirSync, writeFileSync } from 'node:fs';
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

const getJson = async (url, tries = 4) => {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; baseball-franchise-guide roster builder)' } });
    if (res.ok) return res.json();
    if (i >= tries) throw new Error(`${url} → ${res.status} ${(await res.text()).slice(0, 300)}`);
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
};

// 1) Every Live card of the game.
const cards = [];
const first = await getJson(`${GAME_API}&page=1`);
const pages = first.total_pages ?? 1;
cards.push(...(first.items ?? []));
for (let p = 2; p <= pages; p++) cards.push(...((await getJson(`${GAME_API}&page=${p}`)).items ?? []));
const live = cards.filter((c) => /live/i.test(String(c.series ?? '')));
console.log(`cards ${cards.length}, live ${live.length}, pages ${pages}`);
if (live[0]) console.log('sample', JSON.stringify(live[0]).slice(0, 1500));
if (live.length < 500) throw new Error('Too few Live cards: the API may have changed');

// 2) Who was on each active roster on the given day (first team vs minors).
const active = new Set();
for (const id of Object.keys(ABBR)) {
  try {
    const r = await getJson(`https://statsapi.mlb.com/api/v1/teams/${id}/roster?rosterType=active&date=${activeDate}`);
    for (const x of r.roster ?? []) active.add(norm(x.person?.fullName ?? ''));
  } catch (e) {
    console.warn('active roster', id, e.message);
  }
}
console.log(`active players on ${activeDate}: ${active.size}`);

function norm(s) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}
const num = (v) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const hand = (v) => (/^l/i.test(String(v ?? '')) ? 'L' : /^s/i.test(String(v ?? '')) ? 'S' : 'R');
const POS = { 'C': 'C', '1B': '1B', '2B': '2B', '3B': '3B', 'SS': 'SS', 'LF': 'LF', 'CF': 'CF', 'RF': 'RF', 'DH': 'DH', 'SP': 'SP', 'RP': 'RP', 'CP': 'CP' };
const pos = (v) => POS[String(v ?? '').trim().toUpperCase()] ?? null;

/** Order of the values in each player row (kept short: the file is downloaded by the app). */
const fields = [
  'name', 'pos', 'sec', 'age', 'ovr', 'bats', 'throws', 'mlb',
  'contactR', 'contactL', 'powerR', 'powerL', 'vision', 'discipline', 'clutch',
  'fielding', 'armStrength', 'armAccuracy', 'reaction', 'speed', 'stealing',
  'stamina', 'hPer9', 'kPer9', 'bbPer9', 'hrPer9', 'pitchingClutch', 'velocity', 'control', 'pitchBreak',
];

const teams = {};
const freeAgents = [];
let unknownTeam = 0;
const seen = new Set();
// Highest overall first, so a player with two Live cards keeps the current one.
for (const c of live.sort((a, b) => (num(b.ovr) ?? 0) - (num(a.ovr) ?? 0))) {
  const name = String(c.name ?? '').trim();
  const p = pos(c.display_position);
  if (!name || !p) continue;
  const key = norm(name);
  if (seen.has(key)) continue;
  seen.add(key);
  const abbr = NAME[c.team] ?? SHORT[c.team_short_name] ?? (ABBR_VALUES.has(c.team_short_name) ? c.team_short_name : null);
  const sec = String(c.display_secondary_positions ?? '').split(/[,/ ]+/).map(pos).filter((x) => x && x !== p);
  const row = [
    name, p, sec.join(','), num(c.age), num(c.ovr), hand(c.bat_hand), hand(c.throw_hand), active.size ? (active.has(key) ? 1 : 0) : 1,
    num(c.contact_right), num(c.contact_left), num(c.power_right), num(c.power_left), num(c.plate_vision), num(c.plate_discipline), num(c.batting_clutch),
    num(c.fielding_ability), num(c.arm_strength), num(c.arm_accuracy), num(c.reaction_time), num(c.speed), num(c.baserunning_ability),
    num(c.stamina), num(c.hits_per_bf), num(c.k_per_bf), num(c.bb_per_bf), num(c.hr_per_bf), num(c.pitching_clutch), num(c.pitch_velocity), num(c.pitch_control), num(c.pitch_movement),
  ];
  if (abbr) (teams[abbr] ??= []).push(row);
  else if (/free/i.test(String(c.team ?? ''))) freeAgents.push(row);
  else unknownTeam++;
}
console.log(`teams ${Object.keys(teams).length}, free agents ${freeAgents.length}, unknown team ${unknownTeam}`);
for (const [k, v] of Object.entries(teams)) console.log(k, v.length, 'first team', v.filter((r) => r[7]).length);
if (Object.keys(teams).length < 30) throw new Error('Some teams have no players');

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({
  season: 2026,
  source: 'Live roster of the game (public card API) + MLB Stats API active rosters',
  built: new Date().toISOString().slice(0, 10),
  activeDate,
  fields,
  teams,
  freeAgents,
}));
console.log('written', out);
