import { ArrowRight, Check, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { myTeam, nickname, teamByAbbr, teamsOf } from '../league';
import {
  doMove, indexMoves, isKeyMove, loadDraft, loadMoves, movedPlayers, moveTitle, skipMove, teamsIn, undoMove,
  type DraftFile, type Extra, type Move, type MovesFile, type MoveIndex, type MoveStatus, type Retirement, type Single,
} from '../moves';
import { notify } from '../notices';
import { norm } from '../realLineups';
import { OPENING_DAY, monthName, shortDate } from '../schedule';
import { FREE_AGENT, isRetired, type Franchise, type Player } from '../types';
import { t } from '../i18n';
import { TradeAssistant } from './Market';
import TeamBadge from './TeamBadge';
import RumorsView from './RumorsView';
import SectionTabs from './SectionTabs';
import { useNewRumors } from '../hooks/useNewRumors';
import { hasLiveRumors, readRumors } from '../rumors';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void }
/** What Traspasos or Fichajes opens on: the whole list, only what is still to be done, the rumors or the evaluator. */
export type MovesView = 'done' | 'rumors' | 'pending' | 'evaluate' | 'gems';
export type MovesSection = 'trades' | 'signings' | 'retirements';
type StatusFilter = 'all' | 'pending' | 'done';

const PAGE = 40;
const EXTRA: Record<Extra, string> = { cash: 'dinero', ptbnl: 'jugador por definir', intl: 'dinero para fichajes internacionales', other: 'otras compensaciones' };
const KIND: Record<Single['k'], string> = { s: 'Agente libre', w: 'Waivers', r: 'Despido', f: 'Agente libre' };
const LEVEL = ['Menor', 'Importante', 'Bombazo'];
const CAREER = ['Veterano', 'All-Star', 'Leyenda'];

/** Traspasos: the real ones to copy in the save, the rumors of the real league and the evaluator of your own. */
export function Trades({ franchise, onChange, onSelect, onAdd, initialView = 'done' }: Props & { onSelect: (p: Player) => void; onAdd: (team: string) => void; initialView?: MovesView }) {
  // Rumors only exist for the season being played now.
  const hasRumors = hasLiveRumors(franchise);
  const [view, setView] = useState<'done' | 'rumors' | 'evaluate'>(initialView === 'evaluate' || initialView === 'gems' ? 'evaluate' : initialView === 'rumors' && hasRumors ? 'rumors' : 'done');
  const [team, setTeam] = useState('');
  const [search, setSearch] = useState(''); // player of a rumor that came true
  const newRumors = useNewRumors(hasRumors);
  const file = useFile<MovesFile>(loadMoves);
  // Kept here so a trade being built survives a look at the real ones.
  const [give, setGive] = useState<string[]>([]);
  const [get, setGet] = useState<Player[]>([]);
  const done = (file?.moves ?? []).filter((m) => m.k === 't').length;
  const total = hasRumors ? readRumors()?.items.length ?? 0 : 0;
  return (
    <>
      <Intro title={t('Traspasos de 2026')} text={t('Los traspasos reales con su fecha, por si quieres copiarlos en tu partida, los rumores y un asistente para valorar los tuyos.')} />
      <SectionTabs active={view}><div className="segmented mkswitch rmswitch">
        <button className={view === 'done' ? 'on' : ''} aria-pressed={view === 'done'} onClick={() => { setView('done'); setSearch(''); }}>{t('Hechos')} {done > 0 && <small>{done}</small>}</button>
        {hasRumors && (
          <button className={view === 'rumors' ? 'on' : ''} aria-pressed={view === 'rumors'} onClick={() => setView('rumors')}>
            {t('Rumores')} {view !== 'rumors' && newRumors > 0 ? <small className="new">{newRumors === 1 ? t('1 nuevo') : t('{n} nuevos', { n: newRumors })}</small> : total > 0 && <small>{total}</small>}
          </button>
        )}
        <button className={view === 'evaluate' ? 'on' : ''} aria-pressed={view === 'evaluate'} onClick={() => setView('evaluate')}>{t('Evaluar')}</button>
      </div></SectionTabs>
      {view === 'evaluate' && <TradeAssistant franchise={franchise} onChange={onChange} onSelect={onSelect} onAdd={onAdd} give={give} setGive={setGive} get={get} setGet={setGet} initialView={initialView === 'gems' ? 'gems' : 'trade'} />}
      {view === 'rumors' && <RumorsView franchise={franchise} moves={file?.moves ?? NO_MOVES} onOpenTrade={(player) => { setSearch(player); setTeam(''); setView('done'); }} />}
      {view === 'done' && <MoveList view="trades" franchise={franchise} onChange={onChange} team={team} setTeam={setTeam} search={search} pendingOnly={initialView === 'pending'} />}
    </>
  );
}

