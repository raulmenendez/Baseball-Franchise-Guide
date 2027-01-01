/**
 * The front page of the real league up to a day: the same stories as in your save, plus the ones that need the
 * result of every game (streaks, routs, big days of the bats, shutouts, series in a row and how each team does at home).
 */
import { lastSeries, seriesRun, splitSeries, won, type Result } from './gameSeries';
import { runs } from './gameStory';
import { MIN_GAMES } from './headline';
import { tx } from './i18n';
import { myTeam, teamsOf } from './league';
import { leagueStory, type Fact, type LeagueStory } from './leagueStory';
import { cityOf, decimal, nameOf, pair, pctOf, playedBy, wlo, word } from './newsWords';
import type { MyPlayoffs } from './myPlayoffs';
import type { Bracket } from './playoffs';
import { realLines, realPower } from './realLeague';
import { compareWithReal, type Snapshot } from './saveStandings';
import { OPENING_DAY, addDays, gameKey, realResult, shortDate, type Game, type Schedule } from './schedule';
import type { Franchise } from './types';

/** Wins or losses in a row that are news, and the same for series. */
const STREAK = 5;
const SERIES = 4;
/** Days a game is news. */
const RECENT = 7;
/** Runs of difference that make a rout, and runs that make a big day of the bats. */
const ROUT = 9;
const BATS = 13;
/** Shutouts in a week that are news. */
const SHUTOUTS = 2;
/** Games at home (or away) before how a team does there means something, and the win percentage that is news. */
const VENUE = 20;
const STRONG = 0.68;
/** Games every team needs before its run difference means something. */
const MARGIN = 20;
/** Points of the chart of places: with one for every week, a whole season does not fit on a phone. */
const POINTS = 8;

type Rows = Record<string, [number, number]>;
interface Done { game: Game; result: Result }

