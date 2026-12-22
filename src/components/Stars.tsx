import { ArrowDownLeft, ArrowRight, ArrowUpRight, Check, RotateCcw, Star } from 'lucide-react';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { byDivision, myTeam, nickname, teamByAbbr, teamsOf } from '../league';
import { doMove, indexMoves, loadMoves, skipMove, undoMove, type Move, type MovesFile } from '../moves';
import { OPENING_DAY, shortDate } from '../schedule';
import { headline, isTwoWay, leagueStars, mainSkills, MAX_FRANCHISE, pendingStarMoves, resetFranchise, toggleFranchise, type StarMove, type TeamStars } from '../stars';
import { teamTheme } from '../teamTheme';
import { FREE_AGENT, isPitcher, POSITIONS, type Franchise, type Player } from '../types';
import { t } from '../i18n';
import { Ic } from './Icon';
import TeamBadge from './TeamBadge';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void; onSelect: (p: Player) => void }
type View = 'teams' | 'top' | 'changes';
type League = 'Liga Americana' | 'Liga Nacional' | 'rank';

const LIST = 50;

/** The stars of the 30 teams in your save, their franchise players and the real moves that would change them. */
export default function Stars({ franchise, onChange, onSelect }: Props) {
  const me = myTeam(franchise);
  const [view, setView] = useState<View>('teams');
  const [league, setLeague] = useState<League>(() => (me?.league as League) ?? 'Liga Americana');
  const [openId, setOpenId] = useState<string | null>(null);
  const [last, setLast] = useState<{ move: Move; text: string } | null>(null);
  const [file, setFile] = useState<MovesFile | null>(null);
  useEffect(() => { let on = true; loadMoves().then((x) => on && setFile(x)); return () => { on = false; }; }, []);

  const day = franchise.currentDate ?? OPENING_DAY;
  const stars = useMemo(() => leagueStars(franchise), [franchise]);
  const index = useMemo(() => indexMoves(franchise, file?.moves ?? []), [franchise, file]);
  const changes = useMemo(() => pendingStarMoves(franchise, stars, file?.moves ?? [], index, day), [franchise, stars, file, index, day]);
  const byId = new Map(stars.map((s) => [s.team.id, s]));
  const open = openId ? byId.get(openId) : undefined;

  const moveProps = {
    franchise,
    onDone: (c: StarMove) => { onChange(doMove(franchise, c.move, index)); setLast({ move: c.move, text: `${c.player.name} → ${place(franchise, c.to)}` }); },
    onSkip: (c: StarMove) => { onChange(skipMove(franchise, c.move.id)); setLast({ move: c.move, text: `${c.player.name}: ${t('Omitido')}` }); },
  };
  const undo = last && (
    <p className="str-undo" role="status">
      <Ic as={Check} /><span>{last.text}</span>
      <button className="linkish" onClick={() => { onChange(undoMove(franchise, last.move.id, last.move)); setLast(null); }}><Ic as={RotateCcw} />{t('Deshacer')}</button>
    </p>
  );
  const card = (s: TeamStars, rank?: number) => (
    <TeamCard key={s.team.id} s={s} rank={rank} mine={s.team.id === me?.id} franchise={franchise}
      changes={changes.filter((c) => c.teams.includes(s.team.abbr))} onOpen={() => { setLast(null); setOpenId(s.team.id); }} />
  );

  return (
    <div className="hw stars">
      <header className="pagehead hwhead">
        <small><Ic as={Star} />{t('Los 30 equipos de tu partida')}</small>
        <h1>{t('Estrellas')}</h1>
      </header>
      <div className="st-views" role="tablist">
        {([['teams', t('Equipos')], ['top', t('Top de la liga')], ['changes', `${t('Cambios')}${changes.length ? ` (${changes.length})` : ''}`]] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={view === id} className={view === id ? 'on' : ''} onClick={() => { setView(id); setLast(null); }}>{label}</button>
        ))}
      </div>

      {view === 'teams' && (
        <>
          <div className="st-modes" role="tablist">
            {(['Liga Americana', 'Liga Nacional', 'rank'] as League[]).map((x) => (
              <button key={x} role="tab" aria-selected={league === x} className={league === x ? 'on' : ''} onClick={() => setLeague(x)}>{x === 'rank' ? t('Ranking') : t(x)}</button>
            ))}
          </div>
          {league === 'rank' ? (
            <>
              <p className="st-note">{t('Ordenados por la media de sus 5 mejores jugadores.')}</p>
              <div className="str-grid">{[...stars].sort((a, b) => b.power - a.power).map((s, i) => card(s, i + 1))}</div>
            </>
          ) : (
            byDivision(teamsOf(franchise)).filter((l) => l.league === league).flatMap((l) => l.divisions).map((d) => (
              <section key={d.division}>
                <h2 className="st-div">{t(d.division)}</h2>
                <div className="str-grid">{d.teams.map((tm) => card(byId.get(tm.id)!))}</div>
              </section>
            ))
          )}
        </>
      )}
      {view === 'top' && <TopList franchise={franchise} stars={stars} onSelect={onSelect} />}
      {view === 'changes' && (
        <>
          <p className="st-note">{t('Traspasos y fichajes reales que aún no están en tu partida y cambian las estrellas de algún equipo. Al marcarlos como hechos, las estrellas se actualizan solas.')}</p>
          {undo}
          {changes.length ? <ul className="str-moves">{changes.map((c) => <MoveRow key={c.move.id + c.player.id} c={c} {...moveProps} />)}</ul>
            : <p className="muted">{file ? t('No hay cambios pendientes: tu partida ya refleja los movimientos de las estrellas.') : t('Cargando movimientos…')}</p>}
        </>
      )}

      {open && (
        <TeamSheet s={open} franchise={franchise} onChange={onChange} onSelect={onSelect} onClose={() => setOpenId(null)}>
          {undo}
          {changes.some((c) => c.teams.includes(open.team.abbr)) && (
            <section>
              <h3 className="sectiontitle">{t('Cambios pendientes')}</h3>
              <ul className="str-moves">
                {changes.filter((c) => c.teams.includes(open.team.abbr)).map((c) => <MoveRow key={c.move.id + c.player.id} c={c} {...moveProps} />)}
              </ul>
            </section>
          )}
        </TeamSheet>
      )}
    </div>
  );
}

