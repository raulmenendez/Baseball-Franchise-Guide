import { ChevronLeft, ChevronRight, Pencil } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Franchise } from '../types';
import { savedResult } from '../gameday';
import { myTeam, nickname, teamByAbbr } from '../league';
import { fixturesOn, gameDays, gamesOn, type Fixture, type RealGame } from '../realLeague';
import { gameKey, longDate, monthShort, realResult, weekday, type Game, type Schedule } from '../schedule';
import { t } from '../i18n';
import { Ic } from './Icon';
import ScoreSheet from './ScoreSheet';
import TeamBadge from './TeamBadge';

/** Clasificación → Resultados: one day at a time, the games played and, further on, those still to play. */

type Rows = Record<string, [number, number]>;

/**
 * Moves between days with games: five days around the one shown and an arrow at each side. Days
 * still to play are dashed; a dot marks your team's games.
 */
function DayStrip({ days, day, onPick, isMine, isPlayed }: {
  days: string[]; day: string; onPick: (day: string) => void; isMine?: (day: string) => boolean; isPlayed: (day: string) => boolean;
}) {
  const at = days.indexOf(day);
  const start = Math.max(0, Math.min(at - 2, days.length - 5));
  return (
    <div className="st-days">
      <button className="arrow" disabled={at <= 0} onClick={() => onPick(days[at - 1])} aria-label={t('Día anterior')}><ChevronLeft size={16} aria-hidden /></button>
      {days.slice(start, start + 5).map((d) => {
        const mine = !!isMine?.(d);
        return (
          <button key={d} className={`${d === day ? 'on' : ''} ${isPlayed(d) ? '' : 'todo'}`} aria-pressed={d === day}
            aria-label={`${longDate(d)}${mine ? ` · ${t('Tu equipo')}` : ''}`} onClick={() => onPick(d)}>
            <small>{weekday(d)}</small><b>{Number(d.slice(8))}</b><small>{monthShort(d)}</small>
            {mine && <i aria-hidden />}
          </button>
        );
      })}
      <button className="arrow" disabled={at < 0 || at >= days.length - 1} onClick={() => onPick(days[at + 1])} aria-label={t('Día siguiente')}><ChevronRight size={16} aria-hidden /></button>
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

function Side({ franchise, abbr, home, won, children }: { franchise: Franchise; abbr: string; home: boolean; won?: boolean; children?: React.ReactNode }) {
  return (
    <div className={`rc-side ${won ? 'won' : ''}`}>
      <TeamBadge team={teamByAbbr(franchise, abbr)} size="sm" />
      <span>{home && <i>@</i>}{nameOf(franchise, abbr)}</span>
      {children}
    </div>
  );
}

/** A game with no result: both teams with their W-L. */
function FixtureCard({ franchise, g, mine, records }: { franchise: Franchise; g: Fixture; mine?: boolean; records?: Rows }) {
  const wl = (abbr: string) => <small>{records?.[abbr] ? records[abbr].join('-') : ''}</small>;
  return (
    <div className={`rc ${mine ? 'mine' : ''}`}>
      <Side franchise={franchise} abbr={g.away} home={false}>{wl(g.away)}</Side>
      <Side franchise={franchise} abbr={g.home} home>{wl(g.home)}</Side>
    </div>
  );
}

/** Real games of a day: the results up to the day of your save and, from then on, the games still to play. */
export function RealResults({ franchise, schedule, today, lastDay, records }: {
  franchise: Franchise; schedule: Schedule; /** Day your save is on */ today: string; /** Last day with results before it */ lastDay: string | null; records: Rows;
}) {
  const me = myTeam(franchise)?.abbr;
  const days = useMemo(() => gameDays(schedule), [schedule]);
  const myDays = useMemo(() => new Set((me ? schedule[me] ?? [] : []).map((g) => g.date)), [schedule, me]);
  const home = lastDay ?? days[0];
  const [day, setDay] = useState(home);
  useEffect(() => setDay(home), [home]);
  if (!day) return <p className="muted">{t('No hay partidos.')}</p>;
  const isMine = (g: Fixture) => g.away === me || g.home === me;
  const mineFirst = <T extends Fixture>(list: T[]) => list.sort((a, b) => Number(isMine(b)) - Number(isMine(a)));
  const past = day < today;
  const results = past ? mineFirst(gamesOn(schedule, day)) : [];
  const pending = mineFirst(fixturesOn(schedule, day).filter((g) => !past || !g.played));
  const n = results.length + pending.length;
  return (
    <>
      <DayStrip days={days} day={day} onPick={setDay} isMine={(d) => myDays.has(d)} isPlayed={(d) => d < today} />
      <DayHeading day={day} note={`${n === 1 ? t('1 partido') : t('{n} partidos', { n })}${past ? '' : ` · ${t('por jugar')}`}`}
        back={day !== home ? { label: lastDay ? t('Últimos resultados') : t('Volver a tu día'), go: () => setDay(home) } : undefined} />
      <div className="st-results">
        {results.map((g) => <ResultCard key={g.home + g.n} franchise={franchise} g={g} mine={isMine(g)} />)}
        {pending.map((g) => <FixtureCard key={g.home + g.n} franchise={franchise} g={g} mine={isMine(g)} records={records} />)}
      </div>
    </>
  );
}

function ResultCard({ franchise, g, mine }: { franchise: Franchise; g: RealGame; mine: boolean }) {
  const me = myTeam(franchise);
  // Your result of the same game, when you noted it.
  let noted: [number, number] | null = null;
  let realWon = false;
  if (mine && me) {
    const key = gameKey({ date: g.date, rival: g.away === me.abbr ? g.home : g.away, away: g.away === me.abbr, runs: null, rivalRuns: null, n: g.n });
    noted = franchise.results?.[key] ?? null;
    realWon = g.away === me.abbr ? g.awayRuns > g.homeRuns : g.homeRuns > g.awayRuns;
  }
  const q = encodeURIComponent(`${nameOf(franchise, g.away)} vs ${nameOf(franchise, g.home)} highlights ${g.date}`);
  return (
    <div className={`rc ${mine ? 'mine' : ''}`}>
      <Side franchise={franchise} abbr={g.away} home={false} won={g.awayRuns > g.homeRuns}><b>{g.awayRuns}</b></Side>
      <Side franchise={franchise} abbr={g.home} home won={g.homeRuns > g.awayRuns}><b>{g.homeRuns}</b></Side>
      <a className="rc-hl" href={`https://www.youtube.com/results?search_query=${q}`} target="_blank" rel="noopener noreferrer">▶ {t('Resumen')}</a>
      {noted && (
        <p className={`rc-mine ${(noted[0] > noted[1]) === realWon ? 'same' : ''}`}>
          {t('En tu partida: {r}', { r: `${noted[0] > noted[1] ? t('Victoria') : t('Derrota')} ${noted[0]}-${noted[1]}` })}
          {' · '}{(noted[0] > noted[1]) === realWon ? t('igual que en la realidad') : t('distinto a la realidad')}
        </p>
      )}
    </div>
  );
}

/** The games of your save by day, played or to play, with the other games of that day. */
export function MyResults({ franchise, schedule, today, records, onChange }: {
  franchise: Franchise; schedule: Schedule; today: string; /** W-L of each team in your save */ records?: Rows; onChange: (f: Franchise) => void;
}) {
  const me = myTeam(franchise)?.abbr;
  const games = useMemo(() => (me ? schedule[me] ?? [] : []), [schedule, me]);
  const days = useMemo(() => [...new Set(games.map((g) => g.date))], [games]);
  // Where your save is: your last game up to its day.
  const home = useMemo(() => days.filter((d) => d <= today).pop() ?? days[0], [days, today]);
  const [day, setDay] = useState(home);
  useEffect(() => setDay(home), [home]);
  const [scoring, setScoring] = useState<Game | null>(null);
  if (!me) return <p className="muted">{t('Elige tu equipo para ver aquí sus partidos.')}</p>;
  if (!day) return <p className="muted">{t('No hay partidos.')}</p>;
  const own = games.filter((g) => g.date === day);
  const others = fixturesOn(schedule, day).filter((g) => g.away !== me && g.home !== me);
  const played = (d: string) => games.some((g) => g.date === d && savedResult(franchise, g));
  return (
    <>
      <DayStrip days={days} day={day} onPick={setDay} isPlayed={played} />
      <DayHeading day={day} note={`${own.length === 1 ? t('Tu partido') : t('Tus {n} partidos', { n: own.length })}${played(day) ? '' : ` · ${t('por jugar')}`}`}
        back={day !== home ? { label: t('Volver a tu día'), go: () => setDay(home) } : undefined} />
      <div className="st-own">
        {own.map((g) => <MyGame key={g.n} franchise={franchise} g={g} me={me} past={day < today} records={records} onScore={() => setScoring(g)} />)}
      </div>
      {others.length > 0 && (
        <>
          <h3 className="st-div">{t('Otros partidos ese día')}</h3>
          <div className="st-results">{others.map((g) => <FixtureCard key={g.home + g.n} franchise={franchise} g={g} records={records} />)}</div>
          <p className="st-note">{t('De los demás equipos solo se guarda el balance, así que sus partidos no llevan marcador.')}</p>
        </>
      )}
      {scoring && <ScoreSheet franchise={franchise} games={games} game={scoring} onChange={onChange} onClose={() => setScoring(null)} />}
    </>
  );
}

function MyGame({ franchise, g, me, past, records, onScore }: { franchise: Franchise; g: Game; me: string; past: boolean; records?: Rows; onScore: () => void }) {
  const saved = savedResult(franchise, g);
  // The real score shows once the game is behind you, or you have noted yours.
  const real = past || saved ? realResult(g) : null;
  const side = (abbr: string, home: boolean) => {
    const [a, b] = saved ? (abbr === me ? saved : [saved[1], saved[0]]) : [0, 0];
    return (
      <Side franchise={franchise} abbr={abbr} home={home} won={!!saved && a > b}>
        {saved ? <b>{a}</b> : <small>{records?.[abbr] ? records[abbr].join('-') : ''}</small>}
      </Side>
    );
  };
  return (
    <div className="rc mine">
      {side(g.away ? me : g.rival, false)}
      {side(g.away ? g.rival : me, true)}
      <div className="rc-foot">
        <span>{real && <>{t('En la realidad')}: {real[0] > real[1] ? t('Victoria') : t('Derrota')} {real[0]}-{real[1]}</>}</span>
        <button className="tool" onClick={onScore}><Ic as={Pencil} />{saved ? t('Editar') : t('Apuntar resultado')}</button>
      </div>
    </div>
  );
}