/** Fichajes: real signings, waivers and releases, to copy them in the save. */
export function Signings({ franchise, onChange, initialView = 'done' }: Props & { initialView?: MovesView }) {
  const [team, setTeam] = useState('');
  return (
    <>
      <Intro title={t('Fichajes de 2026')} text={t('Los fichajes, waivers y despidos reales, con su fecha. Al marcar «Hecho», la app lleva a los jugadores a su nuevo equipo.')} />
      <MoveList view="signings" franchise={franchise} onChange={onChange} team={team} setTeam={setTeam} search="" pendingOnly={initialView === 'pending'} />
    </>
  );
}

/** Retiradas: the real ones of the season and its winter. A retired player leaves his team, or the free agents. */
export function Retirements({ franchise, onChange, initialView = 'done' }: Props & { initialView?: MovesView }) {
  const [team, setTeam] = useState('');
  return (
    <>
      <Intro title={t('Retiradas de 2026')} text={t('Los jugadores que se han retirado de verdad. Al marcar «Hecho», la app los quita de su equipo o de los agentes libres. Si en tu partida siguen en activo, omítelos.')} />
      <MoveList view="retirements" franchise={franchise} onChange={onChange} team={team} setTeam={setTeam} search="" pendingOnly={initialView === 'pending'} />
      <p className="muted small">{t('Para retirar a otro jugador por tu cuenta, ábrelo en Plantillas y elige «Retirado» en su equipo.')}</p>
    </>
  );
}

const Intro = ({ title, text }: { title: string; text: string }) => (
  <section className="card">
    <h2 style={{ marginTop: 0 }}>{title}</h2>
    <p className="muted" style={{ margin: 0 }}>{text}</p>
  </section>
);
const NO_MOVES: Move[] = [];

function useFile<T>(load: () => Promise<T | null>): T | null | undefined {
  const [file, setFile] = useState<T | null | undefined>(undefined);
  useEffect(() => { let on = true; load().then((x) => on && setFile(x)); return () => { on = false; }; }, [load]);
  return file;
}

function TeamPick({ franchise, value, onChange }: { franchise: Franchise; value: string; onChange: (v: string) => void }) {
  const me = myTeam(franchise);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={t('Equipo')}>
      <option value="">{t('Todos los equipos')}</option>
      {me && <option value={me.abbr}>{me.name}</option>}
      {teamsOf(franchise).filter((x) => x.id !== me?.id).sort((a, b) => a.name.localeCompare(b.name)).map((x) => <option key={x.id} value={x.abbr}>{x.name}</option>)}
    </select>
  );
}