const theme = (s: TeamStars) => teamTheme(s.team.color ?? '#0b1f3a', s.team.color2 ?? '#c8102e') as CSSProperties;
const place = (f: Franchise, abbr: string) => { const tm = teamByAbbr(f, abbr); return tm ? nickname(tm) : abbr === FREE_AGENT ? t('Agente libre') : abbr; };

/** Gold chip of a franchise player, like the honours of the basketball app. */
export function FranchiseBadge({ short }: { short?: boolean }) {
  return (
    <span className={`str-badge ${short ? 'short' : ''}`} title={t('Jugador franquicia')}>
      <Star aria-hidden />{short ? <span className="sr-only">{t('Jugador franquicia')}</span> : t('Franquicia')}
    </span>
  );
}

/** Band in the team's colours with its star: overall, name and what he is good at. */
function Hero({ s, star }: { s: TeamStars; star: Player }) {
  const skills = mainSkills(star);
  return (
    <span className="str-hero">
      <span className="str-main">
        <span className="str-ovr">{star.overall}</span>
        <span className="str-who">
          {s.franchise.includes(star) && <FranchiseBadge />}
          <b>{star.name}</b>
          <small>{star.primaryPosition}{star.secondaryPositions.length ? `/${star.secondaryPositions.slice(0, 2).join('/')}` : ''}{star.age ? ` · ${t('{n} años', { n: star.age })}` : ''}{isTwoWay(star) ? ` · ${t('Lanza y batea')}` : ''}</small>
        </span>
      </span>
      {skills.length > 0 && (
        <span className="str-skills">
          {skills.map((k) => (
            <span key={k.label}><small>{t(k.label)}</small><b>{k.value}</b><i aria-hidden><i style={{ width: `${Math.min(100, k.value)}%` }} /></i></span>
          ))}
        </span>
      )}
    </span>
  );
}

