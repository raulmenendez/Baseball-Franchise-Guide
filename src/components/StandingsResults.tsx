import { useMemo, useState } from 'react';
import type { Franchise } from '../types';
import { myTeam, nickname, teamByAbbr } from '../league';
import { leagueGames, leagueKey, leagueResult } from '../leagueResults';
import { fixturesOn, gameDays, gamesOn, realLines, type Fixture, type RealGame } from '../realLeague';
import { OPENING_DAY, addDays, gameKey, longDate, monthName, weekdayInitial, type Schedule } from '../schedule';
import { useTableTeam } from '../tableTeam';
import { t } from '../i18n';
import { mondayOf } from './SaveWeek';
import { ResultTile, ResultsDay, ResultsGrid, ResultsWeek } from './ResultsArt';
import SyncPhotos from './SyncPhotos';
import TeamBadge from './TeamBadge';

/** Liga → Resultados: one day at a time, the games played and, further on, those still to play. */

type Rows = Record<string, [number, number]>;


/**
 * The whole week of the day shown, Monday to Sunday, with arrows to the weeks before and after. Days
 * with no games cannot be picked and days still to play are lighter. Shared by your save and the real league.
 */
function WeekStrip({ days, day, onPick, isPlayed, count }: {
  /** Days with games, oldest first */ days: string[]; day: string; onPick: (day: string) => void; isPlayed: (day: string) => boolean;
  /** How many games a day has */ count: (day: string) => number;
}) {
  const monday = mondayOf(day);
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  // The next week with games, on the day nearest to the same weekday.
  const target = (step: 1 | -1) => {
    const near = step > 0 ? days.find((d) => d > week[6]) : days.filter((d) => d < monday).pop();
    if (!near) return undefined;
    const there = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(near), i));
    const distance = (d: string) => Math.abs(there.indexOf(d) - week.indexOf(day));
    return there.filter((d) => days.includes(d)).sort((x, y) => distance(x) - distance(y))[0];
  };
  return (
    <ResultsWeek month={`${monthName(Number(day.slice(5, 7)))} ${day.slice(0, 4)}`} day={day} onPick={onPick} prev={target(-1)} next={target(1)}
      labels={{ prev: t('Semana anterior'), next: t('Semana siguiente') }}
      days={week.map((d) => {
        const n = count(d);
        return { id: d, letter: weekdayInitial(d), number: Number(d.slice(8)), label: longDate(d), note: n ? (n === 1 ? t('1 part.') : t('{n} part.', { n })) : undefined, off: !n, todo: !isPlayed(d) };
      })} />
  );
}

const nameOf = (f: Franchise, abbr: string) => { const tm = teamByAbbr(f, abbr); return tm ? nickname(tm) : abbr; };

/** Real games of a day: the results up to the day of your save and, from then on, the games still to play. */
export function RealResults({ franchise, schedule, today, lastDay, records, from, onOpen }: {
  franchise: Franchise; schedule: Schedule; /** Day your save is on */ today: string; /** Last day with results before it */ lastDay: string | null; records: Rows;
  /** Game you come back from: its day shows again */ from: RealGame | null; onOpen: (g: RealGame) => void;
}) {
  const me = myTeam(franchise)?.abbr;
  const team = useTableTeam(franchise);
  const days = useMemo(() => gameDays(schedule), [schedule]);
  const home = lastDay ?? days[0];
  // The day you pick holds until your save moves on.
  const [picked, setPicked] = useState({ home, day: from?.date ?? home });
  const day = picked.home === home ? picked.day : home;
  const setDay = (d: string) => setPicked({ home, day: d });
  const past = !!day && day < today;
  // W-L of each team after that day's games.
  const dayRecords = useMemo((): Rows => (past ? Object.fromEntries(realLines(schedule, addDays(day, 1)).map((r) => [r.abbr, [r.w, r.l]])) : {}), [schedule, day, past]);
  if (!day) return <p className="muted">{t('No hay partidos.')}</p>;
  const isMine = (g: Fixture) => g.away === me || g.home === me;
  const mineFirst = <T extends Fixture>(list: T[]) => list.sort((a, b) => Number(isMine(b)) - Number(isMine(a)));
  const results = past ? mineFirst(gamesOn(schedule, day)) : [];
  const pending = mineFirst(fixturesOn(schedule, day).filter((g) => !past || !g.played));
  const n = results.length + pending.length;
  return (
    <>
      <WeekStrip days={days} day={day} onPick={setDay} isPlayed={(d) => d < today} count={(d) => fixturesOn(schedule, d).length} />
      <ResultsDay title={longDate(day)} note={`${n === 1 ? t('1 partido') : t('{n} partidos', { n })}${past ? '' : ` · ${t('por jugar')}`}`}
        back={day !== home ? { label: lastDay ? t('Últimos resultados') : t('Volver a tu día'), go: () => setDay(home) } : undefined} />
      <ResultsGrid>
        {results.map((g) => <ResultCard key={g.home + g.n} franchise={franchise} g={g} mine={isMine(g)} records={dayRecords} onOpen={() => onOpen(g)} />)}
        {pending.map((g) => <ResultTile key={g.home + g.n} away={{ team: team(g.away), record: records[g.away]?.join('-') }} home={{ team: team(g.home), record: records[g.home]?.join('-') }} me={me} />)}
      </ResultsGrid>
    </>
  );
}

