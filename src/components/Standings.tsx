import { Ic } from './Icon';
import { ArrowDown, ArrowUp, BellRing, PenLine, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Franchise } from '../types';
import { myTeam, nickname, teamByAbbr, teamsOf, type LeagueTeam } from '../league';
import { OPENING_DAY, addDays, gameKey, loadSchedule, longDate, shortDate, type Schedule } from '../schedule';
import { byPct, gamesBehind, gamesOn, myPlaces, playoffPlaces, realLines, realPower, resultDays, weekGames, type RealGame, type RealLine } from '../realLeague';
import TeamBadge from './TeamBadge';
import SectionTabs from './SectionTabs';
import SyncPhotos from './SyncPhotos';
import StandingsEditor from './StandingsEditor';
import { compareWithReal, saveRows, type RealCompare } from '../saveStandings';
import { leaguePlaces, markRealSeen, newResults, placeChanges, readRealSeen } from '../realNews';
import { badgeText } from '../badges';
import { isFirstSeason } from '../season';
import { playoffsStart } from '../playoffs';
import { MyPlayoffs, RealPlayoffs } from './Playoffs';
import { t } from '../i18n';

type View = 'mine' | 'real' | 'power' | 'results' | 'week';
type Mode = 'Liga Americana' | 'Liga Nacional' | 'div' | 'playoffs';
const VIEW_KEY = 'bfg-standings-view';
const VIEW_LABEL: Record<View, string> = { mine: 'Tu liga', real: 'Liga real', power: 'Power', results: 'Resultados', week: 'Próximos' };
const VIEWS: View[] = ['mine', 'real', 'power', 'results', 'week'];

/** Chooses the tab that opens next time (from a notice, for example). */
export const showStandingsView = (v: View) => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ } };

const OPEN_BRACKET = 'bfg-open-bracket';
/** Your bracket is what the standings show next, also when they are already on screen (beside the agenda on a PC). */
export function showBracket() {
  showStandingsView('mine');
  window.dispatchEvent(new Event(OPEN_BRACKET));
}

/** Standings like the basketball app: your league (the simulated one), the real league up to your day,
 * a power ranking, the real results and the games of the coming week. */
