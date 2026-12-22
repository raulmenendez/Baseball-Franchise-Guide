import { Ic } from './Icon';
import { Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Franchise } from '../types';
import { myTeam, nickname, teamByAbbr, teamsOf } from '../league';
import { OPENING_DAY, gameKey, loadSchedule, longDate, type Schedule } from '../schedule';
import { byPct, gamesBehind, gamesOn, myPlaces, playoffPlaces, realLines, realPower, resultDays, type RealGame, type RealLine } from '../realLeague';
import TeamBadge from './TeamBadge';
import SyncPhotos from './SyncPhotos';
import { saveRows } from '../saveStandings';
import { t } from '../i18n';

type View = 'mine' | 'real' | 'power' | 'results';
type Mode = 'Liga Americana' | 'Liga Nacional' | 'div';
const VIEW_KEY = 'bfg-standings-view';
const VIEW_LABEL: Record<View, string> = { mine: 'Tu liga', real: 'Liga real', power: 'Power', results: 'Resultados' };

/** Standings like the basketball app: your league, the real league up to your day, a power ranking and the real results. */
export default function Standings({ franchise, onChange }: { franchise: Franchise; onChange: (f: Franchise) => void }) {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  useEffect(() => { loadSchedule().then(setSchedule); }, []);
  const me = myTeam(franchise);
  const teams = teamsOf(franchise);
  const day = franchise.currentDate ?? OPENING_DAY;
  const save = useMemo(() => (schedule && me ? saveRows(franchise, schedule[me.abbr] ?? []) : franchise.saveStandings?.rows), [franchise, schedule, me]);
  const hasSave = !!save && Object.keys(save).length > 0;
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) as View) || 'real');
  const pickView = (v: View) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ } };
  const [mode, setMode] = useState<Mode>(() => (me?.league as Mode) ?? 'Liga Americana');
  const lines = useMemo(() => (schedule ? realLines(schedule, day) : []), [schedule, day]);
  const views: View[] = hasSave ? ['mine', 'real', 'power', 'results'] : ['real', 'power', 'results'];
  const shown: View = views.includes(view) ? view : 'real';
  const lastDay = useMemo(() => {
    if (!schedule) return null;
    const days = resultDays(schedule).filter((d) => d < day);
    return days[days.length - 1] ?? null;
  }, [schedule, day]);

  const head = (
    <header className="pagehead hwhead st-head">
      <div>
        <small><Ic as={Trophy} />{t('Temporada')} 2026</small>
        <h1>{t('Clasificación')}</h1>
      </div>
      {schedule && <SyncPhotos franchise={franchise} schedule={schedule} onChange={onChange} compact />}
    </header>
  );
  if (!schedule) return <div className="hw">{head}<p className="muted">{t('Cargando calendario…')}</p></div>;

  const modeTabs = (
    <div className="st-modes" role="tablist">
      {(['Liga Americana', 'Liga Nacional', 'div'] as Mode[]).map((m) => (
        <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
          {m === 'div' ? t('Divisiones') : t(m)}
        </button>
      ))}
    </div>
  );

  // Rows of the shown table: real lines, or your league's W-L from the photo.
  const rowsFor = (abbrs: string[]): RealLine[] =>
    shown === 'mine'
      ? abbrs.filter((a) => save?.[a]).map((a) => ({ ...(lines.find((x) => x.abbr === a) ?? emptyLine(a)), w: save![a][0], l: save![a][1] }))
      : lines.filter((x) => abbrs.includes(x.abbr));
  const table = (abbrs: string[], league?: string) => {
    const rows = rowsFor(abbrs).sort(byPct);
    // Playoff places only when the whole league is there (a photo may show one division).
    const places = league && rows.length >= 15 ? playoffPlaces(rows, teams, league) : {};
    return <StandingsTable franchise={franchise} rows={rows} places={places} mine={shown === 'real' ? save : undefined} realToo={shown === 'mine' ? lines : undefined} />;
  };

  const leagues = ['Liga Americana', 'Liga Nacional'];
  const divisions = leagues.flatMap((lg) => [...new Set(teams.filter((x) => x.league === lg).map((x) => x.division))].map((d) => ({ lg, d })));

  return (
    <div className="hw standings-page">
      {head}
      <div className="st-views" role="tablist">
        {views.map((v) => (
          <button key={v} role="tab" aria-selected={shown === v} className={shown === v ? 'on' : ''} onClick={() => pickView(v)}>{t(VIEW_LABEL[v])}</button>
        ))}
      </div>

      {(shown === 'real' || shown === 'mine') && (
        <>
          {modeTabs}
          {shown === 'mine' && !hasSave && <p className="muted">{t('Lee una foto de la clasificación de tu partida para ver tu liga.')}</p>}
          {mode !== 'div' ? (
            <section className="st-card">{table(teams.filter((x) => x.league === mode).map((x) => x.abbr), mode)}</section>
          ) : (
            divisions.map(({ lg, d }) => (
              <section key={lg + d} className="st-card">
                <h2 className="st-div">{t(lg)} · {t(d)}</h2>
                {table(teams.filter((x) => x.league === lg && x.division === d).map((x) => x.abbr))}
              </section>
            ))
          )}
          {mode !== 'div' && shown === 'real' && <p className="st-note">{t('Div: líder de división · WC: comodín. Entran 6 por liga.')}</p>}
        </>
      )}

      {shown === 'power' && <section className="st-card"><PowerTable franchise={franchise} lines={lines} save={save} /></section>}
      {shown === 'results' && <section className="st-card"><Results franchise={franchise} schedule={schedule} initialDay={lastDay} /></section>}

      <p className="st-note">
        {lastDay ? t('Liga real hasta el {date}', { date: longDate(lastDay) }) : t('La temporada real aún no ha empezado en tu día.')}
        {' · '}{t('Fuente: MLB Stats API')}
      </p>
    </div>
  );
}

