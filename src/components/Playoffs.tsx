import { ChevronRight, ListOrdered, Minus, Plus, Trophy, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { myTeam, nickname, teamByAbbr, teamsOf } from '../league';
import { useLogos } from '../logos';
import {
  LEAGUE_KEYS, SEEDS, allSeries, buildBracket, countedGames, gamesBetween, homeField, homePattern, leagueName, nextGameDay, playedScore, playoffsEnd,
  playoffsOf, playoffsStart, saveBracket, saveSeeds, seedOrder, seedsBehind, seriesOfTeam, standingsSeeds, strayScores, useRealPlayoffs, type Bracket, type RealPlayoffGame, type Series,
} from '../playoffs';
import type { RealLine } from '../realLeague';
import { OPENING_DAY, shortDate } from '../schedule';
import type { Franchise, LeagueKey, PlayoffGame, SavePlayoffs } from '../types';
import { getLang, t } from '../i18n';
import { Ic } from './Icon';

type Rows = Record<string, [number, number]>;

/* Pieces --------------------------------------------------------------------- */

/** Team badge at any size; a dashed box while the team is not known. */
function Crest({ franchise, id, size, dim, mine }: { franchise: Franchise; id?: string; size: number; dim?: boolean; mine?: boolean }) {
  const logos = useLogos();
  const team = id ? teamByAbbr(franchise, id) : undefined;
  const box: CSSProperties = { width: size, height: size, fontSize: Math.round(size * 0.34) };
  if (!team) return <span className="po-crest none" style={box}>?</span>;
  const logo = logos[team.abbr];
  return (
    <span className={`po-crest ${logo ? 'logo' : ''} ${dim ? 'dim' : ''} ${mine ? 'mine' : ''}`} title={team.name}
      style={logo ? box : { ...box, background: team.color, boxShadow: `inset 0 -3px 0 ${team.color2}` }}>
      {logo ? <img src={logo} alt={team.abbr} draggable={false} /> : team.abbr}
    </span>
  );
}

const nameOf = (f: Franchise, id?: string) => {
  const team = id ? teamByAbbr(f, id) : undefined;
  return team ? nickname(team) : id ?? t('Por decidir');
};

export function titleOf(s: Series) {
  if (s.round === 4) return t('Serie Mundial');
  const al = s.league === 'A';
  if (s.round === 1) return al ? t('Comodines · Americana') : t('Comodines · Nacional');
  if (s.round === 2) return al ? t('Serie divisional · Americana') : t('Serie divisional · Nacional');
  return al ? t('Final de la Americana') : t('Final de la Nacional');
}

/** "Yankees 2-1 Rays", with the team given (or the one ahead) first. */
function lineOf(f: Franchise, s: Series, first?: string) {
  const flip = first ? first === s.b : s.y > s.x;
  return flip ? `${nameOf(f, s.b)} ${s.y}-${s.x} ${nameOf(f, s.a)}` : `${nameOf(f, s.a)} ${s.x}-${s.y} ${nameOf(f, s.b)}`;
}

const isIn = (s: Series, team?: string) => !!team && (s.a === team || s.b === team);
const lost = (s: Series, id?: string) => !!s.winner && s.winner !== id;

/* The bracket, drawn --------------------------------------------------------- */

interface DrawProps { franchise: Franchise; bracket: Bracket; width: number; onOpen: (s: Series) => void }

/** Line of the bracket: grey, darker once the series is decided, in your colour along your way. */
const line = (mine: boolean, done: boolean) => `po-line ${mine ? 'mine' : done ? 'done' : ''}`;

function Pill({ s, x, y, mine, flip }: { s: Series; x: number; y: number; mine: boolean; /** b is drawn on the left */ flip?: boolean }) {
  if (!s.a || !s.b || s.x + s.y === 0) return null;
  return <span className={`po-pill ${s.winner ? '' : mine ? 'mine' : 'live'}`} style={{ left: x - 19, top: y - 10 }}>{flip ? `${s.y}-${s.x}` : `${s.x}-${s.y}`}</span>;
}

/** Phones: the American League at the top going down, the National at the bottom going up, the World Series in the middle. */
function VerticalBracket({ franchise, bracket, width: W, onOpen }: DrawProps) {
  const me = myTeam(franchise)?.abbr;
  const col = W / 6;
  const size = Math.min(38, Math.floor(col) - 10);
  const row = size + 30;
  const middle = 28;
  const half = 20 + row * 3 + size;
  const lines: ReactNode[] = [];
  const nodes: ReactNode[] = [];
  const final = bracket.final;
  // Where a and b go in each series, in columns. The 1st and 2nd seeds wait at the sides, in the second row.
  const places: [number, number][][] = [[[1.5, 2.5], [3.5, 4.5]], [[0.5, 2], [5.5, 4]], [[1.25, 4.75]]];

  const draw = (k: LeagueKey) => {
    const top = k === 'A';
    const y0 = top ? 20 : half + middle + row * 3;
    const yOf = (r: number) => y0 + (top ? 1 : -1) * r * row;
    bracket.rounds[k].forEach((list, r) => list.forEach((s, i) => {
      const y = yOf(r);
      const from = top ? y + size : y;
      const to = top ? yOf(r + 1) : yOf(r + 1) + size;
      const mid = (from + to) / 2;
      const xs = places[r][i].map((c) => c * col);
      const cx = (xs[0] + xs[1]) / 2;
      ([s.a, s.b] as const).forEach((id, n) => {
        const mine = !!id && id === me;
        lines.push(<path key={`${s.key}${n}`} d={`M${xs[n]} ${from}V${mid}H${cx}`} className={line(mine, !!id && s.winner === id)} />);
        nodes.push(<span key={`${s.key}${n}`} className="po-at" style={{ left: xs[n] - size / 2, top: y }}><Crest franchise={franchise} id={id} size={size} dim={lost(s, id)} mine={mine} /></span>);
        const seed = r === 0 ? [[4, 5], [3, 6]][i][n] : r === 1 && n === 0 ? i + 1 : null;
        if (seed) nodes.push(<span key={`${s.key}${n}n`} className="po-seed" style={{ left: xs[n] - 12, top: top ? y - 16 : y + size + 5 }}>{seed}</span>);
      });
      lines.push(<path key={`${s.key}w`} d={`M${cx} ${mid}V${to}`} className={line(!!s.winner && s.winner === me, !!s.winner)} />);
      nodes.push(<Pill key={`${s.key}p`} s={s} x={cx} y={mid} mine={isIn(s, me)} flip={xs[0] > xs[1]} />);
      if (s.a && s.b) {
        const left = Math.min(...xs) - size / 2 - 3;
        nodes.push(<SeriesButton key={`${s.key}b`} label={`${titleOf(s)}: ${lineOf(franchise, s)}`} onClick={() => onOpen(s)}
          style={{ left, top: top ? y - 3 : mid - 11, width: Math.abs(xs[1] - xs[0]) + size + 6, height: size + Math.abs(mid - from) + 14 }} />);
      }
    }));
    // The league champion.
    const id = top ? final.a : final.b;
    nodes.push(<span key={`${k}champion`} className="po-at" style={{ left: W / 2 - size / 2, top: yOf(3) }}><Crest franchise={franchise} id={id} size={size} dim={lost(final, id)} mine={!!id && id === me} /></span>);
  };
  draw('A');
  draw('N');
  const cy = half + middle / 2;
  const H = half * 2 + middle;
  return (
    <div className="po-draw" style={{ width: W, height: H }}>
      <svg width={W} height={H} aria-hidden>{lines}</svg>
      {nodes}
      <Pill s={final} x={W / 2} y={cy} mine={isIn(final, me)} />
      {final.a && final.b && <SeriesButton label={`${t('Serie Mundial')}: ${lineOf(franchise, final)}`} onClick={() => onOpen(final)} style={{ left: W / 2 - 28, top: cy - 14 - size, width: 56, height: size * 2 + 28 }} />}
      <b className="po-side" style={{ top: cy - 32 }}>{t('Americana')} <i>↑</i></b>
      <b className="po-side" style={{ top: cy + 12 }}>{t('Nacional')} <i>↓</i></b>
      <span className="po-finals" style={{ top: cy - 16 }}><b>🏆 {t('Serie Mundial')}</b>{final.winner && <small>{nameOf(franchise, final.winner)}</small>}</span>
    </div>
  );
}

function SeriesButton({ label, onClick, style }: { label: string; onClick: () => void; style: CSSProperties }) {
  return <button type="button" className="po-hit" aria-label={label} title={label} onClick={onClick} style={style} />;
}

/** Tablet and PC: the American League on the left, the National on the right, the World Series in the middle. */
function WideBracket({ franchise, bracket, width: W, onOpen }: DrawProps) {
  const me = myTeam(franchise)?.abbr;
  const cw = W / 7;
  const bw = cw - 14;
  const top = 30;
  const H = 250;
  const yOf = (r: number, i: number) => (r === 2 ? (top + H) / 2 : top + ((i + 0.5) * (H - top)) / 2);
  const lines: ReactNode[] = [];
  const boxes: ReactNode[] = [];
  const box = (s: Series, column: number, y: number) => {
    const rowOf = (id: string | undefined, wins: number) => {
      const name = nameOf(franchise, id);
      return (
        <span className={`po-row ${lost(s, id) ? 'out' : ''} ${id && id === me ? 'me' : ''}`}>
          <Crest franchise={franchise} id={id} size={24} dim={lost(s, id)} />
          {id && bw >= 105 && <small>{bracket.seedOf[id]}</small>}
          <span>{!id ? '–' : bw < 125 || (bw < 160 && name.length > 9) ? id : name}</span>
          <b>{s.a && s.b ? wins : ''}</b>
        </span>
      );
    };
    boxes.push(
      <button key={s.key} type="button" disabled={!s.a || !s.b} onClick={() => onOpen(s)} className={`po-box ${isIn(s, me) ? 'mine' : ''}`}
        aria-label={s.a && s.b ? `${titleOf(s)}: ${lineOf(franchise, s)}` : titleOf(s)} style={{ left: column * cw + 7, top: y - 34, width: bw }}>
        {rowOf(s.a, s.x)}{rowOf(s.b, s.y)}
      </button>,
    );
  };
  for (const k of LEAGUE_KEYS) {
    const left = k === 'A';
    bracket.rounds[k].forEach((list, r) => list.forEach((s, i) => {
      const column = left ? r : 6 - r;
      const y = yOf(r, i);
      box(s, column, y);
      // A wild card winner is the lower team of its next box.
      const y2 = r === 0 ? y + 17 : yOf(2, 0) + (r === 1 ? (i ? 17 : -17) : 0);
      const y1 = r === 0 ? y + 17 : y;
      const x1 = left ? column * cw + 7 + bw : column * cw + 7;
      const x2 = left ? x1 + 14 : x1 - 14;
      lines.push(<path key={s.key} d={`M${x1} ${y1}H${(x1 + x2) / 2}V${y2}H${x2}`} className={line(s.winner ? s.winner === me : isIn(s, me), !!s.winner)} />);
    }));
  }
  const middle = yOf(2, 0);
  box(bracket.final, 3, middle);
  const heads = [t('Comodines'), t('Divisional'), t('Final Americana'), t('Serie Mundial'), t('Final Nacional'), t('Divisional'), t('Comodines')];
  return (
    <div className="po-draw" style={{ width: W, height: H }}>
      <svg width={W} height={H} aria-hidden>{lines}</svg>
      {heads.map((h, i) => <span key={i} className="po-head" style={{ left: i * cw, width: cw }}>{h}</span>)}
      <span className="po-cup" style={{ left: 3 * cw, width: cw, top: middle - (bracket.final.winner ? 86 : 74) }}><i>🏆</i>{bracket.final.winner && <b>{nameOf(franchise, bracket.final.winner)}</b>}</span>
      {boxes}
    </div>
  );
}

function BracketPanel(props: Omit<DrawProps, 'width'>) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    const o = new ResizeObserver(update);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return (
    <section className="st-card po-panel">
      <div ref={ref}>{width > 0 && (width < 600 ? <VerticalBracket {...props} width={Math.min(width, 460)} /> : <WideBracket {...props} width={width} />)}</div>
    </section>
  );
}