export default function Standings({ franchise, onChange }: { franchise: Franchise; onChange: (f: Franchise) => void }) {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  useEffect(() => { loadSchedule(franchise.season).then(setSchedule); }, [franchise.season]);
  const me = myTeam(franchise);
  const teams = teamsOf(franchise);
  const day = franchise.currentDate ?? OPENING_DAY;
  const save = useMemo(() => (schedule && me ? saveRows(franchise, schedule[me.abbr] ?? []) : franchise.saveStandings?.rows), [franchise, schedule, me]);
  const [picked, setView] = useState<View>(() => {
    const v = localStorage.getItem(VIEW_KEY) as View | null;
    return v && VIEWS.includes(v) ? v : 'mine';
  });
  // From the second season on there is no real league to look at: only yours.
  const first = isFirstSeason(franchise);
  const view = first ? picked : 'mine';
  /** Editor open: every team, or just one. */
  const [editing, setEditing] = useState<{ only?: string } | null>(null);
  const pickView = (v: View) => { setView(v); showStandingsView(v); };
  // Opens on the bracket once your save is in the playoffs, else on your team's league.
  const [mode, setMode] = useState<Mode>(() => (day >= playoffsStart(franchise.season) ? 'playoffs' : (me?.league as Mode) ?? 'Liga Americana'));
  useEffect(() => {
    const open = () => { setView('mine'); setMode('playoffs'); };
    window.addEventListener(OPEN_BRACKET, open);
    return () => window.removeEventListener(OPEN_BRACKET, open);
  }, []);
  /** The bracket is on screen */
  const bracket = mode === 'playoffs' && (view === 'mine' || view === 'real');
  const lines = useMemo(() => (schedule ? realLines(schedule, day) : []), [schedule, day]);
  const lastDay = useMemo(() => {
    if (!schedule) return null;
    const days = resultDays(schedule).filter((d) => d < day);
    return days[days.length - 1] ?? null;
  }, [schedule, day]);

  // What is new since your last look: opening this screen marks it as seen (the cup's badge clears),
  // but the strip, the counter and the arrows stay for this visit.
  const [seenBefore] = useState(() => readRealSeen(franchise.id));
  const places = useMemo(() => (schedule ? leaguePlaces(franchise, schedule, day) : {}), [franchise.teams, schedule, day]);
  useEffect(() => { if (schedule) markRealSeen(franchise.id, { day, places }); }, [franchise.id, schedule, day, places]);
  const fresh = useMemo(() => (schedule ? newResults(schedule, day, seenBefore) : 0), [schedule, day, seenBefore]);
  const changes = useMemo(() => placeChanges(places, seenBefore), [places, seenBefore]);

  const head = (
    <header className="pagehead hwhead st-head">
      <div>
        <small><Ic as={Trophy} />{t('Temporada')} {franchise.season}</small>
        <h1>{t('Clasificación')}</h1>
      </div>
      {schedule && (
        <div className="st-tools">
          {save && <button className="tool" onClick={() => setEditing({})}><Ic as={PenLine} />{t('Editar')}</button>}
          <SyncPhotos franchise={franchise} schedule={schedule} onChange={onChange} compact />
        </div>
      )}
    </header>
  );
  if (!schedule) return <div className="hw">{head}<p className="muted">{t('Cargando calendario…')}</p></div>;

  const modeTabs = (
    <div className="st-modes" role="tablist">
      {(['Liga Americana', 'Liga Nacional', 'div', 'playoffs'] as Mode[]).map((m) => (
        <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
          {m === 'div' ? t('Divisiones') : m === 'playoffs' ? t('Playoffs') : t(m === 'Liga Americana' ? 'Americana' : 'Nacional')}
        </button>
      ))}
    </div>
  );

  const table = (abbrs: string[], league?: string) => {
    const rows = lines.filter((x) => abbrs.includes(x.abbr)).sort(byPct);
    return <StandingsTable franchise={franchise} rows={rows} places={league ? playoffPlaces(rows, teams, league) : {}} changes={league ? changes : {}} mine={save} />;
  };
  const leagues = ['Liga Americana', 'Liga Nacional'];
  const divisions = leagues.flatMap((lg) => [...new Set(teams.filter((x) => x.league === lg).map((x) => x.division))].map((d) => ({ lg, d })));

  return (
    <div className={`hw standings-page ${bracket ? 'po-wide' : ''}`}>
      {head}
      <NewsStrip franchise={franchise} fresh={fresh} changes={changes} onResults={() => pickView('results')}
        onStandings={() => { if (mode === 'div' || mode === 'playoffs') setMode((me?.league as Mode) ?? 'Liga Americana'); pickView('real'); }} />
      {first && <SectionTabs active={view}><div className="st-views" role="tablist">
        {VIEWS.map((v) => (
          <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => pickView(v)}>
            {t(VIEW_LABEL[v])}{v === 'results' && fresh > 0 && view !== 'results' && <span className="nbadge">{badgeText(fresh)}</span>}
          </button>
        ))}
      </div></SectionTabs>}

      {view === 'mine' && modeTabs}
      {view === 'mine' && mode === 'playoffs' && <MyPlayoffs franchise={franchise} rows={save} onChange={onChange} />}
      {view === 'mine' && mode !== 'playoffs' && (
        <MyLeague franchise={franchise} schedule={schedule} save={save} mode={mode} divisions={divisions} onEdit={(only) => setEditing({ only })} />
      )}
      {view === 'real' && (
        <>
          {modeTabs}
          {mode === 'playoffs' ? (
            <RealPlayoffs franchise={franchise} lines={lines} />
          ) : mode !== 'div' ? (
            <section className="st-card">{table(teams.filter((x) => x.league === mode).map((x) => x.abbr), mode)}</section>
          ) : (
            divisions.map(({ lg, d }) => (
              <section key={lg + d} className="st-card">
                <h2 className="st-div">{t(lg)} · {t(d)}</h2>
                {table(teams.filter((x) => x.league === lg && x.division === d).map((x) => x.abbr))}
              </section>
            ))
          )}
          {mode !== 'div' && mode !== 'playoffs' && <p className="st-note">{t('Div: líder de división · WC: comodín. Entran 6 por liga.')}</p>}
        </>
      )}

      {view === 'power' && <section className="st-card"><PowerTable franchise={franchise} lines={lines} save={save} /></section>}
      {view === 'results' && <section className="st-card"><Results franchise={franchise} schedule={schedule} initialDay={lastDay} /></section>}
      {view === 'week' && <section className="st-card"><Week franchise={franchise} schedule={schedule} from={day} lines={lines} save={save} /></section>}

      {first && !bracket && <p className="st-note">
        {lastDay ? t('Liga real hasta el {date}', { date: longDate(lastDay) }) : t('La temporada real aún no ha empezado en tu día.')}
        {' · '}{t('Fuente: MLB Stats API')}
      </p>}
      {editing && <StandingsEditor franchise={franchise} rows={save ?? {}} only={editing.only} onChange={onChange} onClose={() => setEditing(null)} />}
    </div>
  );
}