const emptyLine = (abbr: string): RealLine => ({ abbr, w: 0, l: 0, pct: 0, rs: 0, ra: 0, last10: { w: 0, l: 0 }, streak: '', home: { w: 0, l: 0 }, away: { w: 0, l: 0 } });
const streakText = (s: string) => (s ? `${s[0] === 'W' ? t('G') : t('P')}${s.slice(1)}` : '–');

function TeamCell({ franchise, abbr }: { franchise: Franchise; abbr: string }) {
  const tm = teamByAbbr(franchise, abbr);
  return <td className="st-team"><TeamBadge team={tm} size="sm" /><span>{tm ? nickname(tm) : abbr}</span></td>;
}

function StandingsTable({ franchise, rows, places, mine, realToo }: {
  franchise: Franchise; rows: RealLine[]; places: Record<string, 'div' | 'wc'>;
  /** Your league's W-L next to the real one. */ mine?: Record<string, [number, number]>;
  /** In your league's view: the real W-L next to yours. */ realToo?: RealLine[];
}) {
  const me = myTeam(franchise);
  const leader = rows[0];
  const showMine = !!mine && Object.keys(mine).length > 0;
  return (
    <table className="st-table">
      <thead>
        <tr>
          <th className="c">#</th><th className="l">{t('Equipo')}</th><th>{t('G-P')}</th><th className="wide">{t('Dif')}</th>
          <th title={t('Últimos 10')}>{t('Últ. 10')}</th><th className="wide">{t('Racha')}</th>
          {showMine && <th>{t('Tu liga')}</th>}
          {realToo && <th>{t('Real')}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const gb = leader ? gamesBehind(leader, r) : 0;
          const p = places[r.abbr];
          const real = realToo?.find((x) => x.abbr === r.abbr);
          return (
            <tr key={r.abbr} className={`${r.abbr === me?.abbr ? 'me' : ''} ${i > 0 && !p && places[rows[i - 1].abbr] ? 'cut' : ''}`}>
              <td className="c pl">{i + 1}</td>
              <TeamCell franchise={franchise} abbr={r.abbr} />
              <td className="b">{r.w}-{r.l}{p && <i className={`tag ${p}`}>{p === 'div' ? 'Div' : 'WC'}</i>}</td>
              <td className="wide">{gb ? gb.toFixed(1) : '–'}</td>
              <td>{r.last10.w}-{r.last10.l}</td>
              <td className="wide">{streakText(r.streak)}</td>
              {showMine && <td className="m">{mine![r.abbr] ? `${mine![r.abbr][0]}-${mine![r.abbr][1]}` : '–'}</td>}
              {realToo && <td className="m">{real ? `${real.w}-${real.l}` : '–'}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function PowerTable({ franchise, lines, save }: { franchise: Franchise; lines: RealLine[]; save?: Record<string, [number, number]> }) {
  const me = myTeam(franchise);
  const ranked = realPower(lines);
  const places = save ? myPlaces(save) : {};
  const showMine = Object.keys(places).length > 0;
  return (
    <>
      <table className="st-table">
        <thead>
          <tr>
            <th className="c">#</th><th className="l">{t('Real')}</th><th>{t('G-P')}</th>
            <th title={t('Carreras de diferencia por partido')}>{t('Dif. carr.')}</th><th className="wide">{t('Últ. 10')}</th>
            {showMine && <><th>{t('Tu liga')}</th><th>±</th></>}
          </tr>
        </thead>
        <tbody>
          {ranked.map((r, i) => {
            const my = places[r.abbr];
            const d = my ? i + 1 - my : 0;
            return (
              <tr key={r.abbr} className={r.abbr === me?.abbr ? 'me' : ''}>
                <td className="c pl">{i + 1}</td>
                <TeamCell franchise={franchise} abbr={r.abbr} />
                <td>{r.w}-{r.l}</td>
                <td className="b">{r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}{Math.abs(r.diff).toFixed(2)}</td>
                <td className="wide">{r.last10.w}-{r.last10.l}</td>
                {showMine && <><td className="m">{my ? `${my}º` : '–'}</td><td className={d > 0 ? 'up' : d < 0 ? 'down' : 'm'}>{!my ? '' : d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '='}</td></>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="st-note">
        {t('Ranking propio de la app: carreras de diferencia por partido más la forma de los últimos 10.')}{' '}
        {showMine ? t('«Tu liga»: puesto por porcentaje de victorias en tu clasificación.') : t('Lee una foto de la clasificación de tu partida para ver tu puesto junto a cada equipo.')}
      </p>
    </>
  );
}

function Results({ franchise, schedule, initialDay }: { franchise: Franchise; schedule: Schedule; initialDay: string | null }) {
  const me = myTeam(franchise);
  const days = useMemo(() => resultDays(schedule), [schedule]);
  const [day, setDay] = useState(initialDay);
  useEffect(() => setDay(initialDay), [initialDay]);
  const shown = day ?? null;
  if (!shown) return <p className="muted">{t('Aún no hay partidos reales jugados antes de tu día.')}</p>;
  const at = days.indexOf(shown);
  const isMine = (g: RealGame) => g.away === me?.abbr || g.home === me?.abbr;
  const games = gamesOn(schedule, shown).sort((a, b) => Number(isMine(b)) - Number(isMine(a)));
  return (
    <>
      <div className="st-daynav">
        <button disabled={at <= 0} onClick={() => setDay(days[at - 1])} aria-label={t('Día anterior')}>‹</button>
        <div><b>{longDate(shown)}</b><small>{t('{n} partidos', { n: games.length })}</small></div>
        <button disabled={at < 0 || at >= days.length - 1} onClick={() => setDay(days[at + 1])} aria-label={t('Día siguiente')}>›</button>
      </div>
      <div className="st-results">
        {games.map((g) => <ResultCard key={g.home + g.n} franchise={franchise} g={g} mine={isMine(g)} />)}
      </div>
    </>
  );
}

function ResultCard({ franchise, g, mine }: { franchise: Franchise; g: RealGame; mine: boolean }) {
  const me = myTeam(franchise);
  const name = (a: string) => { const tm = teamByAbbr(franchise, a); return tm ? nickname(tm) : a; };
  const side = (abbr: string, runs: number, won: boolean, home: boolean) => (
    <div className={`rc-side ${won ? 'won' : ''}`}>
      <TeamBadge team={teamByAbbr(franchise, abbr)} size="sm" />
      <span>{home && <i>@</i>}{name(abbr)}</span>
      <b>{runs}</b>
    </div>
  );
  // Your result of the same game, when you noted it.
  let noted: [number, number] | null = null;
  let realWon = false;
  if (mine && me) {
    const key = gameKey({ date: g.date, rival: g.away === me.abbr ? g.home : g.away, away: g.away === me.abbr, runs: null, rivalRuns: null, n: g.n });
    noted = franchise.results?.[key] ?? null;
    realWon = g.away === me.abbr ? g.awayRuns > g.homeRuns : g.homeRuns > g.awayRuns;
  }
  const q = encodeURIComponent(`${name(g.away)} vs ${name(g.home)} highlights ${g.date}`);
  return (
    <div className={`rc ${mine ? 'mine' : ''}`}>
      {side(g.away, g.awayRuns, g.awayRuns > g.homeRuns, false)}
      {side(g.home, g.homeRuns, g.homeRuns > g.awayRuns, true)}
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