function TeamCard({ s, rank, mine, franchise, changes, onOpen }: { s: TeamStars; rank?: number; mine: boolean; franchise: Franchise; changes: StarMove[]; onOpen: () => void }) {
  const { star, rest } = headline(s);
  return (
    <button className={`str-card ${mine ? 'mine' : ''}`} style={theme(s)} onClick={onOpen}>
      <span className="str-team">
        {rank && <span className="str-rank">{rank}</span>}
        <TeamBadge team={s.team} size="sm" />
        <b>{nickname(s.team)}</b>
        {mine && <span className="str-you">{t('Mi equipo')}</span>}
        {s.power > 0 && <span className="str-power" title={t('Media de sus 5 mejores')}><small>{t('Top 5')}</small> {s.power.toFixed(1)}</span>}
      </span>
      {star ? <Hero s={s} star={star} /> : <span className="str-empty">{t('Sin jugadores con media en tu partida.')}</span>}
      {rest.length > 0 && (
        <span className="str-rest">
          {rest.map((p) => (
            <span key={p.id} className="str-line">
              <span className="pos">{p.primaryPosition}</span>
              <span className="nm">{p.name}</span>
              {s.franchise.includes(p) && <FranchiseBadge short />}
              <b>{p.overall}</b>
            </span>
          ))}
        </span>
      )}
      {changes.length > 0 && (
        <span className="str-alerts">
          {changes.slice(0, 3).map((c) => {
            const out = c.from === s.team.abbr;
            return (
              <span key={c.move.id + c.player.id} className={c.due ? 'due' : ''}>
                <Ic as={out ? ArrowUpRight : ArrowDownLeft} />
                <span>{out ? (c.to === FREE_AGENT ? t('{name} queda libre', { name: c.player.name }) : t('{name} se va a los {team}', { name: c.player.name, team: place(franchise, c.to) })) : t('Llega {name}', { name: c.player.name })}</span>
                <small>{shortDate(c.move.d)}</small>
              </span>
            );
          })}
          {changes.length > 3 && <small>{t('y {n} más', { n: changes.length - 3 })}</small>}
        </span>
      )}
    </button>
  );
}

function MoveRow({ c, franchise, onDone, onSkip }: { c: StarMove; franchise: Franchise; onDone: (c: StarMove) => void; onSkip: (c: StarMove) => void }) {
  return (
    <li className={c.due ? 'due' : ''}>
      <span className="str-mvtop">
        <b className="o">{c.player.overall}</b>
        <span className="nm"><b>{c.player.name}</b> <small>{c.player.primaryPosition}</small></span>
        <small className="when">{c.move.k === 't' ? t('Traspaso') : c.move.k === 'r' ? t('Despido') : c.move.k === 'w' ? t('Waivers') : t('Fichaje')} · {shortDate(c.move.d)}</small>
      </span>
      <span className="str-route">
        <TeamBadge team={teamByAbbr(franchise, c.from)} size="sm" />{place(franchise, c.from)}
        <ArrowRight size={14} aria-hidden />
        {c.to !== FREE_AGENT && <TeamBadge team={teamByAbbr(franchise, c.to)} size="sm" />}{place(franchise, c.to)}
      </span>
      <span className="str-acts">
        <button className="primary" onClick={() => onDone(c)}><Ic as={Check} />{t('Hecho en mi partida')}</button>
        <button onClick={() => onSkip(c)}>{t('Omitir')}</button>
        {!c.due && <small className="muted">{t('Aún no toca')}</small>}
      </span>
    </li>
  );
}