const pct3 = (w: number, l: number) => (l === 0 && w > 0 ? '1.000' : (w + l ? w / (w + l) : 0).toFixed(3).slice(1));

/** Your league, as the basketball app shows it: the W-L of your save next to the real team after the same games. */
function MyLeague({ franchise, schedule, save, mode, divisions, onEdit }: {
  franchise: Franchise; schedule: Schedule; save?: Record<string, [number, number]>; mode: Mode;
  divisions: { lg: string; d: string }[]; onEdit: (only?: string) => void;
}) {
  if (!save) {
    return (
      <section className="st-card st-empty">
        <h2>{t('Rellena la clasificación de tu partida con una foto')}</h2>
        <ol>
          <li>{t('En tu partida, abre la clasificación (Standings).')}</li>
          <li>{t('Haz una foto a la tele. Si no caben todos los equipos, haz una foto por cada división o liga.')}</li>
          <li>{t('Toca «Leer foto», elige las fotos y revisa lo leído antes de guardar.')}</li>
        </ol>
        <p>{t('La foto se lee en tu dispositivo y no se guarda ni se envía. Después, cada resultado que apuntes se suma solo.')}</p>
        <button className="tool" onClick={() => onEdit()}><Ic as={PenLine} />{t('Escribirla a mano')}</button>
      </section>
    );
  }
  const teams = teamsOf(franchise);
  const compared = teams.filter((x) => save[x.abbr]).map((x) => compareWithReal(save[x.abbr], schedule[x.abbr])).filter((c): c is RealCompare => !!c);
  const close = compared.filter((c) => Math.abs(c.diff) <= 5).length;
  const card = (list: LeagueTeam[], league?: string) => {
    const rows = list.filter((x) => save[x.abbr]).map((x) => ({ abbr: x.abbr, w: save[x.abbr][0], l: save[x.abbr][1], cmp: compareWithReal(save[x.abbr], schedule[x.abbr]) })).sort(byPct);
    const missing = list.filter((x) => !save[x.abbr]);
    // Playoff places only when the whole league is there (a photo may show one division).
    const places = league && !missing.length ? playoffPlaces(rows, teams, league) : {};
    return (
      <>
        {rows.length > 0 && <MyTable franchise={franchise} rows={rows} places={places} onEdit={onEdit} />}
        {missing.length > 0 && (
          <p className="st-missing">
            {rows.length ? t('Sin leer todavía: {teams}.', { teams: missing.map(nickname).join(', ') }) : t('Sin datos todavía: lee una foto de esta tabla.')}
          </p>
        )}
      </>
    );
  };
  const inDiv = ({ lg, d }: { lg: string; d: string }) => teams.filter((x) => x.league === lg && x.division === d);
  const hasData = (x: { lg: string; d: string }) => inDiv(x).some((y) => save[y.abbr]);
  const date = franchise.saveStandings?.date;
  return (
    <>
      {mode !== 'div' ? (
        <section className="st-card">{card(teams.filter((x) => x.league === mode), mode)}</section>
      ) : (
        // Divisions you have read come first.
        [...divisions].sort((x, y) => Number(hasData(y)) - Number(hasData(x))).map((x) => (
          <section key={x.lg + x.d} className="st-card">
            <h2 className="st-div">{t(x.lg)} · {t(x.d)}</h2>
            {card(inDiv(x))}
          </section>
        ))
      )}
      <p className="st-note">
        {mode !== 'div' && `${t('Div: líder de división · WC: comodín. Entran 6 por liga.')} `}
        {compared.length > 0 && `${compared.some((c) => c.partial)
          ? t('«Real»: el equipo real tras los mismos partidos; si lleva menos, el ± se ajusta a los tuyos.')
          : t('«Real»: el equipo real tras el mismo número de partidos. ±: victorias por encima o por debajo.')} `}
        {t('¿Algún dato mal? Toca el equipo para corregirlo.')}
      </p>
      {compared.length > 0 && (
        <section className="st-card st-alike">
          <div>
            <b>{t('Parecido con la realidad')}</b>
            <small>{t('{n} de {total} equipos a 5 victorias o menos de los reales', { n: close, total: compared.length })}</small>
          </div>
          <strong>{Math.round((close / compared.length) * 100)}%</strong>
        </section>
      )}
      <p className="st-note">
        {date && `${t('Actualizada el {date} de tu partida', { date: shortDate(date) })} · `}
        <button className="st-link" onClick={() => onEdit()}>{t('Editar a mano')}</button>
      </p>
    </>
  );
}

