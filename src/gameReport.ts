/** The report of a game you noted, told from its result, its series and what your save knows: nothing is made up. */
import { lastSeries, needed, outcomeOf, splitSeries, tally, won, type DoneSeries, type GameSeries, type Result } from './gameSeries';
import { daysOff, lastOnes, meetings, meetingsLine, recordIn, runs, runsLine, seriesGames, type NewsInput, type SeriesGame } from './gameStory';
import { tx } from './i18n';
import { nickname } from './league';
import { isWhole, ownCalendar } from './mySchedule';
import { cap, cityOf, decimal, gapText, games as gamesWord, join, linesOfRows, nameOf, pair, pctOf, placeLine, placeOf, playedBy, wlo, word, type WL } from './newsWords';
import { progress, rowsAfter } from './progress';
import { gamesBehind, realLines } from './realLeague';
import { addDays, realResult, shortDate } from './schedule';

export interface ReportPart {
  title: string; text: string;
  /** The games of the series */ games?: SeriesGame[];
  /** Your last results, up to this game */ last?: Result[];
  /** Your last finished series */ series?: DoneSeries[];
  /** The next ones */ next?: GameSeries[];
}
export interface GameReport { lead: string; parts: ReportPart[] }

/** Games before which the season's averages and marks mean little. */
const ENOUGH = 10;
/** Next series it looks at. */
const NEXT = 4;
/** A longer wait between two series may be a month you have not uploaded. */
const MAX_WAIT = 6;

