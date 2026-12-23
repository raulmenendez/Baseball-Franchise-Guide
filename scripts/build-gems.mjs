#!/usr/bin/env node
/**
 * Finds the hidden gems of the real 2026 season into public/data/gems-2026.json: players the game
 * rated low on Opening Day (or did not have yet) who played like good ones, and the day it showed.
 *
 *   node scripts/build-gems.mjs [out]
 *
 * Sources, both public:
 *  - MLB Stats API: the numbers of every player from Opening Day to each scouting report (REPORTS).
 *  - The game's roster updates (mlb26.theshow.com/apis/roster_updates.json): his overall each week.
 *
 * `merit` is the overall his real season would deserve: players are ranked by performance among the
 * hitters, starters or relievers with enough playing time, and get the overall found at that same
 * place when those players are ranked by overall. Small samples are pulled towards the average.
 * A gem has to stand out in two reports in a row, so one hot week is not enough.
 *
 * The season is over, so this only needs running again if the criteria change. GitHub's servers are
 * refused by the game's site: run it from an allowed network (NODE_USE_ENV_PROXY=1 behind a proxy).
 */
import { readFileSync, writeFileSync } from 'node:fs';

const out = process.argv[2] ?? 'public/data/gems-2026.json';
const START = '2026-03-25';
const REPORTS = ['2026-04-26', '2026-05-10', '2026-05-24', '2026-06-07', '2026-06-21', '2026-07-05', '2026-07-19', '2026-08-02', '2026-08-16', '2026-08-30', '2026-09-13', '2026-09-27'];
/** Hidden: at most this overall at launch, or when the game added him. */
const HIDDEN = 75;
/** Playing like at least this overall… */
const GOOD = 79;
/** …and this much above what he was rated. */
const JUMP = 7;

const getJson = async (url, tries = 3) => {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; baseball-franchise-guide gem finder)' } });
    if (res.ok) return res.json();
    if (i >= tries) throw new Error(`${url} → ${res.status}`);
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
};
/** Same key as norm() in src/realLineups.ts */
const norm = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\b(jr|sr|ii|iii|iv)\b/g, ' ').replace(/\s+/g, ' ').trim();

// 1) Overall of each player through the season, from the game's roster updates.
const { roster_updates: updates } = await getJson('https://mlb26.theshow.com/apis/roster_updates.json');
const ranks = new Map(); // name → [{ d, ovr, old }], oldest first (old: null when he was added to the game)
const idsOf = new Map(); // name → cards, to leave out two players with the same name
for (const u of [...updates].sort((a, b) => a.id - b.id)) {
  const d = new Date(`${u.name} UTC`).toISOString().slice(0, 10);
  const x = await getJson(`https://mlb26.theshow.com/apis/roster_update.json?id=${u.id}`);
  const add = (c, old) => {
    const k = norm(c.name);
    ranks.set(k, [...(ranks.get(k) ?? []), { d, ovr: Number(c.current_rank), old }]);
    idsOf.set(k, (idsOf.get(k) ?? new Set()).add(c.obfuscated_id));
  };
  for (const c of x.newly_added ?? []) add(c, null);
  for (const c of x.attribute_changes ?? []) add(c, Number(c.old_rank));
}

const rosters = JSON.parse(readFileSync('public/data/rosters-2026.json', 'utf8'));
const F = Object.fromEntries(rosters.fields.map((f, i) => [f, i]));
const players = new Map();
const twice = new Set();
for (const r of [...Object.values(rosters.teams).flat(), ...rosters.freeAgents]) {
  const k = norm(r[F.name]);
  if (players.has(k)) twice.add(k);
  players.set(k, { name: r[F.name], pos: r[F.pos], ovr: r[F.ovr] });
}
/** Overall at launch, or null if the game did not have him; `first`: the first one it gave him. */
const launch = (k) => {
  const first = ranks.get(k)?.[0];
  if (!first) return { start: players.get(k).ovr, first: players.get(k).ovr };
  return first.old === null ? { start: null, first: first.ovr } : { start: first.old, first: first.old };
};
const ovrOn = (k, day) => {
  const before = (ranks.get(k) ?? []).filter((x) => x.d <= day).pop();
  return before ? before.ovr : launch(k).first;
};

// 2) Performance in each report, as an overall.
/** Runs a full season at each position is worth, defence included. */
const POSITION = { C: 10, SS: 7, CF: 3, '2B': 3, '3B': 2, LF: -6, RF: -6, '1B': -11, DH: -16 };
const n = (v) => Number(v) || 0;
const innings = (s) => n(s.outs) / 3;
const mean = (list, value, weight) => list.reduce((a, x) => a + value(x) * weight(x), 0) / list.reduce((a, x) => a + weight(x), 0);
const woba = (s) => {
  const single = n(s.hits) - n(s.doubles) - n(s.triples) - n(s.homeRuns);
  return (0.69 * n(s.baseOnBalls) + 0.72 * n(s.hitByPitch) + 0.88 * single + 1.25 * n(s.doubles) + 1.58 * n(s.triples) + 2.03 * n(s.homeRuns)) / n(s.plateAppearances);
};
const fip = (s) => (13 * n(s.homeRuns) + 3 * (n(s.baseOnBalls) + n(s.hitBatsmen)) - 2 * n(s.strikeOuts)) / innings(s);