/* The views ------------------------------------------------------------------ */

const formatText = () => t('Comodines al mejor de 3, serie divisional al mejor de 5 y el resto al mejor de 7. Los dos primeros de cada liga descansan en la primera ronda.');

/** The real bracket up to the day of your save; before the playoffs, the one the real standings would give that day. */
export function RealPlayoffs({ franchise, lines }: { franchise: Franchise; lines: RealLine[] }) {
  const day = franchise.currentDate ?? OPENING_DAY;
  const real = useRealPlayoffs(franchise.season, day);
  const [open, setOpen] = useState<string | null>(null);
  const today = useMemo(() => {
    const teams = teamsOf(franchise);
    const seeds = { A: seedOrder(lines, teams, 'A'), N: seedOrder(lines, teams, 'N') };
    return seeds.A.length && seeds.N.length ? buildBracket(seeds, () => undefined) : null;
  }, [franchise.teams, lines]);
  const bracket = real?.bracket ?? today;
  if (!bracket) return <p className="st-note">{t('El cuadro sale cuando todos los equipos han jugado algún partido real antes de tu día.')}</p>;
  const shown = open ? allSeries(bracket).find((s) => s.key === open && s.a && s.b) : undefined;
  return (
    <>
      <BracketPanel franchise={franchise} bracket={bracket} onOpen={(s) => setOpen(s.key)} />
      <p className="st-note">{!real && `${t('Así quedaría si la liga real acabara en tu día.')} `}{formatText()} {t('Fuente: MLB Stats API')}</p>
      {shown && (
        <Sheet title={titleOf(shown)} onClose={() => setOpen(null)}>
          <Scoreboard franchise={franchise} s={shown} bracket={bracket} />
          <RealGames franchise={franchise} s={shown} games={real?.games[shown.key] ?? []} />
        </Sheet>
      )}
    </>
  );
}

