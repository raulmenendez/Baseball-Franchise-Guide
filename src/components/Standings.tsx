import { Ic } from './Icon';
import { ArrowDown, ArrowUp, BellRing, ChevronDown, PenLine, Trophy } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Franchise } from '../types';
import { myTeam, nickname, teamByAbbr, teamsOf, type LeagueTeam } from '../league';
import { OPENING_DAY, longDate, shortDate, type Schedule } from '../schedule';
import { useSchedule } from '../mySchedule';
import { byPct, gamesBehind, placesOf, playoffPlaces, realLines, realPower, resultDays, savePower, type PowerLine, type RealGame, type RealLine } from '../realLeague';
import { teamOvrs } from '../advisor';
import TeamBadge from './TeamBadge';
import TableArt, { TableDiff } from './TableArt';
import { useTableTeam } from '../tableTeam';
import SectionTabs from './SectionTabs';
import LeagueHead from './LeagueHead';
import { useLeagueLogo } from '../leagueLogo';
import SyncPhotos from './SyncPhotos';
import StandingsEditor from './StandingsEditor';
import { compareWithReal, saveRows, type RealCompare } from '../saveStandings';
import { leaguePlaces, markRealSeen, newResults, placeChanges, readRealSeen } from '../realNews';
import { badgeText } from '../badges';
import { isFirstSeason } from '../season';
import { linesOf, playoffsStart } from '../playoffs';
import { MyPlayoffs, RealPlayoffs } from './Playoffs';
import RealGamePage from './RealGamePage';
import LeagueStories from './LeagueStories';
import RealStories from './RealStories';
import { LeagueDay, RealResults } from './StandingsResults';
import { t } from '../i18n';

/** What the standings show: a league, the divisions or the power ranking. */
type Mode = 'Liga Americana' | 'Liga Nacional' | 'div' | 'power';
const MODE_LABEL: Record<Mode, string> = { 'Liga Americana': 'Americana', 'Liga Nacional': 'Nacional', div: 'Divisiones', power: 'Power' };
/** Your league, one of the options of the home screen, or the real one, behind its logo. */
type World = 'mine' | 'real';
type Tab = 'stories' | 'table' | 'results' | 'playoffs';
const TABS: Record<World, Tab[]> = { mine: ['results', 'stories', 'table', 'playoffs'], real: ['table', 'results', 'stories', 'playoffs'] };
const TAB_LABEL: Record<Tab, string> = { stories: 'Historias', table: 'Clasificación', results: 'Resultados', playoffs: 'Playoffs' };
/** Each league opens on the tab you left it on. */
const TAB_KEY: Record<World, string> = { mine: 'bfg-standings-tab', real: 'bfg-real-tab' };
const stored = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const store = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* ignore */ } };

const OPEN_BRACKET = 'bfg-open-bracket';
/** Your bracket is what your league shows next, also when it is already on screen (beside the agenda on a PC). */
export function showBracket() {
  store(TAB_KEY.mine, 'playoffs');
  window.dispatchEvent(new Event(OPEN_BRACKET));
}

/** A league with its standings and power ranking, its games by day, played or to play, and its bracket: yours, which has
 * its news too, or the real one up to your day. */
