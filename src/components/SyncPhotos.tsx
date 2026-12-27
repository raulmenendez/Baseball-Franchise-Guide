import { Ic, Baseball } from './Icon';
import { CalendarDays, Camera, ChevronDown, Images, ListOrdered, Loader2, TriangleAlert, Trophy, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FREE_AGENT, type Franchise, type Player, type Position } from '../types';
import { myTeam, nickname, rivalTeams, teamByAbbr, teamsOf } from '../league';
import { putGames } from '../mySchedule';
import { gameKey, shortDate, weekday, type Schedule } from '../schedule';
import { readSyncPhoto, type GameRow, type PhotoRead, type ResultRow, type StandRow } from '../photoSync';
import { bracketOf, fixScoreOf, joinReads, type BracketRead, type FixedScores } from '../bracketPhoto';
import { LEAGUE_KEYS, SEEDS, allSeries, leagueName, playoffsOf, sameSeeds, saveBracket, saveSeeds, standingsSeeds } from '../playoffs';
import { olderStandings, placed, saveRows, withRows } from '../saveStandings';
import { leagueRows, mergeRows, noteLeague, runsOf, type LeagueRow } from '../leagueResults';
import { addSheet, gamesFor, noteBox, sheetOf, wrongColumns, type BoxSheet } from '../boxScore';
import { matchPlayer } from '../players';
import { resetStarters } from '../starters';
import { newId } from '../storage';
import { Crest, SeedPicks, nameOf, titleOf } from './Playoffs';
import TeamSelect from './TeamSelect';
import MatchupPick from './MatchupPick';
import BoxReview from './BoxReview';
import { t } from '../i18n';

/** Phone or tablet: the photo buttons open the camera straight away. */
export const isTouch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

/**
 * «Sincroniza con fotos», as in the basketball app: one button for every screen of your save.
 * On a phone or tablet the camera opens straight away (with «Galería» beside it); on a PC, the files.
 * Several photos at once; the app tells which screen each one is and shows one review.
 */
export default function SyncPhotos({ franchise, schedule, onChange, compact = false, ask }: {
  franchise: Franchise; schedule: Schedule; onChange: (f: Franchise) => void; compact?: boolean; /** What the button says when it asks for one screen */ ask?: { title: string; text: string };
}) {
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[] | null>(null);
  const touch = isTouch();
  const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (list.length) setFiles(list);
  };
  return (
    <>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={onFiles} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={onFiles} />
      {compact ? (
        <button className="tool" onClick={() => (touch ? camera : input).current?.click()}><Ic as={Camera} />{t('Leer foto')}</button>
      ) : (
        <div className="syncbtn">
          <button className="sb-main" onClick={() => (touch ? camera : input).current?.click()}>
            <span className="sb-icon" aria-hidden><Camera size={22} strokeWidth={2} /></span>
            <span className="sb-text">
              <b>{ask?.title ?? t('Sincroniza con fotos')}</b>
              <small>{ask?.text ?? (touch ? t('Haz una foto a la tele: clasificación, calendario, resultados, plantillas o playoffs') : t('Clasificación, calendario, resultados, plantillas y playoffs de tu partida, todo a la vez'))}</small>
            </span>
          </button>
          {touch && <button className="sb-gallery" onClick={() => input.current?.click()}><Images size={20} strokeWidth={2} aria-hidden /><small>{t('Galería')}</small></button>}
        </div>
      )}
      {files && <SyncSheet franchise={franchise} schedule={schedule} onChange={onChange} files={files} onClose={() => setFiles(null)} />}
    </>
  );
}

interface Photo { url: string; status: 'waiting' | 'reading' | 'done' | 'error'; progress: number; read?: PhotoRead; found: number }
type Kind = NonNullable<PhotoRead['kind']>;

/**
 * One review for every photo, as in the basketball app: photos are read one after another
 * (you can add more while it reads), each one says which screen it is, and every kind of data
 * gets its own section that you can switch off before applying it all at once.
 */