export function gameReport(x: NewsInput & { result: Result }): GameReport {
  const { f, game, result: r, me, rival, games, resultOf, teams } = x;
  const [mine, them] = [nickname(me), nameOf(f, game.rival)];
  const win = won(r);
  const gap = Math.abs(r[0] - r[1]);
  const own = ownCalendar(f);
  const whole = !own || isWhole(games);
  const at = games.indexOf(game);
  const [before, after] = [games.slice(0, at), games.slice(at + 1)];
  const latest = !after.some(resultOf);
  const list = splitSeries(games, whole);
  const s = list.find((y) => y.games.includes(game))!;
  const [i, n] = [s.games.indexOf(game), s.games.length];
  const upTo = s.games.slice(0, i + 1);
  const { w, l, known } = tally(upTo, resultOf);
  const left = n - 1 - i;
  const inSeries = n > 1 && s.sure && known;

  /* The opening: the result and what it does to the series. */
  const place = game.away ? tx(`en ${cityOf(rival, game.rival)}`, `in ${cityOf(rival, game.rival)}`) : tx('en casa', 'at home');
  const end = `(${pair(r[0], r[1])})`;
  const opening = win
    ? !r[1] ? tx(`Los ${mine} dejaron a cero a los ${them} ${place} ${end}`, `The ${mine} shut out the ${them} ${place} ${end}`)
      : gap >= 7 ? tx(`Los ${mine} arrollaron a los ${them} ${place} ${end}`, `The ${mine} routed the ${them} ${place} ${end}`)
      : gap === 1 ? tx(`Los ${mine} ganaron por una sola carrera a los ${them} ${place} ${end}`, `The ${mine} beat the ${them} by a single run ${place} ${end}`)
      : tx(`Los ${mine} ganaron a los ${them} ${place} ${end}`, `The ${mine} beat the ${them} ${place} ${end}`)
    : !r[0] ? tx(`Los ${mine} se quedaron a cero ante los ${them} ${place} ${end}`, `The ${mine} were shut out by the ${them} ${place} ${end}`)
      : gap >= 7 ? tx(`Los ${mine} salieron arrollados ante los ${them} ${place} ${end}`, `The ${mine} were routed by the ${them} ${place} ${end}`)
      : gap === 1 ? tx(`Los ${mine} perdieron por una sola carrera ante los ${them} ${place} ${end}`, `The ${mine} lost to the ${them} by a single run ${place} ${end}`)
      : tx(`Los ${mine} perdieron ante los ${them} ${place} ${end}`, `The ${mine} lost to the ${them} ${place} ${end}`);
  const need = needed(n);
  const score = pair(w, l);
  const rest = tx(left === 1 ? 'y queda un partido' : `y quedan ${word(left)}`, left === 1 ? 'with one game left' : `with ${word(left)} left`);
  const effect = !inSeries ? ''
    : !left ? { won: l ? tx(`y se llevan la serie por ${score}`, `and take the series ${score}`) : tx(`y barren la serie (${score})`, `and sweep the series (${score})`), lost: w ? tx(`y pierden la serie por ${score}`, `and drop the series ${score}`) : tx(`y se van barridos de la serie (${score})`, `and are swept (${score})`), split: tx(`y la serie acaba empatada ${score}`, `and the series ends level at ${score}`) }[outcomeOf({ w, l })]
    : w >= need ? w === need && win ? tx(`y ya tienen ganada la serie (${score}), ${rest}`, `and have already won the series (${score}), ${rest}`) : tx(`con la serie ya ganada (${score}), ${rest}`, `with the series already won (${score}), ${rest}`)
    : l >= need ? l === need && !win ? tx(`y se les escapa la serie (${score}), ${rest}`, `and the series is gone (${score}), ${rest}`) : tx(`con la serie ya perdida (${score}), ${rest}`, `with the series already lost (${score}), ${rest}`)
    : w === l ? tx(`y la serie queda empatada ${score}, ${rest}`, `and the series is tied ${score}, ${rest}`)
    : w > l ? tx(`y mandan ${score} en la serie, ${rest}`, `and lead the series ${score}, ${rest}`) : tx(`y van por detrás ${score} en la serie, ${rest}`, `and trail the series ${score}, ${rest}`);
  const lead = `${opening}${effect && ` ${effect}`}.`;

  /* The series. */
  const seriesText: string[] = [];
  if (n > 1) {
    if (known) seriesText.push(runsLine(upTo.map((g) => resultOf(g)!), mine, them));
    const next = s.games[i + 1];
    if (next && !resultOf(next)) {
      const p = x.pitchers(next);
      const when = next.date === game.date ? tx('El segundo del día', 'The second one of the day') : tx(`El siguiente, el ${shortDate(next.date)}`, `The next one, on ${shortDate(next.date)}`);
      seriesText.push(p ? tx(`${when}, enfrenta a ${p}.`, `${when}, is ${p}.`) : tx(`${when}, es otra vez ${place}.`, `${when}, is ${place} again.`));
    }
    const real = !own && !left && inSeries ? tally(s.games, realResult) : undefined;
    if (real?.known) {
      const same = outcomeOf(real) === outcomeOf({ w, l });
      const how = { won: tx('la ganaron', 'won it'), lost: tx('la perdieron', 'lost it'), split: tx('la empataron', 'split it') }[outcomeOf(real)];
      seriesText.push(tx(`En la vida real ${same ? 'también ' : ''}${how} (${pair(real.w, real.l)}).`, `In real life they ${same ? 'also ' : ''}${how} (${pair(real.w, real.l)}).`));
    }
  }
  const met = meetings(x, addDays(game.date, 1));
  if (!x.duelsTold && met && playedBy(met) > upTo.length) seriesText.push(meetingsLine(met, mine, them));
  const seriesTitle = !inSeries ? tx('La serie', 'The series')
    : left ? w >= need ? tx('Serie ganada antes de tiempo', 'The series is theirs with a game to spare') : tx(`La serie va ${score}`, `The series stands ${score}`)
    : !l ? tx('Barrida', 'A sweep') : !w ? tx('Barridos', 'Swept') : { won: tx(`Serie ganada, ${score}`, `Series won, ${score}`), lost: tx(`Serie perdida, ${score}`, `Series lost, ${score}`), split: tx(`Serie empatada, ${score}`, `Series split, ${score}`) }[outcomeOf({ w, l })];

  /* The runs, next to the season's until that day. */
  const prior = lastOnes(before, resultOf);
  const all = whole && prior.length === before.length;
  const text: string[] = [];
  let title = '';
  if (prior.length >= ENOUGH) {
    const [mean0, mean1] = ([0, 1] as const).map((k) => prior.reduce((sum, p) => sum + p.result[k], 0) / prior.length);
    const [own0, own1] = ([0, 1] as const).map((k) => prior.map((p) => p.result[k]));
    if (all && r[0] > Math.max(...own0)) { title = tx('Su mejor día con el bate', 'Their best day at the plate'); text.push(tx('Nunca habían anotado tantas carreras esta temporada.', 'They had not scored this many runs all season.')); }
    else if (all && r[1] > Math.max(...own1)) { title = tx('El día más duro para sus lanzadores', 'The toughest day for their pitchers'); text.push(tx('Nadie les había anotado tantas carreras esta temporada.', 'Nobody had scored this many runs on them all season.')); }
    if (!r[1] && all) {
      const zeros = prior.filter((p) => !p.result[1]).length + 1;
      title ||= tx('Los lanzadores mandaron', 'The pitchers ruled');
      text.push(zeros === 1 ? tx('Es la primera vez que dejan a cero a un rival esta temporada.', 'It is their first shutout of the season.') : tx(`Ya han dejado a cero a ${word(zeros).replace(/^una$/, 'un')} rivales esta temporada.`, `They have ${word(zeros)} shutouts this season.`));
    } else if (!r[0] && all) {
      const zeros = prior.filter((p) => !p.result[0]).length + 1;
      title ||= tx('Sin carreras', 'No runs');
      text.push(zeros === 1 ? tx('Es la primera vez que se quedan a cero esta temporada.', 'It is the first time they are shut out this season.') : tx(`Ya se han quedado a cero en ${gamesWord(zeros)} esta temporada.`, `They have been shut out ${zeros === 2 ? 'twice' : `${word(zeros)} times`} this season.`));
    }
    const [d0, d1] = [r[0] - mean0, r[1] - mean1];
    if (Math.abs(d0) >= 3) { title ||= d0 > 0 ? tx('Los bates respondieron', 'The bats came alive') : tx('Los bates, apagados', 'The bats went quiet'); text.push(r[0] ? tx(`Anotaron ${r[0]}; hasta ese día promediaban ${decimal(mean0)} por partido.`, `They scored ${r[0]}; until that day they averaged ${decimal(mean0)} a game.`) : tx(`Hasta ese día promediaban ${decimal(mean0)} carreras por partido.`, `Until that day they averaged ${decimal(mean0)} runs a game.`)); }
    if (Math.abs(d1) >= 3) { title ||= d1 > 0 ? tx('A los lanzadores les hicieron daño', 'The pitchers got hit') : tx('Buen día en el montículo', 'A good day on the mound'); text.push(r[1] ? tx(`Recibieron ${r[1]}; hasta ese día la media era de ${decimal(mean1)}.`, `They allowed ${r[1]}; until that day the average was ${decimal(mean1)}.`) : tx(`Hasta ese día recibían ${decimal(mean1)} carreras por partido.`, `Until that day they allowed ${decimal(mean1)} runs a game.`)); }
    const tight = recordIn(prior.filter((p) => Math.abs(p.result[0] - p.result[1]) === 1));
    if (gap === 1 && all && playedBy(tight) >= 3) {
      const now = { w: tight.w + Number(win), l: tight.l + Number(!win) };
      title ||= pctOf(now) >= 0.6 ? tx('Se les dan bien los finales apretados', 'They know how to win the close ones') : pctOf(now) <= 0.4 ? tx('Los finales apretados se les resisten', 'The close ones keep getting away') : tx('Otro final apretado', 'Another close finish');
      text.push(tx(`En los partidos decididos por una carrera llevan ${wlo(now)}.`, `They are ${wlo(now)} in one-run games.`));
    }
  }
  const real = own ? null : realResult(game);
  if (real) {
    const same = won(real) === win;
    title ||= same ? tx('Como en la vida real', 'Just like in real life') : tx('Al revés que en la vida real', 'The opposite of real life');
    text.push(tx(`En la vida real, los ${mine} ${same ? 'también ' : ''}${won(real) ? 'ganaron' : 'perdieron'} ese partido (${pair(real[0], real[1])}).`, `In real life the ${mine} ${same ? 'also ' : ''}${won(real) ? 'won' : 'lost'} that game (${pair(real[0], real[1])}).`));
  }

  /* Where it leaves them. */
  const leaves: string[] = [];
  const row = [...prior, { game, result: r }];
  const [run, was] = runs(row);
  if (run.n === 2 || run.n === 3) leaves.push(tx(`Los ${mine} suman ${word(run.n)} ${win ? 'victorias' : 'derrotas'} seguidas.`, `The ${mine} have ${win ? 'won' : 'lost'} ${word(run.n)} in a row.`));
  else if (run.n === 1 && was.n >= 3) leaves.push(win ? tx(`Los ${mine} cortan una racha de ${word(was.n)} derrotas.`, `The ${mine} end a ${word(was.n)}-game losing streak.`) : tx(`A los ${mine} se les acaba una racha de ${word(was.n)} victorias.`, `The ${mine} see a ${word(was.n)}-game winning streak end.`));
  // The standings are today's: they only go with your last game. For an earlier one, the ones you read when you had played no other since.
  const then = !latest && whole ? rowsAfter(f, me.abbr, at + 1) : undefined;
  const table = latest ? x.rows : then?.rows;
  const wl = table?.[me.abbr];
  const spot = table && placeOf(teams, me, linesOfRows(table));
  const moves = progress(f, teams, table, latest ? f.currentDate ?? addDays(game.date, 1) : then?.date ?? game.date);
  const climb = spot && moves.climb(me.abbr);
  const balance: WL | undefined = wl && wl[0] + wl[1] ? { w: wl[0], l: wl[1] } : all ? recordIn(row) : undefined;
  if (balance && playedBy(balance) > 1 && (!spot || climb)) leaves.push(tx(`Su balance queda en ${wlo(balance)}.`, `Their record is now ${wlo(balance)}.`));
  if (spot) leaves.push(climb ? climb.text : placeLine(f, spot));
  const other = table?.[game.rival];
  // When the line of its place does not already say it.
  if (spot && other && spot.other !== game.rival && rival?.league === me.league && rival.division === me.division) {
    const d = gamesBehind({ w: other[0], l: other[1] }, spot.wl);
    leaves.push(!d ? tx(`En la división están empatados con los ${them}.`, `They are level with the ${them} in the division.`) : d < 0 ? tx(`En la división sacan ${gapText(-d)} a los ${them}.`, `They are ${gapText(-d)} ahead of the ${them} in the division.`) : tx(`En la división tienen a los ${them} a ${gapText(d)}.`, `They are ${gapText(d)} behind the ${them} in the division.`));
  }
  const news = moves.playoffs(me.abbr) ?? moves.pace(me.abbr);
  if (news) leaves.push(news.text);
  const over = !left && inSeries;
  const closed = lastSeries(list.slice(0, list.indexOf(s) + Number(over)), resultOf);
  if (all && over && closed.length >= 3) {
    const count = (o: string) => closed.filter((y) => outcomeOf(y) === o).length;
    const [a, b, c] = [count('won'), count('lost'), count('split')];
    leaves.push(tx(`En la temporada llevan ${a === 1 ? 'una serie ganada' : `${a} series ganadas`}${c ? `, ${b === 1 ? 'una perdida' : `${b} perdidas`} y ${c === 1 ? 'una' : c} ${c === 1 ? 'empatada' : 'empatadas'}` : ` y ${b === 1 ? 'una perdida' : `${b} perdidas`}`}.`, `They have won ${a} series this season${c ? `, lost ${b} and split ${c}` : ` and lost ${b}`}.`));
  }

  /* What comes next, series by series. */
  const coming = nextSeries(x, list, s, latest ? x.rows : undefined, whole);

  return {
    lead,
    parts: [
      ...(n > 1 ? [{ title: seriesTitle, text: seriesText.filter(Boolean).join(' '), games: seriesGames(x, s) }] : []),
      { title: title || tx('El partido', 'The game'), text: text.join(' ') },
      {
        title: run.n >= 4 ? win ? tx(`${cap(word(run.n))} victorias seguidas`, `${cap(word(run.n))} wins in a row`) : tx(`${cap(word(run.n))} derrotas seguidas`, `${cap(word(run.n))} losses in a row`) : tx(`Cómo quedan los ${mine}`, `Where it leaves the ${mine}`),
        text: leaves.join(' '), ...(closed.length >= 2 ? { series: closed.slice(-5) } : { last: row.slice(-5).map((p) => p.result) }),
      },
      ...(coming ? [coming] : []),
    ].filter((p) => p.text || p.games || p.next),
  };
}