/** The real standings with the games played before a day. */
export const realRows = (s: Schedule, day: string): Rows => Object.fromEntries(realLines(s, day).map((r) => [r.abbr, [r.w, r.l]]));

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${decimal(Math.abs(n))}`;

/** `day`: its games and the later ones are not told. `mine`: the standings of your save, to compare your team. */
export function realStory(f: Franchise, s: Schedule, day: string, mine?: Rows): LeagueStory {
  const teams = teamsOf(f);
  const me = myTeam(f)?.abbr;
  const schedule: Schedule = Object.fromEntries(Object.entries(s).filter(([abbr]) => teams.some((x) => x.abbr === abbr)));
  const name = (abbr: string) => nameOf(f, abbr);
  const lines = realLines(schedule, day);
  const lineOf = Object.fromEntries(lines.map((r) => [r.abbr, r]));
  const done: Record<string, Done[]> = Object.fromEntries(Object.entries(schedule).map(([abbr, games]) => [abbr, games.flatMap((game) => {
    const result = game.date < day && realResult(game);
    return result ? [{ game, result }] : [];
  })]));
  const score = ([a, b]: Result) => pair(Math.max(a, b), Math.min(a, b));
  const margin = (x: Done) => x.result[0] - x.result[1];

  /* The best of the whole league, each told once ------------------------------------ */
  const all = Object.entries(done).flatMap(([abbr, list]) => list.map((x) => ({ abbr, ...x })));
  const recent = all.filter((x) => x.game.date >= addDays(day, -RECENT));
  const top = (list: typeof all, by: (x: Done) => number, least: number) => list.reduce<(typeof all)[number] | undefined>((best, x) => (by(x) >= least && (!best || by(x) > by(best)) ? x : best), undefined);
  const widest = Math.max(0, ...all.map(margin));
  const most = Math.max(0, ...all.map((x) => x.result[0]));
  // The first days any game is the widest or the highest.
  const settled = lines.length > 0 && lines.every((r) => playedBy(r) >= MIN_GAMES);
  const rout = top(recent, margin, ROUT);
  // The same game would make two headlines.
  const bats = top(recent.filter((x) => x.game !== rout?.game), (x) => x.result[0], BATS);
  const diffOf = (abbr: string) => { const r = lineOf[abbr]; return (r.rs - r.ra) / (r.w + r.l || 1); };
  const byDiff = lines.length > 0 && lines.every((r) => playedBy(r) >= MARGIN) ? [...lines].sort((a, b) => diffOf(b.abbr) - diffOf(a.abbr)) : [];

  const facts = (abbr: string): Fact[] => {
    const out: Fact[] = [];
    const list = done[abbr] ?? [];
    if (!list.length) return out;
    const x = name(abbr);
    const [run] = runs(list);
    if (run.n >= STREAK) {
      const stop = list[list.length - 1 - run.n];
      const end = stop && { day: shortDate(stop.game.date), y: name(stop.game.rival), score: score(stop.result) };
      out.push({
        kind: 'streak', up: run.won, score: 18 + 4 * run.n,
        titles: run.won ? [tx(`Nadie para a los ${x}`, `Nobody can stop the ${x}`), tx(`Los ${x} no saben perder`, `The ${x} cannot stop winning`)]
          : [tx(`Los ${x} no encuentran la victoria`, `The ${x} cannot find a win`), tx(`Los ${x}, en caída libre`, `The ${x} are in free fall`)],
        text: [
          run.won ? tx(`Llevan ${word(run.n)} victorias seguidas.`, `They have won ${word(run.n)} in a row.`) : tx(`Llevan ${word(run.n)} derrotas seguidas.`, `They have lost ${word(run.n)} in a row.`),
          end ? run.won ? tx(`Su última derrota fue el ${end.day}, ${end.score} ante los ${end.y}.`, `Their last defeat was on ${end.day}, ${end.score} against the ${end.y}.`) : tx(`Su última victoria fue el ${end.day}, ${end.score} ante los ${end.y}.`, `Their last win was on ${end.day}, ${end.score} against the ${end.y}.`)
            : run.won ? tx('Aún no han perdido esta temporada.', 'They have not lost yet this season.') : tx('Aún no han ganado esta temporada.', 'They have not won yet this season.'),
        ].join(' '),
      });
    }
    const season = schedule[abbr];
    const row = seriesRun(lastSeries(splitSeries(season, true).filter((y) => y.games[y.games.length - 1].date < day), realResult));
    if (row && row.n >= SERIES && row.outcome !== 'split') {
      const up = row.outcome === 'won';
      out.push({
        kind: 'series', up, score: 16 + 4 * row.n,
        titles: up ? [tx(`Los ${x} ganan serie tras serie`, `The ${x} win series after series`)] : [tx(`Los ${x} pierden serie tras serie`, `The ${x} lose series after series`)],
        text: up ? tx(`Han ganado sus ${word(row.n)} últimas series.`, `They have won their last ${word(row.n)} series.`) : tx(`Han perdido sus ${word(row.n)} últimas series.`, `They have lost their last ${word(row.n)} series.`),
      });
    }
    if (rout?.abbr === abbr) {
      const n = margin(rout), record = settled && n === widest;
      const [on, res] = [shortDate(rout.game.date), score(rout.result)];
      out.push({
        kind: 'rout', up: true, score: record ? 46 : 14 + 2 * n,
        titles: [tx(`Los ${x} arrollan a los ${name(rout.game.rival)}`, `The ${x} crush the ${name(rout.game.rival)}`)],
        text: record ? tx(`Ganaron ${res} el ${on}, la mayor paliza de la temporada en la liga.`, `They won ${res} on ${on}, the widest win of the season in the league.`) : tx(`Ganaron ${res} el ${on}, por ${word(n)} carreras.`, `They won ${res} on ${on}, by ${word(n)} runs.`),
      });
    }
    if (bats?.abbr === abbr) {
      const n = bats.result[0];
      const [on, y, res] = [shortDate(bats.game.date), name(bats.game.rival), score(bats.result)];
      const record = settled && n === most ? tx(' Nadie ha anotado más en un partido esta temporada.', ' Nobody has scored more in a game this season.') : '';
      out.push({
        kind: 'bats', up: true, score: 26 + 2 * (n - BATS) + (record ? 8 : 0),
        titles: [tx(`Los ${x} anotan ${n} carreras en un partido`, `The ${x} score ${n} runs in a game`)],
        text: (won(bats.result) ? tx(`Fue el ${on}, en su victoria ante los ${y} (${res}).`, `It was on ${on}, as they beat the ${y} ${res}.`) : tx(`Fue el ${on}, y aun así perdieron ${res} ante los ${y}.`, `It was on ${on}, and they still lost ${res} to the ${y}.`)) + record,
      });
    }
    const week = list.filter((y) => y.game.date >= addDays(day, -RECENT));
    const zeros = week.filter((y) => !y.result[1]).length;
    const blanks = week.filter((y) => !y.result[0]).length;
    if (zeros >= SHUTOUTS) out.push({
      kind: 'shutouts', up: true, score: 18 + 7 * zeros, titles: [tx(`Nadie les anota a los ${x}`, `Nobody scores on the ${x}`)],
      text: tx(`Han dejado a cero al rival en ${word(zeros)} de sus ${word(week.length)} últimos partidos.`, `They have shut out their rival in ${word(zeros)} of their last ${word(week.length)} games.`),
    });
    if (blanks >= SHUTOUTS) out.push({
      kind: 'shutouts', up: false, score: 18 + 7 * blanks, titles: [tx(`Los bates de los ${x} se apagan`, `The bats of the ${x} go quiet`)],
      text: tx(`Se han quedado a cero en ${word(blanks)} de sus ${word(week.length)} últimos partidos.`, `They have been shut out in ${word(blanks)} of their last ${word(week.length)} games.`),
    });
    for (const away of [false, true]) {
      const r = lineOf[abbr][away ? 'away' : 'home'];
      // At home only what goes well is news, and away only what goes badly.
      if (playedBy(r) < VENUE || (away ? 1 - pctOf(r) : pctOf(r)) < STRONG) continue;
      out.push({
        kind: 'venue', up: !away, score: 16 + Math.round(60 * Math.abs(pctOf(r) - 0.5)),
        titles: [away ? tx(`Los ${x} sufren lejos de casa`, `The ${x} struggle on the road`) : tx(`Casi nadie gana en casa de los ${x}`, `Hardly anyone wins at the home of the ${x}`)],
        text: away ? tx(`Fuera de casa llevan un ${wlo(r)}.`, `They are ${wlo(r)} on the road.`) : tx(`En ${cityOf(teams.find((y) => y.abbr === abbr), abbr)} llevan un ${wlo(r)}.`, `They are ${wlo(r)} at home.`),
      });
    }
    if (byDiff[0]?.abbr === abbr) out.push({
      kind: 'margin', up: true, score: 22, titles: [tx(`Nadie domina como los ${x}`, `Nobody dominates like the ${x}`)],
      text: tx(`Tienen la mejor diferencia de carreras de la liga: ${signed(diffOf(abbr))} por partido.`, `They have the best run difference in the league: ${signed(diffOf(abbr))} per game.`),
    });
    if (byDiff[byDiff.length - 1]?.abbr === abbr) out.push({
      kind: 'margin', up: false, score: 20, titles: [tx(`Los ${x} lo pasan mal`, `The ${x} are having a hard time`)],
      text: tx(`Tienen la peor diferencia de carreras de la liga: ${signed(diffOf(abbr))} por partido.`, `They have the worst run difference in the league: ${signed(diffOf(abbr))} per game.`),
    });
    return out;
  };

  // The real league as if you had read its standings every week.
  const before: Snapshot[] = [];
  for (let d = addDays(day, -7); d > OPENING_DAY; d = addDays(d, -7)) before.unshift({ date: d, rows: realRows(schedule, d) });
  const rows = realRows(schedule, day);
  const real: Franchise = {
    ...f, currentDate: day, saveStandings: { date: day, rows, before },
    results: Object.fromEntries((me ? done[me] ?? [] : []).map((x) => [gameKey(x.game), x.result])),
  };
  const page = leagueStory(real, schedule, rows, {}, {
    facts,
    ranking: (d) => realPower(realLines(schedule, d)).filter((r) => playedBy(r) > 0),
    why: (abbr) => {
      const r = lineOf[abbr], n = playedBy(r.last10);
      return tx(`${signed(diffOf(abbr))} carreras por partido, ${wlo(r.last10)} en ${n === 1 ? 'el último' : `los ${word(n)} últimos`}`, `${signed(diffOf(abbr))} runs per game, ${wlo(r.last10)} in the last ${n === 1 ? 'one' : word(n)}`);
    },
  });

  // After a handful of games the ranking jumps every day: its arrows would say nothing.
  if (page.young) {
    page.power = page.power.map(({ move: _, ...r }) => r);
    page.since = undefined;
  }
  page.tracks = page.tracks.map((x) => {
    const last = x.dates.length - 1;
    const step = Math.ceil(last / (POINTS - 1)) || 1;
    const some = <T,>(list: T[]) => list.filter((_, i) => (last - i) % step === 0);
    return { ...x, dates: some(x.dates), teams: x.teams.map((y) => ({ ...y, places: some(y.places), wl: some(y.wl), gb: some(y.gb) })) };
  });

  // Your team, next to the one of your save after the same games.
  const own = me ? mine?.[me] : undefined;
  const cmp = own && own[0] + own[1] > 0 ? compareWithReal(own, schedule[me!]) : null;
  if (page.mine && own && cmp && !cmp.partial && own[0] + own[1] <= playedBy(lineOf[me!])) {
    const n = Math.abs(cmp.diff), is = wlo({ w: own[0], l: own[1] });
    const wins = tx(n === 1 ? 'una victoria' : `${word(n)} victorias`, n === 1 ? 'one' : word(n));
    page.mine = { ...page.mine, text: `${page.mine.text} ${!n ? tx(`En tu partida van ${is}, igual que aquí con los mismos partidos.`, `In your save they are ${is}, the same as here after the same games.`)
      : tx(`En tu partida van ${is}: ${wins} ${cmp.diff > 0 ? 'más' : 'menos'} que aquí con los mismos partidos.`, `In your save they are ${is}: ${wins} ${cmp.diff > 0 ? 'more' : 'fewer'} ${n === 1 ? 'win' : 'wins'} than here after the same games.`)}` };
  }
  return page;
}

/** The real bracket for the page of the playoffs (see src/seriesStory.ts), which tells the series of everybody: none is yours. */
export const nobodysPlayoffs = (bracket: Bracket): MyPlayoffs => ({
  bracket, run: { stage: 'missed', league: 'A', path: [], score: [0, 0], feeders: [] },
  homeIn: () => [], games: [], spots: {}, results: {}, upcoming: [], recordOf: () => [0, 0],
});