function RealGames({ franchise, s, games }: { franchise: Franchise; s: Series; games: RealPlayoffGame[] }) {
  return (
    <ol className="po-games">
      {games.map(([date, x, y, aHome], i) => {
        const [away, home, ar, hr] = aHome ? [s.b!, s.a!, y, x] : [s.a!, s.b!, x, y];
        return (
          <li key={date + i}>
            <div className="po-game">
              <b>{t('Partido {n}', { n: i + 1 })}</b><small>{shortDate(date)}</small>
              <span className={ar > hr ? 'won' : ''}>{nameOf(franchise, away)} {ar}</span>
              <span className={hr > ar ? 'won' : ''}>@{nameOf(franchise, home)} {hr}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Your save's bracket: seeds from its standings, your series game by game, the others by score. */
export function MyPlayoffs({ franchise, rows, onChange }: { franchise: Franchise; rows?: Rows; onChange: (f: Franchise) => void }) {
  const me = myTeam(franchise)?.abbr;
  const saved = playoffsOf(franchise);
  const seeds = useMemo(() => saveSeeds(saved, rows, teamsOf(franchise)), [saved, rows, franchise.teams]);
  const bracket = useMemo(() => saveBracket(saved, seeds), [saved, seeds]);
  const real = useRealPlayoffs(franchise.season, franchise.currentDate ?? OPENING_DAY);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const save = (patch: Partial<SavePlayoffs>) => onChange({ ...franchise, playoffs: { ...saved, ...patch } });
  const teams = teamsOf(franchise);
  const now = standingsSeeds(saved, rows, teams);
  const follow = { seeds: now, auto: true, seen: undefined };
  // The standings changed after the seeds were set.
  const behind = seedsBehind(saved, rows, teams);
  const stray = strayScores(bracket, saved);
  const lose = behind.length ? strayScores(saveBracket(saved, now), saved).length - stray.length : 0;
  const moved = behind.flatMap((k) => now[k].flatMap((id, i) => (id && seeds[k][i] !== id ? [`${nameOf(franchise, id)} ${i + 1}${getLang() === 'es' ? '.º' : ''}`] : [])));

  const seedsSheet = editing && (
    <SeedsSheet franchise={franchise} seeds={seeds} onSave={(s) => save({ seeds: s, auto: false, seen: now })}
      onReset={franchise.playoffs ? () => onChange({ ...franchise, playoffs: undefined }) : undefined} onClose={() => setEditing(false)} />
  );
  if (!LEAGUE_KEYS.some((k) => seeds[k].some(Boolean))) {
    return (
      <>
        <section className="st-card st-empty">
          <h2>{t('El cuadro sale de tu clasificación')}</h2>
          <p>{t('Lee una foto de la clasificación completa de cada liga o pon tú los seis puestos.')}</p>
          <button className="tool" onClick={() => setEditing(true)}><Ic as={ListOrdered} />{t('Poner los puestos')}</button>
        </section>
        {seedsSheet}
      </>
    );
  }

  const mine = seriesOfTeam(bracket, me);
  const incomplete = LEAGUE_KEYS.some((k) => Array.from({ length: SEEDS }, (_, i) => seeds[k][i]).some((id) => !id));
  const shown = open ? allSeries(bracket).find((s) => s.key === open && s.a && s.b) : undefined;
  // Series won by the same team, in the same round, as in real life (up to your day).
  const realDone = real ? allSeries(real.bracket).filter((s) => s.winner) : [];
  const compared = allSeries(bracket).filter((s) => s.winner && realDone.some((r) => r.key === s.key));
  const same = compared.filter((s) => realDone.some((r) => r.round === s.round && r.winner === s.winner)).length;

  return (
    <>
      {behind.length > 0 && (
        <section className="po-behind" role="status">
          <b>{t('Tu clasificación ha cambiado y el cuadro no')}</b>
          <p>{t('En tu clasificación, ahora: {teams}.', { teams: moved.join(', ') })}</p>
          {lose > 0 && <p>{lose === 1 ? t('1 marcador que pusiste es de un cruce que cambia y dejará de contar.') : t('{n} marcadores que pusiste son de cruces que cambian y dejarán de contar.', { n: lose })}</p>}
          <div>
            <button type="button" className="po-cta" onClick={() => save(follow)}>{t('Actualizar el cuadro')}</button>
            <button type="button" onClick={() => save({ seen: now })}>{t('Dejarlo así')}</button>
          </div>
        </section>
      )}
      <BracketPanel franchise={franchise} bracket={bracket} onOpen={(s) => setOpen(s.key)} />
      {mine && <MySeries franchise={franchise} s={mine} onOpen={() => setOpen(mine.key)} />}
      <p className="st-note">
        {(!saved.seeds || saved.auto) && `${t('El cuadro sigue tu clasificación, también si la corriges después.')} `}
        {stray.length > 0 && `${t('No cuentan, porque esos equipos ya no se cruzan: {list}.', { list: stray.map((v) => `${nameOf(franchise, v.a)} ${v.x}-${v.y} ${nameOf(franchise, v.b)}`).join(', ') })} `}
        {incomplete && `${t('Faltan equipos: completa tu clasificación o corrige los puestos.')} `}
        {formatText()} {t('Toca una serie para apuntarla.')}
      </p>
      {compared.length > 0 && <p className="st-note">{t('Como en la realidad: {n} de {total} series las gana el mismo equipo en la misma ronda.', { n: same, total: compared.length })}</p>}
      <p className="st-note"><button className="st-link" onClick={() => setEditing(true)}>{t('Corregir los puestos')}</button></p>
      {shown && <SeriesEditor key={shown.key} franchise={franchise} s={shown} bracket={bracket} seeds={seeds} rows={rows} onChange={onChange} onClose={() => setOpen(null)} />}
      {seedsSheet}
    </>
  );
}

/** The sheet of a series, saving what you note in it. */
function SeriesEditor({ franchise, s, bracket, seeds, rows, onChange, onClose }: {
  franchise: Franchise; s: Series; bracket: Bracket; seeds: Record<LeagueKey, string[]>; rows?: Rows; onChange: (f: Franchise) => void; onClose: () => void;
}) {
  const saved = playoffsOf(franchise);
  // Noting a result keeps the seeds, but the bracket goes on following the standings unless you corrected them.
  const save = (patch: Partial<SavePlayoffs>) => onChange({ ...franchise, playoffs: { ...saved, ...{ seeds, auto: saved.seeds ? saved.auto : true }, ...patch } });
  return (
    <SeriesSheet franchise={franchise} s={s} bracket={bracket} rows={rows} onClose={onClose}
      onScore={(x, y) => {
        const series = { ...saved.series };
        if (x + y === 0) delete series[s.key];
        else series[s.key] = { a: s.a!, b: s.b!, x, y };
        save({ series });
      }}
      onGames={(games) => {
        // Noted game by game: the typed score no longer counts.
        const { [s.key]: _, ...series } = saved.series ?? {};
        save({ series, games });
      }} />
  );
}

/** A series of your bracket by its key, to note it from Game Day. */
export function MySeriesSheet({ franchise, seriesKey, rows, onChange, onClose }: { franchise: Franchise; seriesKey: string; rows?: Rows; onChange: (f: Franchise) => void; onClose: () => void }) {
  const saved = playoffsOf(franchise);
  const seeds = saveSeeds(saved, rows, teamsOf(franchise));
  const bracket = saveBracket(saved, seeds);
  const s = allSeries(bracket).find((x) => x.key === seriesKey && x.a && x.b);
  return s ? <SeriesEditor franchise={franchise} s={s} bracket={bracket} seeds={seeds} rows={rows} onChange={onChange} onClose={onClose} /> : null;
}

/** Where your team is: its series and what to do next. */
function MySeries({ franchise, s, onOpen }: { franchise: Franchise; s: Series; onOpen: () => void }) {
  const me = myTeam(franchise)!.abbr;
  const ready = !!s.a && !!s.b;
  return (
    <section className="st-card po-mine">
      <Crest franchise={franchise} id={me} size={34} />
      <div>
        <b>{ready ? lineOf(franchise, s, me) : nameOf(franchise, me)}</b>
        <small>
          {titleOf(s)}
          {s.winner && ` · ${s.winner !== me ? t('Eliminado') : s.round === 4 ? `🏆 ${t('Campeones')}` : t('Pasa de ronda')}`}
          {!ready && ` · ${t('Esperando rival')}`}
        </small>
      </div>
      {ready && <button className={s.winner ? '' : 'po-cta'} onClick={onOpen}>{s.winner ? t('Ver') : t('Apuntar resultado')}</button>}
    </section>
  );
}

/** Agenda card while your save is in the playoffs. */
export function PlayoffsCard({ franchise, rows, onOpen, onPreview }: { franchise: Franchise; rows?: Rows; onOpen: () => void; /** Opens your next game in Game Day */ onPreview?: () => void }) {
  const me = myTeam(franchise)?.abbr;
  const saved = playoffsOf(franchise);
  const seeds = saveSeeds(saved, rows, teamsOf(franchise));
  const known = LEAGUE_KEYS.some((k) => seeds[k].some(Boolean));
  const mine = known ? seriesOfTeam(saveBracket(saved, seeds), me) : undefined;
  return (
    <section className="card po-agenda">
      <h3 className="sectiontitle"><Ic as={Trophy} />{t('Playoffs')}</h3>
      {mine ? <MySeries franchise={franchise} s={mine} onOpen={onOpen} />
        : <p className="muted">{known ? t('Tu equipo no está en el cuadro. Puedes apuntar las series de los demás.') : t('Completa la clasificación de tu partida y la app monta el cuadro.')}</p>}
      {onPreview && mine?.a && mine.b && !mine.winner && <button className="st-more" onClick={onPreview}>{t('Previa del partido')} ›</button>}
      <button className="st-more" onClick={onOpen}>{t('Ver el cuadro')} ›</button>
    </section>
  );
}

/* Sheets --------------------------------------------------------------------- */

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="modal top hw" onClick={onClose}>
      <div className="sheet po-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="calhead"><h2>{title}</h2><button type="button" className="ghost-dark close" onClick={onClose} aria-label={t('Cerrar')}><X size={20} aria-hidden /></button></div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Both teams with the score between them. */
function Scoreboard({ franchise, s, bracket, first }: { franchise: Franchise; s: Series; bracket: Bracket; first?: string }) {
  const flip = first === s.b;
  const [l, r] = flip ? [s.b!, s.a!] : [s.a!, s.b!];
  const [x, y] = flip ? [s.y, s.x] : [s.x, s.y];
  const side = (id: string) => (
    <div><Crest franchise={franchise} id={id} size={46} dim={lost(s, id)} /><b>{nameOf(franchise, id)}</b><small>{t('Puesto {n}', { n: bracket.seedOf[id] })}</small></div>
  );
  return (
    <>
      <div className="po-score">{side(l)}<strong>{x}–{y}</strong>{side(r)}</div>
      <p className="po-state">{s.winner ? t('Serie para {team}', { team: nameOf(franchise, s.winner) }) : t('Al mejor de {n}', { n: s.need * 2 - 1 })}</p>
    </>
  );
}

function SeriesSheet({ franchise, s, bracket, rows, onScore, onGames, onClose }: {
  franchise: Franchise; s: Series; bracket: Bracket; rows?: Rows; onScore: (x: number, y: number) => void; onGames: (g: PlayoffGame[]) => void; onClose: () => void;
}) {
  const me = myTeam(franchise)?.abbr;
  const mine = isIn(s, me);
  const rival = s.a === me ? s.b! : s.a!;
  const noted = mine ? playedScore(gamesBetween(playoffsOf(franchise), me!, rival), s.need) : [0, 0];
  /** The score was typed, not worked out from your games. */
  const byHand = mine && s.x + s.y > noted[0] + noted[1];
  const [scoreOnly, setScoreOnly] = useState(!mine || byHand);
  const first = mine ? me : undefined;
  return (
    <Sheet title={titleOf(s)} onClose={onClose}>
      <Scoreboard franchise={franchise} s={s} bracket={bracket} first={first} />
      {scoreOnly ? (
        <>
          <ScoreEditor franchise={franchise} s={s} first={first} onSave={(x, y) => { onScore(x, y); onClose(); }} />
          {mine && (
            <button type="button" className="st-link po-switch" onClick={() => { if (byHand) onScore(0, 0); setScoreOnly(false); }}>
              {byHand ? t('Olvidar este marcador y apuntar partido a partido') : t('Apuntar partido a partido')}
            </button>
          )}
        </>
      ) : (
        <>
          <GameList franchise={franchise} s={s} bracket={bracket} me={me!} rival={rival} rows={rows} onGames={onGames} />
          <button type="button" className="st-link po-switch" onClick={() => setScoreOnly(true)}>{t('Poner solo el marcador de la serie')}</button>
        </>
      )}
    </Sheet>
  );
}

/** Score of a series without its games: one win at a time, or straight to how it ended. */
function ScoreEditor({ franchise, s, first, onSave }: { franchise: Franchise; s: Series; first?: string; onSave: (x: number, y: number) => void }) {
  const [x, setX] = useState(s.x);
  const [y, setY] = useState(s.y);
  const need = s.need;
  const teams = [{ id: s.a!, value: x, set: setX, other: y, setOther: setY }, { id: s.b!, value: y, set: setY, other: x, setOther: setX }];
  if (first === s.b) teams.reverse();
  const winner = x >= need ? s.a : y >= need ? s.b : undefined;
  return (
    <div className="po-editor">
      {teams.map((m) => {
        const name = nameOf(franchise, m.id);
        return (
          <div key={m.id} className="po-team">
            <div>
              <Crest franchise={franchise} id={m.id} size={28} /><b>{name}</b>
              <button type="button" disabled={m.value === 0} aria-label={t('Una victoria menos para {team}', { team: name })} onClick={() => m.set(m.value - 1)}><Minus size={16} aria-hidden /></button>
              <strong>{m.value}</strong>
              <button type="button" disabled={m.value >= need || (m.value === need - 1 && m.other >= need)} aria-label={t('Una victoria más para {team}', { team: name })} onClick={() => m.set(m.value + 1)}><Plus size={16} aria-hidden /></button>
            </div>
            <div>
              <small>{t('Ganan')}</small>
              {Array.from({ length: need }, (_, i) => {
                const on = m.value === need && m.other === i;
                return <button key={i} type="button" className={on ? 'on' : ''} aria-pressed={on} aria-label={`${name} ${need}-${i}`} onClick={() => { m.set(need); m.setOther(i); }}>{need}-{i}</button>;
              })}
            </div>
          </div>
        );
      })}
      <button type="button" className="iamon" onClick={() => onSave(x, y)}>{winner ? t('Guardar: serie para {team}', { team: nameOf(franchise, winner) }) : t('Guardar')}</button>
    </div>
  );
}

/** Your series: each game with where it is played and its score. */
function GameList({ franchise, s, bracket, me, rival, rows, onGames }: {
  franchise: Franchise; s: Series; bracket: Bracket; me: string; rival: string; rows?: Rows; onGames: (g: PlayoffGame[]) => void;
}) {
  const saved = playoffsOf(franchise);
  // Games against a team you no longer meet do not take a day: one noted that same day replaces them.
  const counted = countedGames(bracket, saved);
  const all = saved.games ?? [];
  const played = gamesBetween(saved, me, rival);
  const others = all.filter((g) => !((g.team === me && g.rival === rival) || (g.team === rival && g.rival === me)));
  const taken = new Set(counted.filter((g) => g.team === me || g.rival === me).map((g) => g.date));
  const host = homeField(s, bracket, rows);
  const [editing, setEditing] = useState<number | null>(null);
  return (
    <ol className="po-games">
      {homePattern(s.round).map((hostsHome, i) => {
        const g = played[i] as PlayoffGame | undefined;
        if (!g && s.winner) return null;
        const next = i === played.length;
        const home = g ? !g.away : host === undefined ? undefined : hostsHome === (host === me);
        const sure = i < s.need + Math.min(s.x, s.y);
        return (
          <li key={i}>
            <div className="po-game">
              <b>{t('Partido {n}', { n: i + 1 })}</b>
              <small>{home === undefined ? '' : home ? t('En casa') : t('Fuera')}{g && ` · ${shortDate(g.date)}`}</small>
              {g ? (
                <button type="button" className={`po-result ${g.runs > g.rivalRuns ? 'w' : 'l'}`} onClick={() => setEditing(editing === i ? null : i)}>{g.runs > g.rivalRuns ? t('G') : t('P')} {g.runs}-{g.rivalRuns}</button>
              ) : next ? (
                editing !== i && <button type="button" className="po-cta" onClick={() => setEditing(i)}>{t('Apuntar resultado')}<ChevronRight size={16} aria-hidden /></button>
              ) : <small>{sure ? t('Por jugar') : t('Si hace falta')}</small>}
            </div>
            {editing === i && (g || next) && (
              <GameForm key={g?.date ?? 'new'} franchise={franchise} rival={rival} game={g} home={home ?? true}
                day={g?.date ?? nextGameDay({ ...saved, games: counted }, franchise.season, me, rival, s.round, franchise.currentDate)}
                taken={(d) => d !== g?.date && taken.has(d)}
                onDelete={g && (() => { onGames([...others, ...played.filter((x) => x !== g)]); setEditing(null); })}
                onSave={(v) => { onGames([...others.filter((x) => counted.includes(x) || x.date !== v.date), ...played.filter((x) => x !== g), { ...v, team: me, rival }]); setEditing(null); }} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function GameForm({ franchise, rival, game, day: firstDay, home: firstHome, taken, onSave, onDelete }: {
  franchise: Franchise; rival: string; game?: PlayoffGame; day: string; home: boolean; /** There is another game that day. */ taken: (day: string) => boolean;
  onSave: (g: Pick<PlayoffGame, 'date' | 'away' | 'runs' | 'rivalRuns'>) => void; onDelete?: () => void;
}) {
  const [day, setDay] = useState(firstDay);
  const [home, setHome] = useState(firstHome);
  const [us, setUs] = useState(game ? String(game.runs) : '');
  const [them, setThem] = useState(game ? String(game.rivalRuns) : '');
  const from = playoffsStart(franchise.season);
  const to = playoffsEnd(franchise.season);
  const busy = taken(day);
  const dayOk = day >= from && day <= to && !busy;
  const typed = us !== '' && them !== '';
  const valid = typed && us !== them && dayOk;
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 2);
  return (
    <form className="po-form" onSubmit={(e) => { e.preventDefault(); if (valid) onSave({ date: day, away: !home, runs: Number(us), rivalRuns: Number(them) }); }}>
      <label>{t('Tus carreras')}<input autoFocus inputMode="numeric" autoComplete="off" value={us} onChange={(e) => setUs(digits(e.target.value))} /></label>
      <label>{nameOf(franchise, rival)}<input inputMode="numeric" autoComplete="off" value={them} onChange={(e) => setThem(digits(e.target.value))} /></label>
      <label>{t('Día')}<input type="date" min={from} max={to} value={day} onChange={(e) => setDay(e.target.value)} /></label>
      <label>{t('Dónde')}<select value={home ? 'h' : 'a'} onChange={(e) => setHome(e.target.value === 'h')}><option value="h">{t('En casa')}</option><option value="a">{t('Fuera')}</option></select></label>
      {typed && us === them && <p className="error">{t('En béisbol no hay empates: revisa el marcador.')}</p>}
      {!dayOk && <p className="error">{busy ? t('Ese día ya tienes otro partido.') : t('Ese día no es de playoffs.')}</p>}
      <div>
        {onDelete && <button type="button" className="danger" onClick={onDelete}>{t('Borrar')}</button>}
        <button type="submit" className="po-cta" disabled={!valid}>{t('Guardar')}</button>
      </div>
    </form>
  );
}

/** The seeds of both leagues, to correct a tie the standings cannot break or to type them. */
function SeedsSheet({ franchise, seeds, onSave, onReset, onClose }: {
  franchise: Franchise; seeds: Record<LeagueKey, string[]>; onSave: (s: Record<LeagueKey, string[]>) => void;
  /** Forgets seeds, scores and games: the bracket follows the standings again. */ onReset?: () => void; onClose: () => void;
}) {
  const [league, setLeague] = useState<LeagueKey>(myTeam(franchise)?.league === leagueName('N') ? 'N' : 'A');
  const [asking, setAsking] = useState(false);
  const full = (k: LeagueKey) => Array.from({ length: SEEDS }, (_, i) => seeds[k][i] ?? '');
  const [value, setValue] = useState<Record<LeagueKey, string[]>>({ A: full('A'), N: full('N') });
  const list = teamsOf(franchise).filter((x) => x.league === leagueName(league)).sort((a, b) => nickname(a).localeCompare(nickname(b)));
  // Choosing a team that already has a seed swaps the two.
  const pick = (i: number, id: string) => setValue((v) => {
    const next = [...v[league]];
    const at = id ? next.indexOf(id) : -1;
    if (at >= 0) next[at] = next[i];
    next[i] = id;
    return { ...v, [league]: next };
  });
  return (
    <Sheet title={t('Puestos de playoffs')} onClose={onClose}>
      <p className="calsub">{t('Del 1 al 3, los campeones de división; del 4 al 6, los comodines. Si dos equipos están empatados, ponlos en el orden que sale en tu partida.')}</p>
      <div className="st-modes" role="tablist">
        {LEAGUE_KEYS.map((k) => <button key={k} type="button" role="tab" aria-selected={league === k} className={league === k ? 'on' : ''} onClick={() => setLeague(k)}>{t(leagueName(k))}</button>)}
      </div>
      {value[league].map((id, i) => (
        <label key={i} className="po-pick">
          <span>{i + 1}</span><Crest franchise={franchise} id={id || undefined} size={28} />
          <select value={id} onChange={(e) => pick(i, e.target.value)} aria-label={t('Puesto {n}', { n: i + 1 })}>
            <option value="">–</option>
            {list.map((x) => <option key={x.abbr} value={x.abbr}>{nickname(x)}</option>)}
          </select>
        </label>
      ))}
      {asking ? (
        <>
          <p className="muted">{t('Se borrarán los puestos, los marcadores y los partidos de playoffs que has apuntado.')}</p>
          <div className="po-foot"><button type="button" onClick={() => setAsking(false)}>{t('Cancelar')}</button><button type="button" className="danger" onClick={() => { onReset?.(); onClose(); }}>{t('Reiniciar el cuadro')}</button></div>
        </>
      ) : (
        <div className="po-foot">
          {onReset && <button type="button" className="danger" onClick={() => setAsking(true)}>{t('Empezar de nuevo')}</button>}
          <button type="button" className="po-cta" onClick={() => { onSave(value); onClose(); }}>{t('Guardar')}</button>
        </div>
      )}
    </Sheet>
  );
}