function MoveList({ view, franchise, onChange, team, setTeam, search, pendingOnly }: Props & { view: MovesSection; team: string; setTeam: (v: string) => void; search: string; pendingOnly: boolean }) {
  const file = useFile<MovesFile>(loadMoves);
  const day = franchise.currentDate ?? OPENING_DAY;
  const list = useMemo(() => (file?.moves ?? []).filter((m) => (view === 'trades' ? m.k === 't' : view === 'retirements' ? m.k === 'x' : m.k !== 't' && m.k !== 'f' && m.k !== 'x')), [file, view]);
  const months = useMemo(() => [...new Set(list.map((m) => m.d.slice(0, 7)))], [list]);
  const [month, setMonth] = useState<string | null>(pendingOnly || view === 'retirements' ? '' : null); // null: the month your save is on (retirements are few: all of them)
  const [status, setStatus] = useState<StatusFilter>(pendingOnly ? 'pending' : 'all');
  const [depth, setDepth] = useState(false);
  const [query, setQuery] = useState(search);
  const [shown, setShown] = useState(PAGE);
  const index = useMemo(() => indexMoves(franchise, file?.moves ?? []), [franchise, file]);
  const at = month ?? months.find((x) => x >= day.slice(0, 7)) ?? '';
  useEffect(() => setShown(PAGE), [at, status, depth, query, team]);

  if (file === undefined) return <p className="muted">{t('Cargando movimientos…')}</p>;
  if (!file) return <p className="muted">{t('No he podido cargar los movimientos reales. Comprueba la conexión y vuelve a abrir esta sección.')}</p>;

  const q = norm(query);
  const me = myTeam(franchise)?.abbr;
  const matches = list.filter((m) => {
    if (q) return movedPlayers(m).some(([n]) => norm(n).includes(q)) && (!team || teamsIn(m).includes(team));
    if (at && m.d.slice(0, 7) !== at) return false;
    if (team && !teamsIn(m).includes(team)) return false;
    const s = index.status(m);
    return status === 'all' || (status === 'pending' ? s === 'pending' : s === 'done');
  });
  // Depth moves stay hidden unless you ask for them, look for a player, or they are your team's.
  const visible = q || depth ? matches : matches.filter((m) => isKeyMove(m, index, me));
  const hidden = matches.length - visible.length;
  const decide = (m: Move, next: Franchise, text: string) => {
    onChange(next);
    notify({ text, detail: moveTitle(franchise, m, index), undo: (f) => undoMove(f, m.id, m) });
  };

  return (
    <>
      <div className="mvfilters">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Buscar jugador…')} aria-label={t('Buscar jugador…')} />
        <TeamPick franchise={franchise} value={team} onChange={setTeam} />
        <select value={at} onChange={(e) => setMonth(e.target.value)} disabled={!!q} aria-label={t('Mes')}>
          <option value="">{t('Toda la temporada')}</option>
          {months.map((x) => <option key={x} value={x}>{monthName(Number(x.slice(5, 7)))}{x.startsWith('2026') ? '' : ` ${x.slice(0, 4)}`}{x === day.slice(0, 7) ? ` (${t('hoy')})` : ''}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} disabled={!!q} aria-label={t('Estado')}>
          <option value="all">{t('Todos los estados')}</option>
          <option value="pending">{t('Por hacer')}</option>
          <option value="done">{t('Hechos')}</option>
        </select>
      </div>
      <p className="mvcount muted">
        {view === 'retirements'
          ? visible.length === 1 ? t('1 retirada') : t('{n} retiradas', { n: visible.length })
          : visible.length === 1 ? t('1 movimiento') : t('{n} movimientos', { n: visible.length })}
        {!q && (hidden > 0 || depth) && <button className="linkish" onClick={() => setDepth(!depth)}>{depth ? t('Ver solo los importantes') : t('Ver también {n} menores', { n: hidden })}</button>}
      </p>
      {visible.length === 0 && <p className="muted">{t('No hay movimientos con estos filtros. Prueba otro mes o todos los equipos.')}</p>}
      <ul className="moves">
        {visible.slice(0, shown).map((m) => (
          <MoveCard key={m.id} move={m} franchise={franchise} index={index} status={index.status(m)} later={m.d > day}
            onDone={() => decide(m, doMove(franchise, m, index), t('Hecho'))}
            onSkip={() => decide(m, skipMove(franchise, m.id), t('Omitido'))}
            onUndo={() => onChange(undoMove(franchise, m.id, m))} />
        ))}
      </ul>
      {visible.length > shown && <button onClick={() => setShown(shown + PAGE)}>{t('Ver más')}</button>}
      <p className="muted small">
        {view === 'retirements' ? t('Fuentes: Wikipedia, MLB Trade Rumors y MLB Stats API, datos del {d}.', { d: shortDate(file.built) }) : (
          <>
            {t('Para copiar movimientos entre otros equipos tienes que controlarlos en el juego (opción de controlar los 30).')}{' '}
            {t('Fuente: MLB Stats API, datos del {d}.', { d: shortDate(file.built) })}
          </>
        )}
      </p>
    </>
  );
}

function MoveCard({ move: m, franchise, index, status, later, onDone, onSkip, onUndo }: {
  move: Move; franchise: Franchise; index: MoveIndex; status: MoveStatus; later: boolean; onDone: () => void; onSkip: () => void; onUndo: () => void;
}) {
  const level = index.level(m);
  // Edge in the colour of the team that gets the best player.
  const star = movedPlayers(m).reduce((a, b) => ((index.player(b[0])?.overall ?? 0) > (index.player(a[0])?.overall ?? 0) ? b : a));
  const edge = teamByAbbr(franchise, m.k === 'r' ? m.from! : m.k === 'x' ? m.from ?? '' : star[2])?.color;
  const who = (name: string, pos: string): ReactNode => {
    const ovr = index.player(name)?.overall;
    return <span key={name} className="mvp"><b>{name}</b> <small>{pos}{ovr ? ` · ${ovr}` : ''}</small></span>;
  };
  return (
    <li className={`move ${status}`} style={{ borderLeftColor: edge }}>
      <div className="mvdate"><b>{Number(m.d.slice(8))}</b><small>{shortDate(m.d).replace(/[\d ]/g, '')}</small></div>
      <div className="mvbody">
        <div className="mvtags">
          <span className={`mvtag l${level}`}>{t((m.k === 'x' ? CAREER : LEVEL)[level])}</span>
          {m.k === 'x' && m.said && <span className="muted">{t('Lo anunció el {d}', { d: `${shortDate(m.said)}${m.said.startsWith('2026') ? '' : ` ${m.said.slice(0, 4)}`}` })}</span>}
          {m.k !== 't' && m.k !== 'x' && <span className="muted">{t(KIND[m.k])}{m.minor ? ` · ${t('contrato de ligas menores')}` : ''}</span>}
          {m.k === 't' && m.later && <span className="muted">{t('Completa un traspaso anterior')}</span>}
          {later && status === 'pending' && <span className="muted">{t('Aún no toca')}</span>}
        </div>
        {m.k === 't' ? (
          <ul className="mvlegs">
            {m.legs.map(([abbr, players, extras]) => (
              <li key={abbr}>
                <TeamBadge team={teamByAbbr(franchise, abbr)} size="sm" />
                <span>
                  <small className="muted">{t('recibe')}</small>{' '}
                  {players.map(([n, p]) => who(n, p))}
                  {extras.map((x) => <span key={x} className="mvp muted">{t(EXTRA[x])}</span>)}
                  {!players.length && !extras.length && <span className="mvp muted">{t('sin detallar')}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : m.k === 'x' ? <RetiredPlayer m={m} franchise={franchise} player={index.player(m.n)}>{who(m.n, m.p)}</RetiredPlayer> : (
          <div className="mvsign">
            {who(m.n, m.p)}
            <span className="mvroute">
              {m.from ? <Team franchise={franchise} abbr={m.from} /> : <span className="muted">{t('Agente libre')}</span>}
              <ArrowRight size={14} aria-hidden />
              {m.to ? <Team franchise={franchise} abbr={m.to} /> : <span className="muted">{t('Agente libre')}</span>}
            </span>
          </div>
        )}
        <div className="mvactions">
          {status === 'pending' || status === 'absent' ? (
            <>
              {status === 'absent' && <span className="muted">{t('Sus jugadores no están en tu partida')}</span>}
              <button className="primary" onClick={onDone}><Check size={15} aria-hidden /> {t('Hecho en mi partida')}</button>
              <button onClick={onSkip}>{t('Omitir')}</button>
            </>
          ) : status === 'included' ? (
            <span className="mvstate ok"><Check size={14} aria-hidden /> {t('Ya reflejado en tu plantilla')}</span>
          ) : (
            <>
              <span className={`mvstate ${status === 'done' ? 'ok' : ''}`}>{status === 'done' ? <><Check size={14} aria-hidden /> {t('Hecho')}</> : t('Omitido')}</span>
              <button className="linkish" onClick={onUndo}><RotateCcw size={13} aria-hidden /> {t('Deshacer')}</button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}

/** Who retires, from which team, and what he leaves behind. */
function RetiredPlayer({ m, franchise, player, children }: { m: Retirement; franchise: Franchise; player?: Player; children: ReactNode }) {
  const now = player && !isRetired(player) ? player.team ?? myTeam(franchise)?.name : undefined;
  const elsewhere = now && now !== FREE_AGENT && now !== (m.from && teamByAbbr(franchise, m.from)?.name);
  const [seasons, first, last, stars, mvp, cy, rings] = m.career ?? [];
  const honours = [
    stars && t(stars === 1 ? '1 All-Star' : '{n} All-Star', { n: stars }), mvp && `${mvp} MVP`, cy && `${cy} Cy Young`,
    rings && t(rings === 1 ? '1 Serie Mundial' : '{n} Series Mundiales', { n: rings }),
  ].filter(Boolean);
  return (
    <>
      <div className="mvsign">
        {children}
        {m.from && <span className="mvroute"><span className="muted">{t('Último equipo')}</span> <Team franchise={franchise} abbr={m.from} /></span>}
      </div>
      {elsewhere && <p className="mvnote">{t('En tu partida está en {team}', { team: now })}</p>}
      {seasons && <p className="mvnote muted">{[seasons === 1 ? t('1 temporada en las Grandes Ligas ({y})', { y: first! }) : t('{n} temporadas en las Grandes Ligas ({a}–{b})', { n: seasons, a: first!, b: last! }), ...honours].join(' · ')}</p>}
    </>
  );
}

function Team({ franchise, abbr }: { franchise: Franchise; abbr: string }) {
  const tm = teamByAbbr(franchise, abbr);
  return <span className="mvteam"><TeamBadge team={tm} size="sm" /> {tm ? nickname(tm) : abbr}</span>;
}

/** Draft: the real one of July. */
export function Draft({ franchise, onChange }: Props) {
  const file = useFile<DraftFile>(loadDraft);
  const me = myTeam(franchise)?.abbr ?? '';
  const [team, setTeam] = useState(me);
  const [round, setRound] = useState('1');
  const [query, setQuery] = useState('');
  const rounds = useMemo(() => [...new Set((file?.picks ?? []).map((p) => p[1]))], [file]);
  if (file === undefined) return <p className="muted">{t('Cargando el draft…')}</p>;
  if (!file) return <p className="muted">{t('No he podido cargar el draft. Comprueba la conexión y vuelve a abrir esta sección.')}</p>;
  const q = norm(query);
  // A team shows all its picks; the whole league, one round at a time.
  const picks = file.picks.filter((p) => (q ? norm(p[3]).includes(q) : (!team || p[2] === team) && (!!team || p[1] === round)));
  return (
    <>
      <Intro title={t('Draft de 2026')} text={t('El draft real de julio de 2026. Si un jugador no sale en el draft de tu partida, elige uno de su posición y edad.')} />
      <div className="mvfilters">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Buscar jugador…')} aria-label={t('Buscar jugador…')} />
        <TeamPick franchise={franchise} value={team} onChange={setTeam} />
        {!team && <select value={round} onChange={(e) => setRound(e.target.value)} disabled={!!q} aria-label={t('Ronda')}>{rounds.map((r) => <option key={r} value={r}>{roundName(r)}</option>)}</select>}
      </div>
      <p className="mvcount muted">{picks.length === 1 ? t('1 elección') : t('{n} elecciones', { n: picks.length })}</p>
      <ul className="picks">
        {picks.map(([n, r, abbr, name, pos, school, hs, age, rank, bonus]) => {
          const id = `d${n}`, done = !!franchise.moves?.[id];
          return (
            <li key={n} className={done ? 'done' : ''}>
              <span className="pkn"><b>{n}</b><small>{roundName(r, true)}</small></span>
              <TeamBadge team={teamByAbbr(franchise, abbr)} size="sm" />
              <span className="pkwho">
                <span><b>{name}</b> <small>{pos}{age ? ` · ${t('{n} años', { n: age })}` : ''}</small></span>
                <small className="muted">
                  {[school, t(hs ? 'instituto' : 'universidad'), rank ? t('n.º {n} del ranking', { n: rank }) : '', bonus ? `${(bonus / 1e6).toFixed(2)} M$` : ''].filter(Boolean).join(' · ')}
                </small>
              </span>
              <button className={`pkdone ${done ? 'on' : ''}`} aria-pressed={done} aria-label={t('Marcar a {name} como elegido en tu partida', { name })}
                onClick={() => onChange(done ? undoMove(franchise, id) : { ...franchise, moves: { ...franchise.moves, [id]: { s: 'done' } } })}>
                <Check size={16} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="muted small">{t('La cifra en M$ es la prima de fichaje. Fuente: MLB Stats API, datos del {d}.', { d: shortDate(file.built) })}</p>
    </>
  );
}

/** Rounds as the draft names them: numbers, prospect promotion picks, competitive balance and compensation picks. */
function roundName(r: string, short = false) {
  if (/^\d+$/.test(r)) return short ? `R${r}` : t('Ronda {n}', { n: r });
  if (short) return r;
  if (r === 'PPI') return t('Premio por promover prospectos');
  if (r.startsWith('CB-')) return t('Equilibrio competitivo {x}', { x: r.slice(3) });
  if (/^\dC$/.test(r)) return t('Compensación, ronda {n}', { n: r[0] });
  return t('Suplementaria, ronda {n}', { n: r.replace(/\D/g, '') });
}

/** Agenda card: the real moves of the last days of your save, and how many are left to copy. */
export function MovesCard({ franchise, day, onOpen }: { franchise: Franchise; day: string; onOpen: (section: MovesSection) => void }) {
  const file = useFile<MovesFile>(loadMoves);
  const index = useMemo(() => indexMoves(franchise, file?.moves ?? []), [franchise, file]);
  if (!file) return null;
  const me = myTeam(franchise)?.abbr;
  const key = file.moves.filter((m) => m.k !== 'f' && m.d <= day && isKeyMove(m, index, me));
  const weekAgo = new Date(new Date(`${day}T12:00:00Z`).getTime() - 6 * 86400000).toISOString().slice(0, 10);
  const week = key.filter((m) => m.d >= weekAgo).sort((a, b) => index.level(b) - index.level(a) || b.d.localeCompare(a.d));
  const pending = key.filter((m) => index.status(m) === 'pending').length;
  if (!week.length && !pending) return null;
  const line = (m: Move) => {
    const [n, , to] = movedPlayers(m).reduce((a, b) => ((index.player(b[0])?.overall ?? 0) > (index.player(a[0])?.overall ?? 0) ? b : a));
    if (m.k === 'x') return <li key={m.id}><small className="muted">{shortDate(m.d)}</small> {t('{name} se retira', { name: n })}</li>;
    return <li key={m.id}><small className="muted">{shortDate(m.d)}</small> <b>{n}</b> → {to === 'FA' ? t('Agente libre') : nicknameOf(franchise, to)}</li>;
  };
  return (
    <section className="card">
      <h3 className="sectiontitle">{t('Movimientos reales de estos días')}</h3>
      {week.length > 0 && <ul className="mvweek">{week.slice(0, 4).map(line)}</ul>}
      <p className="muted" style={{ margin: '0.3rem 0 0' }}>
        {pending === 0 ? t('Tu partida ya refleja los importantes hasta hoy.') : pending === 1 ? t('Te queda 1 importante por copiar hasta hoy.') : t('Te quedan {n} importantes por copiar hasta hoy.', { n: pending })}
      </p>
      <button className="st-more" onClick={() => onOpen('trades')}>{t('Ver los traspasos')} ›</button>
      <button className="st-more" onClick={() => onOpen('signings')}>{t('Ver los fichajes')} ›</button>
      <button className="st-more" onClick={() => onOpen('retirements')}>{t('Ver las retiradas')} ›</button>
    </section>
  );
}
const nicknameOf = (f: Franchise, abbr: string) => { const tm = teamByAbbr(f, abbr); return tm ? nickname(tm) : abbr; };