/** The series that come after this one: the next rival, the trips, the days off and the hardest one. */
function nextSeries(x: NewsInput, list: GameSeries[], s: GameSeries, rows: Record<string, [number, number]> | undefined, whole: boolean): ReportPart | undefined {
  const { f, game } = x;
  const all: GameSeries[] = [];
  for (const y of list.slice(list.indexOf(s) + 1)) {
    const from = (all[all.length - 1] ?? s).games.slice(-1)[0].date;
    if (!whole && y.games[0].date > addDays(from, MAX_WAIT)) break;
    all.push(y);
  }
  if (!all.length) return undefined;
  const nick = (y: GameSeries) => nameOf(f, y.rival);
  const total = (ys: GameSeries[]) => ys.reduce((n, y) => n + y.games.length, 0);
  const cities = (ys: GameSeries[]) => join([...new Set(ys.map((y) => cityOf(x.teams.find((z) => z.abbr === y.rival), y.rival)))]);
  /** Series in a row at home or away from one on. */
  const stretch = (from: number) => { let n = 1; while (all[from + n]?.away === all[from].away) n++; return { list: all.slice(from, from + n), open: !whole && from + n === all.length }; };
  const seriesWord = (n: number) => tx(n === 1 ? 'una serie' : `${word(n)} series`, `${word(n)} series`);
  const [first] = all;
  const now = stretch(0);
  const on = shortDate(first.games[0].date);
  const size = first.sure ? tx(first.games.length === 1 ? 'un partido' : `una serie de ${gamesWord(first.games.length)}`, first.games.length === 1 ? 'one game' : `a ${word(first.games.length)}-game series`) : tx('una serie', 'a series');
  const text: string[] = [first.away ? tx(`El ${on} empiezan ${size} en ${cityOf(x.teams.find((z) => z.abbr === first.rival), first.rival)}, contra los ${nick(first)}.`, `On ${on} they start ${size} in ${cityOf(x.teams.find((z) => z.abbr === first.rival), first.rival)} against the ${nick(first)}.`)
    : tx(`El ${on} reciben a los ${nick(first)} en ${size}.`, `On ${on} they host the ${nick(first)} for ${size}.`)];
  let title = first.away ? tx(`Lo que viene: ${nick(first)}, fuera`, `What comes next: at the ${nick(first)}`) : tx(`Lo que viene: ${nick(first)}, en casa`, `What comes next: ${nick(first)} at home`);
  const least = (open: boolean) => (open ? tx('al menos ', 'at least ') : '');
  if (now.list.length >= 2) {
    const count = tx(`${least(now.open)}${seriesWord(now.list.length)} y ${total(now.list)} partidos`, `${least(now.open)}${seriesWord(now.list.length)} and ${total(now.list)} games`);
    if (first.away) {
      title = s.away ? tx('La gira continúa', 'The road trip goes on') : tx('Toca hacer las maletas', 'Time to pack the bags');
      text.push(s.away ? tx(`A la gira le quedan ${count}, en ${cities(now.list)}.`, `The road trip has ${count} left, in ${cities(now.list)}.`) : tx(`Es una gira de ${count}, en ${cities(now.list)}.`, `It is a road trip of ${count}, in ${cities(now.list)}.`));
    } else {
      title = s.away ? tx('Vuelta a casa', 'Back home') : tx('Se quedan en casa', 'They stay at home');
      text.push(tx(`Tienen por delante ${count} en casa.`, `They have ${count} at home ahead.`));
    }
  } else if (all[1]?.away && !first.away) {
    const trip = stretch(1);
    if (trip.list.length >= 2) text.push(tx(`Después sale una gira de ${least(trip.open)}${seriesWord(trip.list.length)}, en ${cities(trip.list)}.`, `Then comes a road trip of ${least(trip.open)}${seriesWord(trip.list.length)}, in ${cities(trip.list)}.`));
  }
  const last = s.games[s.games.length - 1].date;
  if (whole) {
    const off = daysOff(x.games, last);
    if (off) text.push(tx(off === 1 ? `Antes descansan el ${shortDate(addDays(last, 1))}.` : `Antes tienen ${word(off).replace(/^una$/, 'un')} días de descanso.`, off === 1 ? `Before that they are off on ${shortDate(addDays(last, 1))}.` : `Before that they have ${word(off)} days off.`));
    else {
      let days = 0;
      while (x.games.some((g) => g.date === addDays(last, days + 1))) days++;
      if (days >= 9) text.push(tx(`No descansan hasta el ${shortDate(addDays(last, days + 1))}: ${days} días seguidos con partido.`, `They are not off until ${shortDate(addDays(last, days + 1))}: ${days} days in a row with a game.`));
    }
  }
  // The hardest one, by your standings or, in the first season, by the real ones.
  const next = all.slice(0, NEXT);
  const others = [...new Set(next.map((y) => y.rival))];
  const own = !!rows && others.every((a) => rows[a] && rows[a][0] + rows[a][1] > 0);
  const real = !own && !ownCalendar(f);
  const records: Record<string, WL> = own ? Object.fromEntries(others.map((a) => [a, { w: rows![a][0], l: rows![a][1] }])) : real ? Object.fromEntries(realLines(x.schedule, game.date).filter((y) => others.includes(y.abbr)).map((y) => [y.abbr, y])) : {};
  const best = others.filter((a) => records[a] && playedBy(records[a]) >= ENOUGH).sort((a, b) => pctOf(records[b]) - pctOf(records[a]))[0];
  if (best && others.length > 1 && pctOf(records[best]) >= 0.55) text.push(tx(`De estos rivales, los que mejor van${real ? ' en la vida real' : ''} son los ${nameOf(f, best)} (${wlo(records[best])}).`, `Of these rivals, the best${real ? ' in real life' : ' so far'} are the ${nameOf(f, best)} (${wlo(records[best])}).`));
  return { title, text: text.join(' '), next };
}