function SyncSheet({ franchise, schedule, onChange, files, onClose }: {
  franchise: Franchise; schedule: Schedule; onChange: (f: Franchise) => void; files: File[]; onClose: () => void;
}) {
  const me = myTeam(franchise);
  const games = useMemo(() => (me ? schedule[me.abbr] ?? [] : []), [schedule, me]);
  const saved = saveRows(franchise, games) ?? {};
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [stand, setStand] = useState<StandRow[]>([]);
  /** Teams of each photo of the standings, from top to bottom: level teams are saved in that order. */
  const [tables, setTables] = useState<string[][]>([]);
  const [results, setResults] = useState<ResultRow[]>([]);
  /** Games for your calendar, from the second season on */
  const [calendar, setCalendar] = useState<GameRow[]>([]);
  const [useCalendar, setUseCalendar] = useState(true);
  const [allGames, setAllGames] = useState(false);
  /** Results of every team, by day */
  const [league, setLeague] = useState<LeagueRow[]>([]);
  /** Batters and pitchers of your games, by table, and the game picked for each day */
  const [boxes, setBoxes] = useState<BoxSheet[]>([]);
  const [boxGame, setBoxGame] = useState<Record<string, string>>({});
  const [rosters, setRosters] = useState<{ team: string; rows: PhotoRead['roster']; lineups?: PhotoRead['lineups'] }[]>([]);
  const [bracket, setBracket] = useState<BracketRead | null>(null);
  const [scores, setScores] = useState<FixedScores>({});
  const [use, setUse] = useState<Record<Kind, boolean>>({ standings: true, results: true, calendar: true, roster: true, playoffs: true, league: true, box: true });
  const [open, setOpen] = useState<Record<Kind, boolean>>({ standings: false, results: true, calendar: true, roster: false, playoffs: false, league: false, box: false });
  const [done, setDone] = useState('');
  const touch = isTouch();

  const queue = useRef<{ file: File; index: number }[]>([]);
  const count = useRef(0);
  const busy = useRef(false);
  const alive = useRef(true);
  const urls = useRef<string[]>([]);
  const more = useRef<HTMLInputElement>(null);
  const moreCamera = useRef<HTMLInputElement>(null);
  // The reading loop outlives renders: it reads the latest franchise from here.
  const latest = useRef({ franchise, games });
  latest.current = { franchise, games };

  const patch = (i: number, p: Partial<Photo>) => setPhotos((prev) => prev.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const take = (read: PhotoRead) => {
    if (read.kind === 'standings') {
      setStand((prev) => [...prev.filter((x) => !read.standings.some((r) => r.abbr === x.abbr)), ...read.standings]);
      setTables((prev) => [...prev, read.standings.map((r) => r.abbr)]);
    }
    if (read.kind === 'results' || read.kind === 'calendar') setResults((prev) => [...prev, ...read.results.filter((r) => !prev.some((x) => x.key === r.key))]);
    // Two photos of the same day: the reading that was clearer.
    if (read.schedule) setCalendar((prev) => [...prev.filter((x) => !x.check || !read.schedule!.some((r) => r.date === x.date)), ...read.schedule!.filter((r) => !prev.some((x) => x.date === r.date && !x.check))].sort((a, b) => a.date.localeCompare(b.date)));
    if (read.league) setLeague((prev) => mergeRows(prev, leagueRows(read.league!, schedule, latest.current.franchise)));
    if (read.box) setBoxes((prev) => addSheet(prev, sheetOf(read.box!, latest.current.franchise, me?.abbr)));
    if (read.bracket) setBracket((prev) => joinReads(prev, read.bracket!));
    if (read.kind === 'roster') {
      const { franchise: f, games: gs } = latest.current;
      const next = gs.find((g) => g.date >= (f.currentDate ?? ''));
      const team = read.rosterTeam ?? (gs.length && next ? teamByAbbr(f, next.rival)?.name : undefined) ?? '';
      setRosters((prev) => [...prev, { team, rows: read.roster, lineups: read.lineups }]);
    }
  };

  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    while (queue.current.length && alive.current) {
      const { file, index } = queue.current.shift()!;
      patch(index, { status: 'reading' });
      try {
        const { franchise: f, games: gs } = latest.current;
        const read = await readSyncPhoto(file, f, gs, (pr) => alive.current && patch(index, { progress: pr }));
        if (!alive.current) break;
        const found = read.box ? read.box.table.rows.length : read.league ? read.league.games.length : read.kind === 'standings' ? read.standings.length : read.kind === 'results' || read.kind === 'calendar' ? read.results.length + (read.schedule?.length ?? 0) + (read.known ?? 0) : read.kind === 'roster' ? read.roster.length : read.bracket ? Object.keys(read.bracket.wins).length : 0;
        patch(index, { status: 'done', progress: 1, read, found });
        take(read);
      } catch {
        if (alive.current) patch(index, { status: 'error' });
      }
    }
    busy.current = false;
  };

  const enqueue = (list: File[]) => {
    const added = list.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { file, index: count.current++, url };
    });
    setPhotos((prev) => [...prev, ...added.map(({ url }) => ({ url, status: 'waiting' as const, progress: 0, found: 0 }))]);
    queue.current.push(...added.map(({ file, index }) => ({ file, index })));
    void run();
  };

  useEffect(() => {
    alive.current = true;
    enqueue(files);
    return () => {
      alive.current = false;
      urls.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onMore = (e: ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (list.length) enqueue(list);
  };

  // Standings: folded, only what needs a look (doubtful readings first, then the teams that change).
  const setRow = (abbr: string, p: Partial<StandRow>) => setStand((prev) => prev.map((r) => (r.abbr === abbr ? { ...r, ...p } : r)));
  const doubtful = stand.filter((r) => r.status === 'check');
  const changed = stand.filter((r) => { const b = saved[r.abbr]; return !b || b[0] !== r.w || b[1] !== r.l; });
  const standShown = open.standings ? stand : [...doubtful, ...changed.filter((r) => !doubtful.includes(r))].slice(0, Math.max(3, doubtful.length));
  const resultsToSave = results.filter((r) => r.include && r.game);
  const rosterRows = rosters.reduce((n, r) => n + r.rows.filter((x) => x.include).length, 0);

  const calendarToSave = calendar.filter((r) => r.include && r.rival);
  const calendarDoubts = calendar.filter((r) => r.check);
  const calendarShown = allGames ? calendar : [...calendarDoubts, ...calendar.filter((r) => !r.check)].slice(0, Math.max(4, calendarDoubts.length)).sort((a, b) => a.date.localeCompare(b.date));
  const setRival = (date: string, p: Partial<GameRow>) => setCalendar((prev) => prev.map((r) => (r.date === date ? { ...r, ...p } : r)));

  // Results of the league: folded, the doubtful ones first.
  const leagueToSave = league.filter((r) => r.include && runsOf(r));
  const leagueDoubts = league.filter((r) => r.check);
  const leagueShown = open.league ? league : [...leagueDoubts, ...league.filter((r) => !r.check)].slice(0, Math.max(4, leagueDoubts.length));
  const setGame = (r: LeagueRow, p: Partial<LeagueRow>) => setLeague((prev) => prev.map((x) => (x === r ? { ...x, ...p } : x)));

  // Box scores, game by game: only the tables that add up are saved.
  const boxGames = [...new Set(boxes.map((s) => s.day))].map((day) => {
    const sheets = boxes.filter((s) => s.day === day);
    const { list, sure } = gamesFor(sheets, games, franchise, me?.abbr);
    const key = boxGame[day] ?? (sure ? gameKey(list[0]) : '');
    const ready = sheets.filter((s) => s.team && !wrongColumns(s).length);
    return { day, sheets, key, game: games.find((g) => gameKey(g) === key), ready };
  });
  const boxesToSave = boxGames.filter((b) => b.game && b.ready.length);
  const boxDoubts = boxGames.reduce((n, b) => n + (b.game ? b.sheets.length - b.ready.length : 1), 0);

  const reading = photos.some((p) => p.status === 'waiting' || p.status === 'reading');
  const standToSave = stand.filter((r) => r.include);
  const willApply = (use.box && boxesToSave.length > 0) || (use.league && leagueToSave.length > 0) || (useCalendar && calendarToSave.length > 0) || (use.standings && standToSave.length > 0) || (use.results && resultsToSave.length > 0) || (use.roster && rosterRows > 0) || (use.playoffs && !!bracket);

  const apply = () => {
    let f = { ...franchise };
    let n = 0;
    if (useCalendar && calendarToSave.length) {
      f = putGames(f, Object.fromEntries(calendarToSave.map((r) => [r.date, { rival: r.rival, away: r.away, twice: r.was?.rival === r.rival && games.filter((g) => g.date === r.date).length > 1 }])));
      const played = calendarToSave.flatMap((r) => (r.result ? [[`${r.date}-${r.rival}-1`, r.result] as const] : []));
      if (played.length) f.results = { ...f.results, ...Object.fromEntries(played) };
      n += calendarToSave.length;
    }
    if (use.standings && standToSave.length) {
      const rows = Object.fromEntries(standToSave.map((r) => [r.abbr, [r.w, r.l] as [number, number]]));
      const lists = tables.map((l) => l.filter((x) => rows[x]));
      // A photo with your team says how many of your games it holds; without it, the results noted so far count as held.
      f = me && rows[me.abbr]
        ? { ...f, saveStandings: { date: franchise.currentDate ?? '', rows: placed({ ...franchise.saveStandings?.rows, ...rows }, teamsOf(franchise), lists), before: olderStandings(f, franchise.currentDate ?? '') } }
        : withRows(f, { ...saved, ...rows }, lists);
      n += standToSave.length;
    }
    if (use.results && resultsToSave.length) {
      f.results = { ...(f.results ?? {}), ...Object.fromEntries(resultsToSave.map((r) => [r.key, [r.mine, r.theirs] as [number, number]])) };
      n += resultsToSave.length;
    }
    if (use.league && leagueToSave.length) {
      f = noteLeague(f, leagueToSave, me?.abbr);
      n += leagueToSave.length;
    }
    if (use.box) for (const b of boxesToSave) {
      f = noteBox(f, b.game!, b.ready, me?.abbr);
      n += b.ready.reduce((sum, s) => sum + s.rows.length, 0);
    }
    if (use.playoffs && bracket) {
      const was = playoffsOf(f);
      const rows = saveRows(f, games);
      const seeds = saveSeeds(was, rows, teamsOf(f));
      const same = LEAGUE_KEYS.every((k) => sameSeeds(seeds[k], bracket.seeds[k]));
      const now = allSeries(saveBracket(was, bracket.seeds));
      const changed = allSeries(bracketOf(bracket, scores).bracket).filter((s, i) => s.x + s.y > 0 && (now[i].a !== s.a || now[i].b !== s.b || now[i].x !== s.x || now[i].y !== s.y));
      f.playoffs = {
        ...was,
        // Other seeds than the ones of the standings are kept like the ones corrected by hand.
        ...(same ? { seeds, auto: was.seeds ? was.auto : true } : { seeds: bracket.seeds, auto: false, seen: standingsSeeds(was, rows, teamsOf(f)) }),
        series: { ...was.series, ...Object.fromEntries(changed.map((s) => [s.key, { a: s.a!, b: s.b!, x: s.x, y: s.y }])) },
      };
      n += changed.length + (same ? 0 : 1);
    }
    if (use.roster) for (const r of rosters) {
      const mine = r.team === '' || r.team === me?.name;
      const team = mine ? undefined : r.team;
      const ls = r.lineups;
      const ids: string[] = [];
      const posList: string[] = [];
      let players = [...f.players];
      for (const x of r.rows.filter((x) => x.include)) {
        posList.push(x.pos);
        const own = players.filter((p) => p.team === team);
        const old = matchPlayer(x.name, own, players);
        if (old) {
          // Keep what you already had (position, ratings) and what the photo does not show.
          const upd: Player = { ...old, seen: f.season, potential: x.potential ?? old.potential, contract: contractOf(x, old, team), overall: x.ovr ?? old.overall, age: x.age ?? old.age, bats: ls?.rotation ? old.bats : x.bats ?? old.bats, throws: x.throws ?? old.throws, team };
          players = players.map((p) => (p.id === old.id ? upd : p));
          ids.push(old.id);
        } else {
          const p: Player = {
            id: newId(), name: x.name, primaryPosition: (x.pos || 'DH') as Position, secondaryPositions: [], age: x.age ?? 27, overall: x.ovr ?? 60,
            potential: x.potential, bats: x.bats ?? 'R', throws: x.throws ?? 'R', level: 'MLB', ratings: {},
            contract: contractOf(x, undefined, team), team, seen: f.season,
          };
          players = [...players, p];
          ids.push(p.id);
        }
      }
      f = { ...f, players };
      // Your batting order vs right- or left-handers, or your rotation, as set in the game.
      if (mine && ls && (ls.vs || ls.rotation) && ids.length >= 3) {
        const cur = f.myLineups ?? {};
        // The photo is newer than what you changed by hand.
        f = resetStarters(f, undefined, ls.rotation ? 'rotation' : 'at');
        f.myLineups = ls.rotation ? { ...cur, rotation: ids } : { ...cur, [ls.vs!]: ids, pos: { ...(cur.pos ?? {}), [ls.vs!]: posList } };
      }
      n += ids.length;
    }
    onChange(f);
    setDone(t('Listo: {n} datos actualizados.', { n }));
  };

  const foundLabel = (p: Photo) =>
    p.read?.kind === 'standings' || p.read?.kind === 'playoffs' ? t('{n} equipos leídos', { n: p.found })
      : p.read?.schedule || p.read?.league ? t('{n} partidos leídos', { n: p.found })
      : p.read?.kind === 'results' || p.read?.kind === 'calendar' ? t('{n} resultados leídos', { n: p.found })
        : p.read?.kind === 'roster' || p.read?.box ? t('{n} jugadores leídos', { n: p.found })
          : t('No reconocida');

  return createPortal(
    <div className="modal top hw" onClick={onClose}>
      <div className="sheet syncsheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t('Revisa la sincronización')}>
        <div className="sy-top">
          <div className="calhead">
            <h2>{t('Revisa la sincronización')}</h2>
            <button className="ghost-dark close" onClick={onClose} aria-label={t('Cerrar')}><X size={20} aria-hidden /></button>
          </div>
          <p className="calsub">{t('Una sola revisión para todas las fotos. Corrige lo que haga falta y aplícalo todo de una vez.')}</p>
        </div>

        <div className="sy-body">
          <div className="sy-strip">
            {photos.map((p, i) => (
              <figure key={i} className="sy-photo">
                <div className="sy-thumb">
                  <img src={p.url} alt="" />
                  {p.status !== 'done' ? (
                    <div className="sy-over">
                      {p.status === 'error'
                        ? <><TriangleAlert size={16} aria-hidden />{t('No se pudo leer')}</>
                        : <><Loader2 size={16} className="spin" aria-hidden />{p.status === 'waiting' ? t('En cola') : `${Math.round(p.progress * 100)}%`}</>}
                    </div>
                  ) : (
                    <span className={`sy-kind ${p.read?.kind ? '' : 'warn'}`}>{p.read?.kind ? KIND_LABEL[p.read.kind]() : '?'}</span>
                  )}
                </div>
                <figcaption className={p.status === 'done' && !p.read?.kind ? 'warn' : ''}>
                  {p.status === 'done' ? foundLabel(p) : p.status === 'error' ? t('Prueba otra vez') : t('Leyendo…')}
                </figcaption>
              </figure>
            ))}
            <input ref={more} type="file" accept="image/*" multiple hidden onChange={onMore} />
            <input ref={moreCamera} type="file" accept="image/*" capture="environment" hidden onChange={onMore} />
            <button className="sy-add" onClick={() => (touch ? moreCamera : more).current?.click()}>
              <Camera size={16} aria-hidden />{touch ? t('Hacer otra') : t('Otra foto')}
            </button>
            {touch && <button className="sy-add narrow" onClick={() => more.current?.click()}><Images size={16} aria-hidden />{t('Galería')}</button>}
          </div>

          {photos.some((p) => p.status === 'done' && !p.read?.kind) && (
            <p className="sy-hint">{t('Una foto no se ha reconocido. Hazla más recta y cerca de la tele: la clasificación, el calendario con tus resultados, los resultados de una jornada, el box score de tu partido, una plantilla o el cuadro de playoffs.')}</p>
          )}

          {photos.some((p) => p.read?.known && !p.read.schedule?.length && !p.read.results.length) && (
            <p className="sy-hint">{t('Los partidos de una foto ya están en tu calendario.')}</p>
          )}

          {calendar.length > 0 && (
            <Section icon={<CalendarDays size={16} aria-hidden />} title={t('Calendario')}
              badge={calendarDoubts.length ? { text: t('{n} por revisar', { n: calendarDoubts.length }), tone: 'warn' } : { text: calendarToSave.length === 1 ? t('1 partido') : t('{n} partidos', { n: calendarToSave.length }), tone: 'ok' }}
              on={useCalendar} onToggle={setUseCalendar}>
              <ul className="sy-rows sy-games">
                {calendarShown.map((r) => (
                  <li key={r.date} className={`${r.include || !r.rival ? '' : 'off'} ${r.check ? 'check' : ''}`}>
                    <input type="checkbox" checked={r.include && !!r.rival} disabled={!r.rival} onChange={(e) => setRival(r.date, { include: e.target.checked })} aria-label={shortDate(r.date)} />
                    <small>{weekday(r.date)} {shortDate(r.date)}</small>
                    <MatchupPick franchise={franchise} rival={r.rival} away={r.away} onChange={(x) => setRival(r.date, { ...x, check: !x.rival, include: !!x.rival })} />
                    {r.result ? <b className={r.result[0] > r.result[1] ? 'w' : 'l'}>{r.result[0] > r.result[1] ? t('G') : t('P')} {r.result[0]}-{r.result[1]}</b>
                      : r.was && <small className="sy-was">{t('antes')} {r.was.away ? '@' : 'vs'} {r.was.rival}</small>}
                  </li>
                ))}
              </ul>
              {(calendar.length > calendarShown.length || allGames) && (
                <MoreButton open={allGames} onClick={() => setAllGames(!allGames)}>
                  {allGames ? t('Ver menos') : t('Ver los {n} partidos', { n: calendar.length })}
                </MoreButton>
              )}
            </Section>
          )}

          {stand.length > 0 && (
            <Section icon={<ListOrdered size={16} aria-hidden />} title={t('Clasificación')}
              badge={doubtful.length ? { text: t('{n} por revisar', { n: doubtful.length }), tone: 'warn' } : { text: t('{n} equipos', { n: stand.length }), tone: 'ok' }}
              summary={t('{n} de 30 equipos · cambian {c}', { n: stand.length, c: changed.length })}
              on={use.standings} onToggle={(v) => setUse((u) => ({ ...u, standings: v }))}>
              <ul className="sy-rows">
                {standShown.map((r) => {
                  const tm = teamByAbbr(franchise, r.abbr);
                  const b = saved[r.abbr];
                  return (
                    <li key={r.abbr} className={`${r.include ? '' : 'off'} ${r.status === 'check' ? 'check' : ''}`}>
                      <input type="checkbox" checked={r.include} onChange={(e) => setRow(r.abbr, { include: e.target.checked })} aria-label={tm?.name ?? r.abbr} />
                      <span className="sy-team">{tm ? nickname(tm) : r.abbr}{b && <small>{t('antes')} {b[0]}-{b[1]}</small>}</span>
                      <input type="number" inputMode="numeric" value={r.w} onChange={(e) => setRow(r.abbr, { w: Number(e.target.value), status: 'unchecked', suggestion: undefined })} aria-label={t('Ganados')} />
                      <span className="sy-dash">-</span>
                      <input type="number" inputMode="numeric" value={r.l} onChange={(e) => setRow(r.abbr, { l: Number(e.target.value), status: 'unchecked', suggestion: undefined })} aria-label={t('Perdidos')} />
                      {r.status === 'check' && (
                        r.suggestion
                          ? <button className="sy-fix" onClick={() => setRow(r.abbr, { w: r.suggestion!.w, l: r.suggestion!.l, status: 'ok', suggestion: undefined })}>{t('¿{w}-{l}?', { w: r.suggestion.w, l: r.suggestion.l })}</button>
                          : <span className="sy-warn" title={t('No cuadra con el porcentaje: revísalo')}><TriangleAlert size={15} aria-hidden /></span>
                      )}
                    </li>
                  );
                })}
              </ul>
              {(stand.length > standShown.length || open.standings) && (
                <MoreButton open={open.standings} onClick={() => setOpen((o) => ({ ...o, standings: !o.standings }))}>
                  {open.standings ? t('Ver menos') : t('Ver los {n} equipos', { n: stand.length })}
                </MoreButton>
              )}
            </Section>
          )}

          {results.length > 0 && (
            <Section icon={<Ic as={Baseball} />} title={t('Resultados')}
              badge={results.some((r) => r.check) ? { text: t('{n} por revisar', { n: results.filter((r) => r.check).length }), tone: 'warn' } : { text: resultsToSave.length === 1 ? t('1 nuevo') : t('{n} nuevos', { n: resultsToSave.length }), tone: 'ok' }}
              summary={!me ? t('Elige tu equipo para apuntar tus resultados.') : undefined}
              on={use.results} onToggle={(v) => setUse((u) => ({ ...u, results: v }))}>
              <ul className="syncresults">
                {results.map((r, i) => (
                  <li key={r.key} className={r.include ? '' : 'off'}>
                    <input type="checkbox" disabled={!r.game} checked={r.include} onChange={(e) => setResults(results.map((x, k) => (k === i ? { ...x, include: e.target.checked } : x)))} />
                    <span>{r.game ? `${shortDate(r.date)} · ${r.game.away ? '@' : 'vs'} ${r.rival}` : <span className="muted">{t('Sin partido que encaje')} · “{r.raw.trim()}”</span>}</span>
                    {r.check ? (
                      <span className="sy-fixscore" title={t('La G/P de la casilla no cuadra con el marcador leído: revísalo')}>
                        <TriangleAlert size={15} aria-hidden />
                        <input type="number" inputMode="numeric" value={r.mine} aria-label={t('Tus carreras')} onChange={(e) => setResults(results.map((x, k) => (k === i ? { ...x, mine: Number(e.target.value) } : x)))} />
                        -
                        <input type="number" inputMode="numeric" value={r.theirs} aria-label={t('Carreras del rival')} onChange={(e) => setResults(results.map((x, k) => (k === i ? { ...x, theirs: Number(e.target.value) } : x)))} />
                      </span>
                    ) : (
                      <b className={r.mine > r.theirs ? 'w' : 'l'}>{r.mine > r.theirs ? t('G') : t('P')} {r.mine}-{r.theirs}</b>
                    )}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {league.length > 0 && (
            <Section icon={<Ic as={Baseball} />} title={t('Resultados')}
              badge={leagueDoubts.length ? { text: t('{n} por revisar', { n: leagueDoubts.length }), tone: 'warn' } : { text: leagueToSave.length === 1 ? t('1 partido') : t('{n} partidos', { n: leagueToSave.length }), tone: 'ok' }}
              on={use.league} onToggle={(v) => setUse((u) => ({ ...u, league: v }))}>
              {[...new Set(league.map((r) => r.date))].map((day) => (
                <div key={day}>
                  <label className="sy-day">{t('Día')}
                    <input type="date" value={day} onChange={(e) => e.target.value && setLeague((prev) => prev.map((r) => (r.date === day ? { ...r, date: e.target.value } : r)))} />
                  </label>
                  <ul className="sy-rows sy-league">
                    {leagueShown.filter((r) => r.date === day).map((r) => {
                      const team = (k: 'away' | 'home') => {
                        const tm = teamByAbbr(franchise, r[k]);
                        return tm ? <span className={`sy-team ${r[k] === me?.abbr ? 'me' : ''}`}>{nickname(tm)}</span> : (
                          <select value="" onChange={(e) => setGame(r, { [k]: e.target.value, include: true })} aria-label={t(k === 'away' ? 'Visitante' : 'Local')}>
                            <option value="">?</option>
                            {[...teamsOf(franchise)].sort((a, b) => nickname(a).localeCompare(nickname(b))).map((x) => <option key={x.abbr} value={x.abbr}>{nickname(x)}</option>)}
                          </select>
                        );
                      };
                      const runs = (i: 0 | 1) => (
                        <input type="text" inputMode="numeric" value={r.runs[i]} aria-label={t('Carreras de {team}', { team: i ? r.home : r.away })}
                          onChange={(e) => setGame(r, { runs: i ? [r.runs[0], e.target.value] : [e.target.value, r.runs[1]], include: true })} />
                      );
                      return (
                        <li key={r.id} className={`${r.include ? '' : 'off'} ${r.check ? 'check' : ''}`}>
                          <input type="checkbox" checked={r.include} onChange={(e) => setGame(r, { include: e.target.checked })} aria-label={`${r.away} @ ${r.home}`} />
                          {team('away')}{runs(0)}<span className="sy-dash">@</span>{runs(1)}{team('home')}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {leagueDoubts.length > 0 && <p className="small-print muted">{t('Los que salen en naranja no se leyeron claros o no son de ese día: míralos y márcalos.')}</p>}
              {(league.length > leagueShown.length || open.league) && (
                <MoreButton open={open.league} onClick={() => setOpen((o) => ({ ...o, league: !o.league }))}>
                  {open.league ? t('Ver menos') : t('Ver los {n} partidos', { n: league.length })}
                </MoreButton>
              )}
            </Section>
          )}

          {boxGames.length > 0 && (
            <Section icon={<Ic as={Baseball} />} title={t('Box score')}
              badge={boxDoubts ? { text: t('{n} por revisar', { n: boxDoubts }), tone: 'warn' } : { text: boxesToSave.length === 1 ? t('1 partido') : t('{n} partidos', { n: boxesToSave.length }), tone: 'ok' }}
              on={use.box} onToggle={(v) => setUse((u) => ({ ...u, box: v }))}>
              {boxGames.map((b) => (
                <BoxReview key={b.day} franchise={franchise} games={games} sheets={b.sheets} me={me?.abbr} picked={b.key} onPick={(key) => setBoxGame((prev) => ({ ...prev, [b.day]: key }))}
                  onSheet={(old, now) => setBoxes((prev) => prev.map((s) => (s === old ? now : s)))} />
              ))}
            </Section>
          )}

          {bracket && (
            <BracketReview franchise={franchise} read={bracket} fixed={scores} onRead={setBracket} onFix={setScores} all={open.playoffs} onAll={() => setOpen((o) => ({ ...o, playoffs: !o.playoffs }))}
              on={use.playoffs} onToggle={(v) => setUse((u) => ({ ...u, playoffs: v }))} />
          )}

          {rosters.length > 0 && (
            <Section icon={<Users size={16} aria-hidden />} title={t('Plantillas')}
              badge={{ text: t('{n} jugadores', { n: rosterRows }), tone: 'ok' }}
              summary={rosters.map((r) => (r.team === FREE_AGENT ? t('Agentes libres') : r.team && r.team !== me?.name ? r.team : t('Mi equipo'))).join(' · ')}
              on={use.roster} onToggle={(v) => setUse((u) => ({ ...u, roster: v }))}>
              {rosters.map((r, i) => (
                <div key={i} className="sy-roster">
                  <label className="row" style={{ margin: '0.2rem 0 0.2rem' }}>{t('Equipo')}{' '}
                    <TeamSelect teams={rivalTeams(franchise)} value={r.team === me?.name ? '' : r.team} placeholder={t('Mi equipo')} extra={[{ value: FREE_AGENT, label: t('Agentes libres') }]}
                      onChange={(v) => setRosters(rosters.map((x, k) => (k === i ? { ...x, team: v } : x)))} />
                  </label>
                  {r.lineups && (r.lineups.vs || r.lineups.rotation) && (
                    <p className="small-print muted">
                      {r.lineups.rotation ? t('Rotación de abridores: la app la usará para los abridores probables.') : r.lineups.vs === 'RHP' ? t('Orden de bateo contra diestros: la app lo usará en tus partidos contra abridores diestros.') : t('Orden de bateo contra zurdos: la app lo usará en tus partidos contra abridores zurdos.')}
                    </p>
                  )}
                  {open.roster && (
                    <ul className="chiplist">
                      {r.rows.map((x, j) => (
                        <li key={j}>
                          <input type="checkbox" checked={x.include} onChange={(e) => setRosters(rosters.map((y, k) => (k === i ? { ...y, rows: y.rows.map((z, m) => (m === j ? { ...z, include: e.target.checked } : z)) } : y)))} />
                          <span className="ovr">{x.ovr ?? '?'}</span> {x.name} <span className="muted">{[x.pos, x.age ? `${x.age}${t('a')}` : '', x.potential ? `pot ${x.potential}` : '', x.salary !== undefined ? `${x.salary} M$` : '', x.years !== undefined ? t('{n} años', { n: x.years }) : ''].filter(Boolean).join(' · ')}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
              <MoreButton open={open.roster} onClick={() => setOpen((o) => ({ ...o, roster: !o.roster }))}>
                {open.roster ? t('Ver menos') : t('Revisar jugador a jugador')}
              </MoreButton>
            </Section>
          )}

          {!boxes.length && !reading && photos.length > 0 && !calendar.length && !photos.some((p) => p.read?.known) && !stand.length && !results.length && !league.length && !rosters.length && !bracket && (
            <p className="error">{t('No he reconocido ninguna pantalla. Prueba con una foto más recta y cercana, sin reflejos.')}</p>
          )}
          <p className="small-print muted sy-note">{t('Las fotos se leen en tu dispositivo, gratis, y no se guardan ni se envían. La primera vez se descarga el lector (unos 7 MB).')}</p>
        </div>

        <div className="sy-foot">
          {done ? (
            <>
              <p className="toast-inline">✓ {done}</p>
              <button className="iamon" onClick={onClose}>{t('Cerrar')}</button>
            </>
          ) : (
            <>
              <button className="sy-discard" onClick={onClose}>{t('Descartar')}</button>
              <button className="iamon" disabled={reading || !willApply} onClick={apply}>{reading ? t('Leyendo…') : t('Aplicar todo')}</button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The bracket of the photo: first the series to look at; every score and every team can be corrected. */
function BracketReview({ franchise, read, fixed, onRead, onFix, all, onAll, on, onToggle }: {
  franchise: Franchise; read: BracketRead; fixed: FixedScores; onRead: (r: BracketRead) => void; onFix: (f: FixedScores) => void; all: boolean; onAll: () => void; on: boolean; onToggle: (on: boolean) => void;
}) {
  const missing = read.leagues.reduce((n, k) => n + SEEDS - read.seeds[k].filter(Boolean).length, 0);
  const [teams, setTeams] = useState(missing > 0);
  const { bracket, doubtful } = bracketOf(read, fixed);
  const list = allSeries(bracket).filter((s) => s.a && s.b);
  const shown = all ? list : list.filter((s) => doubtful.includes(s.key));
  return (
    <Section icon={<Trophy size={16} aria-hidden />} title={t('Playoffs')} badge={missing ? { text: missing === 1 ? t('Falta 1 equipo') : t('Faltan {n} equipos', { n: missing }), tone: 'warn' } : doubtful.length ? { text: t('{n} por revisar', { n: doubtful.length }), tone: 'warn' } : { text: t('{n} series', { n: list.length }), tone: 'ok' }}
      summary={t('Comprueba los marcadores con tu partida antes de aplicarlos.')} on={on} onToggle={onToggle}>
      <ul className="sy-series">
        {shown.map((s) => {
          const score = (side: 'x' | 'y', id: string) => (
            <select value={s[side]} aria-label={t('Victorias de {team}', { team: nameOf(franchise, id) })} onChange={(e) => {
              const n = Number(e.target.value);
              // Only one of the two can win it.
              const other = Math.min(side === 'x' ? s.y : s.x, n === s.need ? s.need - 1 : s.need);
              onFix(fixScoreOf(fixed, s, side === 'x' ? [n, other] : [other, n]));
            }}>
              {Array.from({ length: s.need + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
            </select>
          );
          return (
            <li key={s.key} className={doubtful.includes(s.key) ? 'check' : ''}>
              <small>{doubtful.includes(s.key) && <TriangleAlert size={13} aria-hidden />}{titleOf(s)}</small>
              <div><Crest franchise={franchise} id={s.a} size={24} /><span>{nameOf(franchise, s.a)}</span>{score('x', s.a!)}<i aria-hidden>-</i>{score('y', s.b!)}<span>{nameOf(franchise, s.b)}</span><Crest franchise={franchise} id={s.b} size={24} /></div>
            </li>
          );
        })}
      </ul>
      <MoreButton open={all} onClick={onAll}>{all ? t('Ver menos') : t('Ver las {n} series', { n: list.length })}</MoreButton>
      <MoreButton open={teams} onClick={() => setTeams(!teams)}>{t('Corregir los puestos')}</MoreButton>
      {teams && LEAGUE_KEYS.map((k) => (
        <div key={k}>
          <p className="sy-sum">{t(leagueName(k))}</p>
          <SeedPicks franchise={franchise} league={k} value={read.seeds[k]} onChange={(v) => onRead({ ...read, seeds: { ...read.seeds, [k]: v } })} />
        </div>
      ))}
    </Section>
  );
}

/** The contract the photo shows on top of the one you had; signing or leaving free agency changes its status. */
function contractOf(x: PhotoRead['roster'][number], old: Player | undefined, team: string | undefined): Player['contract'] {
  const was = old?.contract ?? { salary: 0, yearsLeft: 0, status: 'Firmado' as const };
  const free = team === FREE_AGENT;
  const status = free ? 'Agente libre' : was.status === 'Agente libre' ? 'Firmado' : was.status;
  return { salary: x.salary ?? was.salary, yearsLeft: free ? 0 : x.years ?? was.yearsLeft, status };
}

function Section({ icon, title, badge, summary, on, onToggle, children }: {
  icon: ReactNode; title: string; badge: { text: string; tone: 'ok' | 'warn' }; summary?: string; on: boolean; onToggle: (on: boolean) => void; children: ReactNode;
}) {
  return (
    <section className="sy-sec">
      <div className="sy-sechead">
        <span className="sy-icon">{icon}</span>
        <b>{title}</b>
        <span className={`sy-badge ${badge.tone}`}>{badge.text}</span>
        <label className="sy-apply"><input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} />{t('Aplicar')}</label>
      </div>
      {summary && <p className="sy-sum">{summary}</p>}
      <div className={on ? '' : 'sy-offsec'}>{children}</div>
    </section>
  );
}

function MoreButton({ open, onClick, children }: { open: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button className="sy-more" onClick={onClick}>
      {children}<ChevronDown size={16} className={open ? 'flip' : ''} aria-hidden />
    </button>
  );
}

const KIND_LABEL: Record<Kind, () => string> = {
  standings: () => t('Clasificación'),
  results: () => t('Resultados'),
  calendar: () => t('Calendario'),
  roster: () => t('Plantilla'),
  playoffs: () => t('Playoffs'),
  league: () => t('Resultados'),
  box: () => t('Box score'),
};