function MyTable({ franchise, rows, places, onEdit }: {
  franchise: Franchise; rows: { abbr: string; w: number; l: number; cmp: RealCompare | null }[]; places: Record<string, 'div' | 'wc'>; onEdit: (abbr: string) => void;
}) {
  const me = myTeam(franchise);
  const hasReal = rows.some((r) => r.cmp);
  return (
    <table className="st-table st-edit">
      <thead>
        <tr>
          <th className="c">#</th><th className="l">{t('Equipo')}</th><th>{t('G-P')}</th><th className="wide">{t('PCT')}</th><th>{t('Dif')}</th>
          {hasReal && <><th>{t('Real')}</th><th title={t('Victorias respecto al equipo real tras los mismos partidos')}>±</th></>}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const gb = gamesBehind(rows[0], r);
          const p = places[r.abbr];
          const d = r.cmp?.diff ?? 0;
          const tm = teamByAbbr(franchise, r.abbr);
          return (
            <tr key={r.abbr} className={`${r.abbr === me?.abbr ? 'me' : ''} ${i > 0 && !p && places[rows[i - 1].abbr] ? 'cut' : ''}`} onClick={() => onEdit(r.abbr)} title={t('Toca para corregir')}>
              <td className="c pl">{i + 1}</td>
              <td className="st-team"><TeamBadge team={tm} size="sm" /><button>{tm ? nickname(tm) : r.abbr}</button></td>
              <td className="b">{r.w}-{r.l}{p && <i className={`tag ${p}`}>{p === 'div' ? 'Div' : 'WC'}</i>}</td>
              <td className="wide">{pct3(r.w, r.l)}</td>
              <td>{gb ? gb.toFixed(1) : '–'}</td>
              {hasReal && (
                <>
                  <td className="m">{r.cmp ? `${r.cmp.real.w}-${r.cmp.real.l}` : '–'}</td>
                  <td className={d > 0 ? 'up' : d < 0 ? 'down' : 'm'}>{!r.cmp ? '' : d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '='}</td>
                </>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Games of the 7 days from your save's day, your team's first, with each team's W-L in your league (or the real one). */
function Week({ franchise, schedule, from, lines, save }: { franchise: Franchise; schedule: Schedule; from: string; lines: RealLine[]; save?: Record<string, [number, number]> }) {
  const me = myTeam(franchise);
  const games = useMemo(() => weekGames(schedule, from), [schedule, from]);
  const isMine = (g: { away: string; home: string }) => g.away === me?.abbr || g.home === me?.abbr;
  const mine = games.filter(isMine).length;
  const wl = (abbr: string) => {
    if (save) return save[abbr] ? `${save[abbr][0]}-${save[abbr][1]}` : '–';
    const r = lines.find((x) => x.abbr === abbr);
    return r ? `${r.w}-${r.l}` : '';
  };
  const side = (abbr: string, home: boolean) => {
    const tm = teamByAbbr(franchise, abbr);
    return <div className="rc-side"><TeamBadge team={tm} size="sm" /><span>{home && <i>@</i>}{tm ? nickname(tm) : abbr}</span><small>{wl(abbr)}</small></div>;
  };
  return (
    <>
      <div className="st-week">
        <b>{t('Próximos 7 días')} · {shortDate(from)} – {shortDate(addDays(from, 6))}</b>
        <small>{t('{n} partidos', { n: games.length })}{me && ` · ${t('{n} de tu equipo', { n: mine })}`} · {save ? t('balances de tu liga') : t('balances de la liga real')}</small>
      </div>
      {!games.length && <p className="muted">{t('No hay partidos en los próximos 7 días.')}</p>}
      {[...new Set(games.map((g) => g.date))].map((d) => (
        <div key={d}>
          <h3 className="st-div">{longDate(d)}</h3>
          <div className="st-results">
            {games.filter((g) => g.date === d).sort((a, b) => Number(isMine(b)) - Number(isMine(a))).map((g) => (
              <div key={g.home + g.n} className={`rc ${isMine(g) ? 'mine' : ''}`}>{side(g.away, false)}{side(g.home, true)}</div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

const streakText = (s: string) => (s ? `${s[0] === 'W' ? t('G') : t('P')}${s.slice(1)}` : '–');

/** «↑2» green / «↓1» red: places moved in the league since your last look. */
function PlaceTag({ move }: { move: number }) {
  const n = Math.abs(move);
  const label = t(move > 0 ? 'Sube {n} desde tu última visita' : 'Baja {n} desde tu última visita', { n });
  const Icon = move > 0 ? ArrowUp : ArrowDown;
  return <span className={`placetag ${move > 0 ? 'up' : 'down'}`} title={label}><Icon size={12} strokeWidth={3} aria-hidden />{n}<span className="sr-only"> {label}</span></span>;
}

/** What changed in the real league since your last look at this screen: new results and teams that moved in their league. */
function NewsStrip({ franchise, fresh, changes, onResults, onStandings }: {
  franchise: Franchise; fresh: number; changes: Record<string, number>; onResults: () => void; onStandings: () => void;
}) {
  const me = myTeam(franchise)?.abbr;
  const moved = Object.entries(changes).sort(([a, x], [b, y]) => Number(b === me) - Number(a === me) || Math.abs(y) - Math.abs(x) || y - x);
  if (!fresh && !moved.length) return null;
  return (
    <section className="st-news">
      <BellRing size={16} aria-hidden />
      <div>
        <b>{t('La liga real desde tu última visita')}</b>
        <p>{[
          fresh && (fresh === 1 ? t('1 resultado nuevo') : t('{n} resultados nuevos', { n: fresh })),
          moved.length && (moved.length === 1 ? t('1 equipo cambia de puesto') : t('{n} equipos cambian de puesto', { n: moved.length })),
        ].filter(Boolean).join(' · ')}</p>
        {moved.length > 0 && (
          <ul>
            {moved.slice(0, 6).map(([abbr, move]) => {
              const tm = teamByAbbr(franchise, abbr);
              return <li key={abbr} className={abbr === me ? 'me' : ''}><TeamBadge team={tm} size="sm" />{tm ? nickname(tm) : abbr}<PlaceTag move={move} /></li>;
            })}
            {moved.length > 6 && <li className="more">+{moved.length - 6}</li>}
          </ul>
        )}
        <div className="st-newslinks">
          {fresh > 0 && <button onClick={onResults}>{t('Ver resultados')}</button>}
          {moved.length > 0 && <button onClick={onStandings}>{t('Ver clasificación')}</button>}
        </div>
      </div>
    </section>
  );
}

function TeamCell({ franchise, abbr, move }: { franchise: Franchise; abbr: string; move?: number }) {
  const tm = teamByAbbr(franchise, abbr);
  return <td className="st-team"><TeamBadge team={tm} size="sm" /><span>{tm ? nickname(tm) : abbr}</span>{!!move && <PlaceTag move={move} />}</td>;
}

function StandingsTable({ franchise, rows, places, changes, mine }: {
  franchise: Franchise; rows: RealLine[]; places: Record<string, 'div' | 'wc'>; changes: Record<string, number>;
  /** Your league's W-L next to the real one. */ mine?: Record<string, [number, number]>;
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
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const gb = leader ? gamesBehind(leader, r) : 0;
          const p = places[r.abbr];
          return (
            <tr key={r.abbr} className={`${r.abbr === me?.abbr ? 'me' : ''} ${i > 0 && !p && places[rows[i - 1].abbr] ? 'cut' : ''}`}>
              <td className="c pl">{i + 1}</td>
              <TeamCell franchise={franchise} abbr={r.abbr} move={changes[r.abbr]} />
              <td className="b">{r.w}-{r.l}{p && <i className={`tag ${p}`}>{p === 'div' ? 'Div' : 'WC'}</i>}</td>
              <td className="wide">{gb ? gb.toFixed(1) : '–'}</td>
              <td>{r.last10.w}-{r.last10.l}</td>
              <td className="wide">{streakText(r.streak)}</td>
              {showMine && <td className="m">{mine![r.abbr] ? `${mine![r.abbr][0]}-${mine![r.abbr][1]}` : '–'}</td>}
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

