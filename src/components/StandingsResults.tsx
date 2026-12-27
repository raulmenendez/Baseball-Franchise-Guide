import { ChevronLeft, ChevronRight, Play, PlayCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Franchise } from '../types';
import { myTeam, nickname, teamByAbbr } from '../league';
import { leagueGames, leagueKey, leagueResult } from '../leagueResults';
import { fixturesOn, gameDays, gamesOn, realLines, type Fixture, type RealGame } from '../realLeague';
import { OPENING_DAY, addDays, gameKey, longDate, monthName, weekdayInitial, type Schedule } from '../schedule';
import { t } from '../i18n';
import { mondayOf } from './SaveWeek';
import SyncPhotos from './SyncPhotos';
import TeamBadge from './TeamBadge';
import '../realGame.css';

/** Liga → Resultados: one day at a time, the games played and, further on, those still to play. */

type Rows = Record<string, [number, number]>;


/**
 * The whole week of the day shown, Monday to Sunday, with arrows to the weeks before and after. Days
 * with no games cannot be picked and days still to play are lighter. Shared by your save and the real league.
 */
function WeekStrip({ days, day, onPick, isPlayed }: {
  /** Days with games, oldest first */ days: string[]; day: string; onPick: (day: string) => void; isPlayed: (day: string) => boolean;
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
  const arrow = (step: 1 | -1) => {
    const to = target(step);
    const Icon = step < 0 ? ChevronLeft : ChevronRight;
    return <button type="button" className="arrow" disabled={!to} onClick={() => to && onPick(to)} aria-label={t(step < 0 ? 'Semana anterior' : 'Semana siguiente')}><Icon size={20} aria-hidden /></button>;
  };
  return (
    <div className="rwk">
      <div className="rwk-head">{arrow(-1)}<b>{monthName(Number(day.slice(5, 7)))} {day.slice(0, 4)}</b>{arrow(1)}</div>
      <div className="rwk-days">
        {week.map((d) => (
          <button key={d} type="button" disabled={!days.includes(d)} className={`${d === day ? 'on' : ''} ${isPlayed(d) ? '' : 'todo'}`} aria-pressed={d === day} aria-label={longDate(d)} onClick={() => onPick(d)}>
            <small>{weekdayInitial(d)}</small><b>{Number(d.slice(8))}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The day shown, what it has and the way back to where you came in. */
function DayHeading({ day, note, back }: { day: string; note: string; back?: { label: string; go: () => void } }) {
  return (
    <div className="st-dayhead">
      <div><b>{longDate(day)}</b><small>{note}</small></div>
      {back && <button className="st-link" onClick={back.go}>{back.label}</button>}
    </div>
  );
}

const nameOf = (f: Franchise, abbr: string) => { const tm = teamByAbbr(f, abbr); return tm ? nickname(tm) : abbr; };

/** A game still to play, with both teams side by side and their record. */
function FixtureCard({ franchise, g, mine, records }: { franchise: Franchise; g: Fixture; mine?: boolean; records?: Rows }) {
  const side = (abbr: string, right = false) => (
    <span className={`fx-side ${right ? 'right' : ''}`}>
      <TeamBadge team={teamByAbbr(franchise, abbr)} size="sm" />
      <span><b>{nameOf(franchise, abbr)}</b><small>{records?.[abbr] ? records[abbr].join('-') : ''}</small></span>
    </span>
  );
  return <div className={`rc ${mine ? 'mine' : ''}`}><div className="fx">{side(g.away)}<span className="fx-at">@</span>{side(g.home, true)}</div></div>;
}

/** Real games of a day: the results up to the day of your save and, from then on, the games still to play. */
export function RealResults({ franchise, schedule, today, lastDay, records, from, onOpen }: {
  franchise: Franchise; schedule: Schedule; /** Day your save is on */ today: string; /** Last day with results before it */ lastDay: string | null; records: Rows;
  /** Game you come back from: its day shows again */ from: RealGame | null; onOpen: (g: RealGame) => void;
}) {
  const me = myTeam(franchise)?.abbr;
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
      <WeekStrip days={days} day={day} onPick={setDay} isPlayed={(d) => d < today} />
      <DayHeading day={day} note={`${n === 1 ? t('1 partido') : t('{n} partidos', { n })}${past ? '' : ` · ${t('por jugar')}`}`}
        back={day !== home ? { label: lastDay ? t('Últimos resultados') : t('Volver a tu día'), go: () => setDay(home) } : undefined} />
      <div className="st-results">
        {results.map((g) => <ResultCard key={g.home + g.n} franchise={franchise} g={g} mine={isMine(g)} records={dayRecords} onOpen={() => onOpen(g)} />)}
        {pending.map((g) => <FixtureCard key={g.home + g.n} franchise={franchise} g={g} mine={isMine(g)} records={records} />)}
      </div>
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
  // Your result of the same game, when you noted it.
  let noted: [number, number] | null = null;
  let realWon = false;
  if (mine && me) {
    const key = gameKey({ date: g.date, rival: g.away === me.abbr ? g.home : g.away, away: g.away === me.abbr, runs: null, rivalRuns: null, n: g.n });
    noted = franchise.results?.[key] ?? null;
    realWon = g.away === me.abbr ? g.awayRuns > g.homeRuns : g.homeRuns > g.awayRuns;
  }
  const away = nameOf(franchise, g.away), home = nameOf(franchise, g.home);
  const awayWon = g.awayRuns > g.homeRuns;
  const team = (abbr: string) => (
    <span className="rs-team"><TeamBadge team={teamByAbbr(franchise, abbr)} size="sm" /><strong>{nameOf(franchise, abbr)}</strong><small>{records[abbr]?.join('-')}</small></span>
  );
  return (
    <div className={`rc opens ${mine ? 'mine' : ''}`}>
      <div className="rs">
        {team(g.away)}
        <b className={awayWon ? 'won' : ''}>{g.awayRuns}</b>
        <span className="rs-mid">{awayWon && <Play size={10} className="flip" aria-hidden />}<span>{t('Final')}</span>{!awayWon && <Play size={10} aria-hidden />}</span>
        <b className={awayWon ? '' : 'won'}>{g.homeRuns}</b>
        {team(g.home)}
      </div>
      <div className="rc-links">
        <a className="rc-hl" href={highlightsUrl(away, home, g.date)} target="_blank" rel="noopener noreferrer"><PlayCircle size={15} aria-hidden />{t('Resumen')}<span className="sr-only"> ({t('abre una búsqueda de vídeos en Google')})</span></a>
        <button type="button" onClick={onOpen}>{t('Ver partido')}<span className="sr-only">: {away} - {home}</span><ChevronRight size={15} aria-hidden /></button>
      </div>
      {noted && (
        <p className={`rc-mine ${(noted[0] > noted[1]) === realWon ? 'same' : ''}`}>
          {t('En tu partida: {r}', { r: `${noted[0] > noted[1] ? t('Victoria') : t('Derrota')} ${noted[0]}-${noted[1]}` })}
          {' · '}{(noted[0] > noted[1]) === realWon ? t('igual que en la realidad') : t('distinto a la realidad')}
        </p>
      )}
    </div>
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