function TeamSheet({ s, franchise, onChange, onSelect, onClose, children }: Props & { s: TeamStars; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const { star } = headline(s);
  const full = s.franchise.length >= MAX_FRANCHISE;
  const list = (title: string, players: Player[]) => (
    <section>
      <h3 className="sectiontitle">{title}</h3>
      <ul className="str-players">
        {players.slice(0, 6).map((p) => {
          const on = s.franchise.includes(p);
          return (
            <li key={p.id}>
              <button className="str-pick" aria-pressed={on} disabled={!on && full} onClick={() => onChange(toggleFranchise(franchise, s, p))}
                aria-label={t('Jugador franquicia: {name}', { name: p.name })}><Star size={18} aria-hidden /></button>
              <button className="str-open" onClick={() => onSelect(p)}>
                <span className="pos">{p.primaryPosition}</span>
                <span className="nm">{p.name}</span>
                {p.age > 0 && <small>{t('{n} años', { n: p.age })}</small>}
                <b>{p.overall}</b>
              </button>
            </li>
          );
        })}
      </ul>
      {!players.length && <p className="muted">{t('Sin jugadores con media en tu partida.')}</p>}
    </section>
  );
  return (
    <div className="modal hw stars" onClick={onClose}>
      <div className="sheet str-sheet" style={theme(s)} role="dialog" aria-modal="true" aria-label={s.team.name} onClick={(e) => e.stopPropagation()}>
        <div className="calhead">
          <h2><TeamBadge team={s.team} size="sm" /> {s.team.name}</h2>
          <button className="ghost-dark close" onClick={onClose} aria-label={t('Cerrar')}>✕</button>
        </div>
        {star && <Hero s={s} star={star} />}
        {children}
        <p className="str-hint">
          <Ic as={Star} />
          <span>
            {s.custom ? t('Has elegido tú los jugadores franquicia.') : t('La app propone el jugador franquicia.')}{' '}
            {t('Toca la estrella para cambiarlo; puedes marcar hasta {n}.', { n: MAX_FRANCHISE })}
            {s.custom && <> <button className="linkish" onClick={() => onChange(resetFranchise(franchise, s.team.id))}>{t('Volver a la propuesta')}</button></>}
          </span>
        </p>
        <div className="str-cols">
          {list(t('Bateadores'), s.players.filter((p) => !isPitcher(p.primaryPosition)))}
          {list(t('Lanzadores'), s.players.filter((p) => isPitcher(p.primaryPosition)))}
        </div>
      </div>
    </div>
  );
}

/** The best players of the league, wherever they are in your save. */
function TopList({ franchise, stars, onSelect }: { franchise: Franchise; stars: TeamStars[]; onSelect: (p: Player) => void }) {
  const [filter, setFilter] = useState('');
  const marked = new Set(stars.flatMap((s) => s.franchise));
  const list = franchise.players
    .filter((p) => p.overall > 0 && (!filter || (filter === 'bat' ? !isPitcher(p.primaryPosition) : filter === 'pit' ? isPitcher(p.primaryPosition) : p.primaryPosition === filter)))
    .sort((a, b) => b.overall - a.overall || a.age - b.age).slice(0, LIST);
  const teams = new Map(teamsOf(franchise).map((x) => [x.name, x]));
  const me = myTeam(franchise);
  return (
    <>
      <select className="str-filter" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t('Posición')}>
        <option value="">{t('Todas las posiciones')}</option>
        <option value="bat">{t('Bateadores')}</option>
        <option value="pit">{t('Lanzadores')}</option>
        {POSITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
      </select>
      <section className="st-card">
        <ol className="str-top">
          {list.map((p, i) => {
            const tm = p.team ? teams.get(p.team) : me;
            return (
              <li key={p.id} className={!p.team ? 'me' : ''}>
                <button onClick={() => onSelect(p)}>
                  <span className="n">{i + 1}</span>
                  {tm ? <TeamBadge team={tm} size="sm" /> : <span className="badge sm">–</span>}
                  <span className="who"><b>{p.name}{marked.has(p) && <FranchiseBadge short />}</b><small>{tm ? nickname(tm) : t('Agente libre')} · {p.primaryPosition}{p.age ? ` · ${t('{n} años', { n: p.age })}` : ''}</small></span>
                  <span className="o">{p.overall}</span>
                </button>
              </li>
            );
          })}
        </ol>
        {!list.length && <p className="muted">{t('Sin jugadores con media en tu partida.')}</p>}
      </section>
    </>
  );
}