function reportOf(hitting, pitching, share) {
  const groups = { H: [], SP: [], RP: [] };
  const known = (x) => { const k = norm(x.player.fullName); return players.has(k) && !twice.has(k) && (idsOf.get(k)?.size ?? 1) === 1 ? k : null; };
  const isPitcher = (k) => ['SP', 'RP', 'CP'].includes(players.get(k).pos);
  for (const x of hitting) {
    const k = known(x);
    if (k && !isPitcher(k) && n(x.stat.plateAppearances) >= Math.max(60, 320 * share)) groups.H.push({ k, s: x.stat });
  }
  for (const x of pitching) {
    const k = known(x);
    if (!k || !isPitcher(k)) continue;
    const starter = n(x.stat.gamesStarted) * 2 >= n(x.stat.gamesPlayed);
    if (innings(x.stat) >= (starter ? Math.max(24, 85 * share) : Math.max(11, 38 * share))) groups[starter ? 'SP' : 'RP'].push({ k, s: x.stat });
  }
  const lg = mean(groups.H, (x) => woba(x.s), (x) => n(x.s.plateAppearances));
  for (const x of groups.H) {
    const pa = n(x.s.plateAppearances);
    const bat = ((woba(x.s) - lg) / 1.22) * (pa / (pa + 180));
    const run = ((0.2 * n(x.s.stolenBases) - 0.42 * n(x.s.caughtStealing)) / pa);
    x.perf = (bat + run) * 600 + POSITION[players.get(x.k).pos];
  }
  for (const g of [groups.SP, groups.RP]) {
    const ip = (x) => innings(x.s);
    const era = mean(g, (x) => n(x.s.era), ip), f = mean(g, (x) => fip(x.s), ip);
    const prior = g === groups.SP ? 45 : 25;
    for (const x of g) x.perf = -(0.4 * (n(x.s.era) - era) + 0.6 * (fip(x.s) - f)) * (ip(x) / (ip(x) + prior));
  }
  const merit = new Map();
  for (const [group, g] of Object.entries(groups)) {
    const scale = g.map((x) => players.get(x.k).ovr).sort((a, b) => b - a);
    g.sort((a, b) => b.perf - a.perf).forEach((x, i) => merit.set(x.k, { merit: scale[i], group, s: x.s }));
  }
  return merit;
}

const stats = async (group, end) =>
  (await getJson(`https://statsapi.mlb.com/api/v1/stats?stats=byDateRange&group=${group}&season=2026&sportId=1&playerPool=ALL&limit=2000&startDate=${START}&endDate=${end}`)).stats?.[0]?.splits ?? [];
const reports = [];
for (let i = 0; i < REPORTS.length; i++) {
  const share = (Date.parse(REPORTS[i]) - Date.parse(START)) / (Date.parse(REPORTS.at(-1)) - Date.parse(START));
  const [h, p] = [await stats('hitting', REPORTS[i]), await stats('pitching', REPORTS[i])];
  if (!h.length || !p.length) throw new Error(`No stats for ${REPORTS[i]}`);
  reports.push(reportOf(h, p, share));
}

// 3) The gems, with a line for each report from the day they are found.
const line = ({ group, s }) => (group === 'H'
  ? [n(s.plateAppearances), s.avg, s.ops, n(s.homeRuns), n(s.stolenBases)]
  : [s.inningsPitched, s.era, s.whip, n(s.strikeOuts), n(s.saves)]);
const gems = [];
for (const [k, p] of players) {
  if (!p.ovr || twice.has(k)) continue;
  const { start, first } = launch(k);
  if (first > HIDDEN) continue;
  const stands = (r) => { const x = r?.get(k); return !!x && x.merit >= GOOD && x.merit - first >= JUMP; };
  const at = reports.findIndex((r, i) => i > 0 && stands(r) && stands(reports[i - 1]));
  if (at < 0) continue;
  let last = null;
  const log = reports.slice(at).flatMap((r, i) => {
    const x = r.get(k);
    if (!x) return []; // hurt or sent down: his last report stands
    const row = [at + i, x.merit, ovrOn(k, REPORTS[at + i]), x.group, ...line(x)];
    if (last && JSON.stringify(row.slice(1)) === JSON.stringify(last.slice(1))) return [];
    last = row;
    return [row];
  });
  gems.push({ n: p.name, start, first, log });
}
gems.sort((a, b) => a.log[0][0] - b.log[0][0] || b.log[0][1] - a.log[0][1]);
writeFileSync(out, JSON.stringify({ season: 2026, built: new Date().toISOString().slice(0, 10), reports: REPORTS, gems }));

for (const [i, d] of REPORTS.entries()) console.log(d, 'players', reports[i].size, 'new gems', gems.filter((g) => g.log[0][0] === i).length);
console.log(`gems ${gems.length}, names left out for being repeated ${twice.size}`);
if (process.env.DEBUG) for (const g of gems) console.log(REPORTS[g.log[0][0]], g.n, players.get(norm(g.n)).pos, `launch ${g.start} first ${g.first} now ${players.get(norm(g.n)).ovr}`, g.log.map((r) => r[1]).join('>'), g.log.at(-1).slice(3).join(' '));