export default function Standings({ franchise, onChange, world, inHome = false, landed = false, shown }: {
  franchise: Franchise; onChange: (f: Franchise) => void; world: World; /** Inside the home screen, whose options already say what this is */ inHome?: boolean;
  /** The app opened here on its own: on the results of your save, whatever you looked at last */ landed?: boolean;
  /** Your league on a wide screen: the day picked in the week above, whose games are the first tab. On a phone they are in the agenda. */ shown?: string;
}) {
  const schedule = useSchedule(franchise);
  const me = myTeam(franchise);
  const teams = teamsOf(franchise);
  const day = franchise.currentDate ?? OPENING_DAY;
  const save = useMemo(() => (schedule && me ? saveRows(franchise, schedule[me.abbr] ?? []) : franchise.saveStandings?.rows), [franchise, schedule, me]);
  // From the second season on there is no real league to compare with: only yours, with the calendar you upload.
  const first = isFirstSeason(franchise);
  const inReal = world === 'real';
  const [picked, setTab] = useState<Tab>(() => {
    // Your save opens on the bracket once it is in the playoffs.
    if (!inReal && day >= playoffsStart(franchise.season)) return 'playoffs';
    return landed ? 'results' : TABS[world].find((x) => x === stored(TAB_KEY[world])) ?? 'table';
  });
  const hasResults = !inReal && !shown ? false : first || !!(me && schedule?.[me.abbr]?.length) || Object.keys(franchise.leagueResults ?? {}).length > 0;
  const tabs = TABS[world].filter((x) => x !== 'results' || hasResults);
  const tab = tabs.includes(picked) ? picked : 'table';
  /** Editor open: every team, or just one. */
  const [editing, setEditing] = useState<{ only?: string } | null>(null);
  // A real game opens in place of this screen; going back returns to its day, where you were.
  const [game, setGame] = useState<RealGame | null>(null);
  const [lastOpened, setLastOpened] = useState<RealGame | null>(null);
  const listScroll = useRef(0);
  const openGame = (g: RealGame) => { listScroll.current = window.scrollY; setLastOpened(g); setGame(g); };
  useLayoutEffect(() => { if (lastOpened) window.scrollTo(0, game ? 0 : listScroll.current); }, [game, lastOpened]);
  const openPower = () => { setMode('power'); pickTab('table'); window.scrollTo(0, 0); };
  const pickTab = (x: Tab) => { setTab(x); setLastOpened(null); store(TAB_KEY[world], x); };
  const [mode, setMode] = useState<Mode>(() => (stored(TAB_KEY.mine) === 'power' ? 'power' : (me?.league as Mode) ?? 'Liga Americana')); // 'power' was a tab of its own
  useEffect(() => {
    if (inReal) return;
    const open = () => setTab('playoffs');
    window.addEventListener(OPEN_BRACKET, open);
    return () => window.removeEventListener(OPEN_BRACKET, open);
  }, [inReal]);
  const lines = useMemo(() => (schedule ? realLines(schedule, day) : []), [schedule, day]);
  const lastDay = useMemo(() => {
    if (!schedule) return null;
    const days = resultDays(schedule).filter((d) => d < day);
    return days[days.length - 1] ?? null;
  }, [schedule, day]);

  // What is new since your last look: opening this screen marks it as seen (its badge clears),
  // but the strip, the counter and the arrows stay for this visit.
  const [seenBefore] = useState(() => readRealSeen(franchise.id));
  const places = useMemo(() => (schedule ? leaguePlaces(franchise, schedule, day) : {}), [franchise.teams, schedule, day]);
  useEffect(() => { if (schedule && inReal) markRealSeen(franchise.id, { day, places }); }, [franchise.id, schedule, day, places, inReal]);
  const fresh = useMemo(() => (schedule ? newResults(schedule, day, seenBefore) : 0), [schedule, day, seenBefore]);
  const changes = useMemo(() => placeChanges(places, seenBefore), [places, seenBefore]);

  // Both power rankings, each showing the place in the other one.
  const ovrs = useMemo(() => teamOvrs(franchise), [franchise]);
  const ranked = useMemo(() => savePower(teams.map((x) => x.abbr), save, ovrs), [franchise, save, ovrs]);
  const realRanked = useMemo(() => (lastDay ? realPower(lines) : []), [lines, lastDay]);

  // Both change your save only.
  const tools = schedule && !inReal && (
    <div className="st-tools">
      {save && <button className="tool" onClick={() => setEditing({})}><Ic as={PenLine} />{t('Editar')}</button>}
      <SyncPhotos franchise={franchise} schedule={schedule} onChange={onChange} compact />
    </div>
  );
  const logo = useLeagueLogo();
  // On a wide screen the band of your team is right above your league: a cover would say it twice.
  const head = !inReal && me ? !inHome && (
    <>
      <h1 className="sr-only">{t('Tu liga')}</h1>
      {tools && <div className="lgh-tools">{tools}</div>}
    </>
  ) : logo ? !inHome && (
    <>
      <LeagueHead franchise={franchise} world={world} />
      {tools && <div className="lgh-tools">{tools}</div>}
    </>
  ) : !inHome && (
    <header className="pagehead hwhead st-head">
      <div>
        <small><Ic as={Trophy} />{t('Temporada')} {franchise.season}{inReal && ` · ${lastDay ? t('Hasta el {date}', { date: shortDate(lastDay) }) : t('Sin empezar')}`}</small>
        <h1>{inReal ? t('Liga real') : t('Tu liga')}</h1>
      </div>
      {tools}
    </header>
  );
  if (!schedule) return <div className="hw">{head}<p className="muted">{t('Cargando calendario…')}</p></div>;

  if (game) return <div className="hw standings-page"><RealGamePage franchise={franchise} schedule={schedule} game={game} onChange={onChange} onBack={() => setGame(null)} /></div>;

  const modeTabs = (
    <div className="st-modes" role="tablist">
      {(Object.keys(MODE_LABEL) as Mode[]).map((m) => (
        <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
          {t(MODE_LABEL[m])}
        </button>
      ))}
    </div>
  );

  const table = (abbrs: string[], league: string, title?: string) => {
    const rows = lines.filter((x) => abbrs.includes(x.abbr)).sort(byPct);
    return <StandingsTable franchise={franchise} title={title} rows={rows} places={playoffPlaces(lines, teams, league)} cut={mode !== 'div'} changes={mode !== 'div' ? changes : {}} mine={save} />;
  };
  const leagues = ['Liga Americana', 'Liga Nacional'];
  const divisions = leagues.flatMap((lg) => [...new Set(teams.filter((x) => x.league === lg).map((x) => x.division))].map((d) => ({ lg, d })));

  const newBadge = fresh > 0 && (
    <span className="nbadge"><span aria-hidden>{badgeText(fresh)}</span><span className="sr-only"> {fresh === 1 ? t('1 resultado nuevo') : t('{n} resultados nuevos', { n: fresh })}</span></span>
  );
  const tabBar = (
    <SectionTabs active={`${world}-${tab}`}><div className="st-views" role="tablist">
      {tabs.map((v) => (
        <button key={v} role="tab" aria-selected={tab === v} className={tab === v ? 'on' : ''} onClick={() => pickTab(v)}>
          {!inReal && v === 'results' ? t('Partidos del día') : t(TAB_LABEL[v])}{inReal && v === 'results' && tab !== 'results' && newBadge}
        </button>
      ))}
    </div></SectionTabs>
  );
  const source = first && (tab === 'table' || tab === 'results' || (inReal && tab === 'stories')) && (
    <p className="st-note">
      {lastDay ? t('Liga real hasta el {date}', { date: longDate(lastDay) }) : t('La temporada real aún no ha empezado en tu día.')}
      {' · '}{t('Fuente: MLB Stats API')}
    </p>
  );

  return (
    <div className={`hw standings-page ${inHome ? 'ag-full' : ''} ${tab === 'playoffs' ? 'po-wide' : ''}`}>
      {head}
      <div className={inReal ? 'st-real' : ''}>
        {tabBar}
        {tab === 'stories' && (inReal ? <RealStories franchise={franchise} schedule={schedule} lastDay={lastDay} mine={save} onPower={openPower} />
          : <LeagueStories franchise={franchise} schedule={schedule} rows={save} ovrs={ovrs} onPower={openPower} />)}
        {tab === 'table' && inReal && <NewsStrip franchise={franchise} changes={changes} />}
        {tab === 'table' && modeTabs}
        {tab === 'table' && mode !== 'power' && !inReal && (
          <MyLeague franchise={franchise} schedule={schedule} save={save} mode={mode} divisions={divisions} onEdit={(only) => setEditing({ only })} />
        )}
        {tab === 'table' && mode !== 'power' && inReal && (mode !== 'div'
          ? table(teams.filter((x) => x.league === mode).map((x) => x.abbr), mode)
          : divisions.map(({ lg, d }) => <Fragment key={lg + d}>{table(teams.filter((x) => x.league === lg && x.division === d).map((x) => x.abbr), lg, `${t(lg)} · ${t(d)}`)}</Fragment>))}
        {tab === 'table' && mode !== 'power' && inReal && <PlaceLegend />}
        {tab === 'playoffs' && (inReal ? <RealPlayoffs franchise={franchise} lines={lines} /> : <MyPlayoffs franchise={franchise} rows={save} onChange={onChange} />)}
        {tab === 'table' && mode === 'power' && (inReal ? <RealPower franchise={franchise} ranked={realRanked} places={save ? placesOf(ranked) : {}} /> : <MyPower franchise={franchise} ranked={ranked} places={placesOf(realRanked)} />)}
        {tab === 'results' && !inReal && (
          <LeagueDay franchise={franchise} schedule={schedule} day={shown!} records={save} onChange={onChange} photo={false} whenEmpty={<p className="st-note">{t('Los demás equipos no juegan ese día.')}</p>} />
        )}
        {tab === 'results' && inReal && (
          <section className="st-card">
            <RealResults franchise={franchise} schedule={schedule} today={day} lastDay={lastDay} records={Object.fromEntries(lines.map((r) => [r.abbr, [r.w, r.l]]))} from={lastOpened} onOpen={openGame} />
          </section>
        )}
        {inHome && tools}
        {source}
      </div>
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
  const card = (list: LeagueTeam[], league: string, title?: string) => {
    // From the save's rows, not the list of teams: their order settles the ties, as in the bracket.
    const rows = linesOf(save).filter((r) => list.some((x) => x.abbr === r.abbr)).map((r) => ({ ...r, cmp: compareWithReal([r.w, r.l], schedule[r.abbr]) })).sort(byPct);
    const missing = list.filter((x) => !save[x.abbr]);
    // Playoff places only when the whole league is there (a photo may show one division).
    const whole = teams.filter((x) => x.league === league);
    const places = whole.every((x) => save[x.abbr]) ? playoffPlaces(linesOf(save), teams, league) : {};
    return (
      <>
        {rows.length > 0 && <MyTable franchise={franchise} title={title} rows={rows} places={places} cut={mode !== 'div'} onEdit={onEdit} />}
        {missing.length > 0 && (
          <section className="st-card">
            {!rows.length && title && <h2 className="st-div">{title}</h2>}
            <p className="st-missing">
              {rows.length ? t('Sin leer todavía: {teams}.', { teams: missing.map(nickname).join(', ') }) : t('Sin datos todavía: lee una foto de esta tabla.')}
            </p>
          </section>
        )}
      </>
    );
  };
  const inDiv = ({ lg, d }: { lg: string; d: string }) => teams.filter((x) => x.league === lg && x.division === d);
  const hasData = (x: { lg: string; d: string }) => inDiv(x).some((y) => save[y.abbr]);
  const date = franchise.saveStandings?.date;
  return (
    <>
      {mode !== 'div'
        ? card(teams.filter((x) => x.league === mode), mode)
        // Divisions you have read come first.
        : [...divisions].sort((x, y) => Number(hasData(y)) - Number(hasData(x))).map((x) => <Fragment key={x.lg + x.d}>{card(inDiv(x), x.lg, `${t(x.lg)} · ${t(x.d)}`)}</Fragment>)}
      <PlaceLegend />
      <p className="st-note">
        {compared.length > 0 && `${compared.some((c) => c.partial)
          ? t('«Real»: el equipo real tras los mismos partidos; si lleva menos, el ± se ajusta a los tuyos.')
          : t('«Real»: el equipo real tras el mismo número de partidos. ±: victorias por encima o por debajo.')} `}
        {t('¿Algún dato mal, o empatados en otro orden? Toca el equipo para corregirlo.')}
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

function MyTable({ franchise, title, rows, places, cut, onEdit }: {
  franchise: Franchise; title?: string; rows: ({ abbr: string; w: number; l: number; cmp: RealCompare | null })[]; places: Places; /** Line under the last playoff place */ cut: boolean; onEdit: (abbr: string) => void;
}) {
  const team = useTableTeam(franchise);
  const hasReal = rows.some((r) => r.cmp);
  return (
    <TableArt title={title} teamHead={t('Equipo')} me={myTeam(franchise)?.abbr} onOpen={onEdit} openLabel={t('Toca para corregir')}
      cols={[
        { head: t('PCT'), wide: true }, { head: t('Dif'), wide: true },
        ...(hasReal ? [{ head: t('Real') }, { head: '±', title: t('Victorias respecto al equipo real tras los mismos partidos') }] : []),
        { head: t('G-P') },
      ]}
      rows={rows.map((r, i) => ({
        ...placed(places, rows, i, cut),
        team: team(r.abbr),
        sub: `${t('Dif')} ${behind(rows[0], r)}`,
        cells: [pct3(r.w, r.l), behind(rows[0], r), ...(hasReal ? [r.cmp ? `${r.cmp.real.w}-${r.cmp.real.l}` : '–', r.cmp && <TableDiff d={r.cmp.diff} />] : []), `${r.w}-${r.l}`],
      }))} />
  );
}

type Places = Record<string, 'div' | 'wc'>;
const PLACE = { div: 'Líder de división', wc: 'Comodín' } as const;

/** A row by its place in the playoffs. The cut goes below the last wild card: some leaders of a division may be under it. */
function placed(places: Places, rows: { abbr: string; w: number; l: number }[], i: number, cut: boolean) {
  const r = rows[i];
  const place = places[r.abbr];
  const last = cut && place === 'wc' && !rows.slice(i + 1).some((x) => places[x.abbr] === 'wc');
  return {
    place: i + 1,
    spot: place && t(PLACE[place]),
    tag: place === 'wc' ? 'WC' : undefined,
    // Nobody is out until the whole league is known.
    out: !place && Object.keys(places).length > 0,
    cut: last ? `${t('Corte de playoffs')} · ${r.w}-${r.l}` : undefined,
  };
}

const behind = (leader: { w: number; l: number }, r: { w: number; l: number }) => gamesBehind(leader, r).toFixed(1).replace(/^0\.0$/, '–');

/** What the marks of the place column mean. */
function PlaceLegend() {
  return (
    <p className="st-legend">
      <span><b className="stb-key-tag" aria-hidden>WC</b>{t(PLACE.wc)}</span>
      <span><i className="stb-key-out" aria-hidden />{t('Fuera de los playoffs')}</span>
      <span>{t('Entran 6 por liga en los playoffs')}</span>
    </p>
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

/** Teams that moved in their real league since your last look; the new results are counted on the «Liga real» button and tab. */
function NewsStrip({ franchise, changes }: { franchise: Franchise; changes: Record<string, number> }) {
  const me = myTeam(franchise)?.abbr;
  const moved = Object.entries(changes).sort(([a, x], [b, y]) => Number(b === me) - Number(a === me) || Math.abs(y) - Math.abs(x) || y - x);
  if (!moved.length) return null;
  return (
    <section className="st-news">
      <BellRing size={16} aria-hidden />
      <div>
        <b>{t('La liga real desde tu última visita')}</b>
        <p>{moved.length === 1 ? t('1 equipo cambia de puesto') : t('{n} equipos cambian de puesto', { n: moved.length })}</p>
        <ul>
          {moved.slice(0, 6).map(([abbr, move]) => {
            const tm = teamByAbbr(franchise, abbr);
            return <li key={abbr} className={abbr === me ? 'me' : ''}><TeamBadge team={tm} size="sm" />{tm ? nickname(tm) : abbr}<PlaceTag move={move} /></li>;
          })}
          {moved.length > 6 && <li className="more">+{moved.length - 6}</li>}
        </ul>
      </div>
    </section>
  );
}

function StandingsTable({ franchise, title, rows, places, cut, changes, mine }: {
  franchise: Franchise; title?: string; rows: RealLine[]; places: Places; /** Line under the last playoff place */ cut: boolean; changes: Record<string, number>;
  /** Your league's records next to the real one. */ mine?: Record<string, [number, number]>;
}) {
  const team = useTableTeam(franchise);
  const showMine = !!mine && Object.keys(mine).length > 0;
  return (
    <TableArt title={title} teamHead={t('Equipo')} me={myTeam(franchise)?.abbr}
      cols={[
        { head: t('Dif'), wide: true },
        { head: t('Últ. 10'), title: t('Últimos 10'), roomy: showMine }, { head: t('Racha'), wide: true },
        ...(showMine ? [{ head: t('Tu liga') }] : []),
        { head: t('G-P') },
      ]}
      rows={rows.map((r, i) => ({
        ...placed(places, rows, i, cut),
        team: team(r.abbr),
        extra: !!changes[r.abbr] && <PlaceTag move={changes[r.abbr]} />,
        sub: `${t('Dif')} ${behind(rows[0], r)}`,
        cells: [behind(rows[0], r), `${r.last10.w}-${r.last10.l}`, streakText(r.streak), ...(showMine ? [mine![r.abbr]?.join('-') ?? '–'] : []), `${r.w}-${r.l}`],
      }))} />
  );
}

/** Place in the other ranking and how many places better (+) or worse (−) your league has the team. */
const otherPlace = (place: number | undefined, d: number) => [place ? `${place}º` : '–', place ? <TableDiff d={d} /> : ''];
const OTHER = 'Puestos mejor (+) o peor (−) en tu liga que en el power ranking real';

/** Teams a power ranking shows before unfolding it. */
const TOP = 10;

/** Rows of a power ranking: the top 10 plus your team, wherever it is, and the rest folded. */
function usePowerFold<T extends { abbr: string }>(ranked: T[], me?: string) {
  const [open, setOpen] = useState(false);
  const rows = ranked.map((r, i) => ({ r, place: i + 1 }));
  const top = rows.filter(({ r, place }) => place <= TOP || r.abbr === me);
  const folded = rows.length - top.length;
  const button: ReactNode = folded > 0 && (
    <button className={`st-fold ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? t('Ver solo los 10 primeros') : t('Ver los otros {n} equipos', { n: folded })}<ChevronDown size={16} aria-hidden />
    </button>
  );
  return { rows: open ? rows : top, button };
}

/** Power ranking of the real league, with each team's place in the one of your save. */
function RealPower({ franchise, ranked, places }: { franchise: Franchise; ranked: ReturnType<typeof realPower>; places: Record<string, number> }) {
  const me = myTeam(franchise);
  const showMine = Object.keys(places).length > 0;
  const team = useTableTeam(franchise);
  const fold = usePowerFold(ranked, me?.abbr);
  if (!ranked.length) return <p className="muted">{t('Aún no hay partidos reales jugados antes de tu día.')}</p>;
  return (
    <>
      <TableArt teamHead={t('Equipo')} me={me?.abbr} foot={fold.button}
        cols={[
          { head: t('G-P'), wide: true }, { head: t('Últ. 10'), wide: true },
          ...(showMine ? [{ head: t('Tu liga') }, { head: '±', title: t(OTHER) }] : []),
          { head: t('Dif. carr.'), title: t('Carreras de diferencia por partido') },
        ]}
        rows={fold.rows.map(({ r, place }) => ({
          team: team(r.abbr), place, sub: `${r.w}-${r.l}`,
          cells: [`${r.w}-${r.l}`, `${r.last10.w}-${r.last10.l}`, ...(showMine ? otherPlace(places[r.abbr], place - places[r.abbr]) : []), `${r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}${Math.abs(r.diff).toFixed(2)}`],
        }))} />
      <p className="st-note">
        {t('Ranking propio de la app: carreras de diferencia por partido más la forma de los últimos 10.')}{' '}
        {showMine ? t('«Tu liga»: puesto en el power ranking de tu partida.') : t('Lee una foto de la clasificación de tu partida para ver tu puesto junto a cada equipo.')}
      </p>
    </>
  );
}

/** Power ranking of your save, with each team's place in the real one. */
function MyPower({ franchise, ranked, places }: { franchise: Franchise; ranked: PowerLine[]; places: Record<string, number> }) {
  const me = myTeam(franchise);
  const team = useTableTeam(franchise);
  const fold = usePowerFold(ranked, me?.abbr);
  const hasOvr = ranked.some((r) => r.ovr);
  const hasWl = ranked.some((r) => r.wl);
  const showReal = Object.keys(places).length > 0;
  if (!ranked.length) return <p className="muted">{t('Lee una foto de tu clasificación para ver el power ranking de tu partida.')}</p>;
  return (
    <>
      <TableArt teamHead={t('Equipo')} me={me?.abbr} foot={fold.button}
        cols={[
          ...(hasOvr && hasWl ? [{ head: t('G-P'), wide: true }] : []),
          ...(showReal ? [{ head: t('Real') }, { head: '±', title: t(OTHER) }] : []),
          hasOvr ? { head: t('Media'), title: t('Media (OVR) de los titulares, la rotación y el bullpen') } : { head: t('G-P') },
        ]}
        rows={fold.rows.map(({ r, place }) => {
          const wl = r.wl?.join('-') ?? '–';
          return {
            team: team(r.abbr), place, sub: hasOvr && hasWl ? wl : undefined,
            cells: [...(hasOvr && hasWl ? [wl] : []), ...(showReal ? otherPlace(places[r.abbr], places[r.abbr] - place) : []), hasOvr ? r.ovr?.toFixed(1) ?? '–' : wl],
          };
        })} />
      <p className="st-note">
        {hasOvr && hasWl ? t('Ranking propio de la app: la media de titulares, rotación y bullpen, y el balance de tu clasificación, que pesa más cuantos más partidos llevas.')
          : hasWl ? t('Ranking propio de la app: el balance de tu clasificación.')
            : t('Ranking propio de la app: la media de titulares, rotación y bullpen, hasta que leas tu clasificación.')}
        {showReal && ` ${t('«Real»: puesto en el power ranking real.')}`}
      </p>
    </>
  );
}