/** Google's Videos tab (udm=7) searching for the highlights of a real game, as in the basketball app. Only a link. */
export function highlightsUrl(away: string, home: string, day: string) {
  const date = new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  return `https://www.google.com/search?udm=7&q=${encodeURIComponent(`${away} at ${home} game highlights ${date}`)}`;
}

/** A real result: both teams facing each other with their W-L and the arrow towards the winner. The pitchers of the decision are on its page. */
function ResultCard({ franchise, g, mine, records, onOpen }: {
  franchise: Franchise; g: RealGame; mine: boolean; records: Rows; onOpen: () => void;
}) {
  const me = myTeam(franchise);
  const team = useTableTeam(franchise);
  // Your result of the same game, when you noted it.
  let noted: [number, number] | null = null;
  let realWon = false;
  if (mine && me) {
    const key = gameKey({ date: g.date, rival: g.away === me.abbr ? g.home : g.away, away: g.away === me.abbr, runs: null, rivalRuns: null, n: g.n });
    noted = franchise.results?.[key] ?? null;
    realWon = g.away === me.abbr ? g.awayRuns > g.homeRuns : g.homeRuns > g.awayRuns;
  }
  const same = !!noted && (noted[0] > noted[1]) === realWon;
  return (
    <ResultTile me={me?.abbr} status={t('Final')}
      away={{ team: team(g.away), record: records[g.away]?.join('-'), score: g.awayRuns }}
      home={{ team: team(g.home), record: records[g.home]?.join('-'), score: g.homeRuns }}
      note={noted ? { same, text: `${t('En tu partida: {r}', { r: `${noted[0] > noted[1] ? t('Victoria') : t('Derrota')} ${noted[0]}-${noted[1]}` })} · ${same ? t('igual que en la realidad') : t('distinto a la realidad')}` } : undefined}
      video={{ href: highlightsUrl(nameOf(franchise, g.away), nameOf(franchise, g.home), g.date), label: t('Resumen'), hint: t('abre una búsqueda de vídeos en Google') }}
      open={{ go: onOpen, label: t('Ver partido') }} />
  );
}

/**
 * The rest of the league on one day of your save, played or to play: the scores come from photos of «MLB Games». Your
 * game has its own card (Agenda).
 */
export function LeagueDay({ franchise, schedule, day, records, onChange, whenEmpty = null, photo = true }: {
  /** Button to read the photo; off where the page already has it */ photo?: boolean;
  /** Shown when nobody else plays */ whenEmpty?: React.ReactNode; franchise: Franchise; schedule: Schedule; /** Day on screen */ day: string; /** W-L of each team in your save */ records?: Rows; onChange: (f: Franchise) => void;
}) {
  const me = myTeam(franchise)?.abbr;
  const today = franchise.currentDate ?? OPENING_DAY;
  const read = leagueGames(franchise).filter((g) => g.date === day);
  const fixtures: Fixture[] = fixturesOn(schedule, day);
  const games = [...fixtures, ...read.filter((g) => !fixtures.some((x) => leagueKey(x) === leagueKey(g)))].filter((g) => g.away !== me && g.home !== me);
  if (!games.length) return whenEmpty;
  // Results of a day your save has not reached: most likely a photo whose day was misread.
  const removeDay = () => {
    if (!window.confirm(t('¿Quitar los resultados leídos de este día?'))) return;
    onChange({ ...franchise, leagueResults: Object.fromEntries(Object.entries(franchise.leagueResults ?? {}).filter(([k]) => !k.startsWith(day))) });
  };
  const unread = day <= today && games.some((g) => !leagueResult(franchise, g));
  return (
    <section className="ld" aria-label={t('La liga ese día')}>
      <div className="ld-head"><h2>{day === today ? t('La liga hoy') : t('La liga ese día')}</h2><small>{games.length === 1 ? t('1 partido') : t('{n} partidos', { n: games.length })}</small></div>
      <ul>
        {games.map((g) => {
          const r = leagueResult(franchise, g);
          return (
            <li key={leagueKey(g)}>
              {([g.away, g.home] as const).map((abbr, i) => (
                <span key={abbr} className={r ? (r[i as 0 | 1] > r[i ? 0 : 1] ? 'won' : 'lost') : ''}>
                  <TeamBadge team={teamByAbbr(franchise, abbr)} size="sm" /><b>{nameOf(franchise, abbr)}</b>
                  {r ? <em>{r[i as 0 | 1]}</em> : records?.[abbr] && <small>{records[abbr].join('-')}</small>}
                </span>
              ))}
              {g.n > 1 && <p>{t('2º partido')}</p>}
            </li>
          );
        })}
      </ul>
      {day > today && read.length > 0 && (
        <p className="st-note">{t('Tu partida aún no ha llegado a este día. Si la fecha se leyó mal en una foto, puedes quitar sus resultados.')} <button className="st-link" onClick={removeDay}>{t('Quitar resultados')}</button></p>
      )}
      {unread && (
        <div className="ld-photo">
          <p className="st-note">{t('Los marcadores de los demás equipos salen de una foto a «MLB Games».')}</p>
          {photo && <SyncPhotos franchise={franchise} schedule={schedule} onChange={onChange} compact />}
        </div>
      )}
    </section>
  );
}
