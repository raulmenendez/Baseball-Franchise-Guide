import { ChevronDown, ChevronLeft, ListOrdered, PlayCircle, Pencil } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Franchise } from '../types';
import { savedResult } from '../gameday';
import { getLang, t, tx } from '../i18n';
import { myTeam, nickname, teamByAbbr } from '../league';
import { useBigLogo } from '../logos';
import { gameInfo, loadGameDetail, realHeadline, STATS, surname, type BoxSide, type GameDetail, type GameSide, type Mark, type Stat } from '../realGame';
import type { RealGame } from '../realLeague';
import { longDate, type Schedule } from '../schedule';
import GameHeader, { type GameHeaderSide } from './GameHeader';
import ScoreSheet from './ScoreSheet';
import { highlightsUrl } from './StandingsResults';
import TeamBadge from './TeamBadge';
import '../realGame.css';

/**
 * A real game, like the one of the basketball app: score by innings, each team's leaders, how both are
 * left, who leads them this season and the box score. Without a connection it keeps what the schedule knows.
 */
const STAT_LABEL: Record<Stat, string> = { h: 'Hits', hr: 'Jonrones', rbi: 'Impulsadas', k: 'Ponches' };

/** Column headings of a box score. */
const BOX_EN: Record<string, string> = { VB: 'AB', C: 'R', CI: 'RBI', CL: 'ER' };
const abbr = (k: string) => tx(k, BOX_EN[k] ?? k);

function Card({ title, children }: { title: string; children: ReactNode }) {
  return <section className="rg-card" aria-label={title}><h2>{title}</h2>{children}</section>;
}

/** Up to two names; more than two tied only say how many. */
const namesOf = (m?: Mark) => (!m ? '–' : m.names.length > 2 ? t('{n} jugadores', { n: m.names.length }) : m.names.map(surname).join(' / '));

/** Two values around what they measure, the better one in bold. */
function CompareRow({ label, away, home, best }: { label: string; away: ReactNode; home: ReactNode; best?: 'away' | 'home' }) {
  return (
    <div className="rg-row">
      <span className={best === 'away' ? 'top' : ''}>{away}</span><small>{label}</small><span className={best === 'home' ? 'top' : ''}>{home}</span>
    </div>
  );
}

function LeaderRow({ stat, away, home }: { stat: Stat; away?: Mark; home?: Mark }) {
  if (!away && !home) return null;
  const a = away?.value ?? 0, h = home?.value ?? 0;
  return (
    <div className="rg-lead">
      <div>
        <b className={a >= h ? 'top' : ''}>{a}</b><span className={a >= h ? 'top' : ''}>{namesOf(away)}</span>
        <small>{t(STAT_LABEL[stat])}</small>
        <span className={h >= a ? 'top' : ''}>{namesOf(home)}</span><b className={h >= a ? 'top' : ''}>{h}</b>
      </div>
      <div className="rg-bar" aria-hidden><i className={a >= h ? 'top' : ''} style={{ flexGrow: a }} /><i className={h >= a ? 'top' : ''} style={{ flexGrow: h }} /></div>
    </div>
  );
}

function BoxTables({ side, title }: { side: BoxSide; title: ReactNode }) {
  return (
    <>
      <h3>{title}</h3>
      <div className="rg-scroll"><table className="rg-box">
        <thead><tr><th>{t('Bateadores')}</th>{([['VB', 'Veces al bate'], ['C', 'Carreras'], ['H', 'Hits'], ['HR', 'Jonrones'], ['CI', 'Carreras impulsadas'], ['BB', 'Bases por bolas'], ['K', 'Ponches']] as const).map(([k, long]) => <th key={k} title={t(long)}>{abbr(k)}</th>)}</tr></thead>
        <tbody>{side.batters.map((b, i) => (
          <tr key={i}><td className={b.sub ? 'sub' : ''}>{surname(b.name)} <small>{b.pos}</small></td><td>{b.ab}</td><td>{b.r}</td><td>{b.h}</td><td>{b.hr}</td><td>{b.rbi}</td><td>{b.bb}</td><td>{b.k}</td></tr>
        ))}</tbody>
      </table></div>
      <div className="rg-scroll"><table className="rg-box">
        <thead><tr><th>{t('Lanzadores')}</th>{([['IP', 'Entradas lanzadas'], ['H', 'Hits'], ['C', 'Carreras'], ['CL', 'Carreras limpias'], ['BB', 'Bases por bolas'], ['K', 'Ponches']] as const).map(([k, long]) => <th key={k} title={t(long)}>{abbr(k)}</th>)}</tr></thead>
        <tbody>{side.pitchers.map((p, i) => (
          <tr key={i}><td>{surname(p.name)} <small>{p.note}</small></td><td>{p.ip}</td><td>{p.h}</td><td>{p.r}</td><td>{p.er}</td><td>{p.bb}</td><td>{p.k}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

export default function RealGamePage({ franchise, schedule, game: g, onChange, onBack }: {
  franchise: Franchise; schedule: Schedule; game: RealGame; onChange: (f: Franchise) => void; onBack: () => void;
}) {
  const logos = { [g.away]: useBigLogo(g.away), [g.home]: useBigLogo(g.home) };
  const info = useMemo(() => gameInfo(schedule, g), [schedule, g]);
  const [detail, setDetail] = useState<GameDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setDetail(null);
    setFailed(false);
    loadGameDetail(g).then((d) => alive && setDetail(d), () => alive && setFailed(true));
    return () => { alive = false; };
  }, [g, attempt]);
  const [scoring, setScoring] = useState(false);
  const [boxOpen, setBoxOpen] = useState(false);
  const boxRef = useRef<HTMLElement>(null);
  useEffect(() => { if (boxOpen) boxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [boxOpen]);

  const nameOf = (abbr: string) => { const tm = teamByAbbr(franchise, abbr); return tm ? nickname(tm) : abbr; };
  const number = (n: number, digits = 0) => n.toLocaleString(getLang() === 'en' ? 'en-US' : 'es-ES', { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: true });
  const { away, home } = info;
  const wl = (s: GameSide) => `${s.line.w}-${s.line.l}`;
  const header = (s: GameSide, isHome: boolean): GameHeaderSide => {
    const tm = teamByAbbr(franchise, s.abbr);
    return { name: nameOf(s.abbr), abbr: s.abbr, logo: logos[s.abbr], color: tm?.color ?? '', color2: tm?.color2, home: isHome, record: wl(s) };
  };
  const teams = (
    <div className="rg-teams">
      {[away, home].map((s) => <span key={s.abbr}><TeamBadge team={teamByAbbr(franchise, s.abbr)} size="sm" /><b>{nameOf(s.abbr)}</b></span>)}
    </div>
  );
  const better = (a: number, h: number) => (a === h ? undefined : a > h ? 'away' : 'home');
  const share = (r: { w: number; l: number }) => (r.w + r.l ? r.w / (r.w + r.l) : 0);
  const streakValue = (s: string) => (s[0] === 'W' ? 1 : -1) * Number(s.slice(1));
  const streak = (s: string) => `${s[0] === 'W' ? t('G') : t('P')}${s.slice(1)}`;
  const seasonMark = (m?: Mark) => (m ? `${namesOf(m)}\u00a0·\u00a0${m.value}` : '–');

  // Your save's version of this same game.
  const me = myTeam(franchise)?.abbr;
  const rival = me === g.away ? g.home : me === g.home ? g.away : null;
  const myGames = me ? schedule[me] ?? [] : [];
  const mine = rival && myGames.find((x) => x.date === g.date && x.rival === rival && x.n === g.n);
  const noted = mine ? savedResult(franchise, mine) : null;
  const realWon = me === g.away ? g.awayRuns > g.homeRuns : g.homeRuns > g.awayRuns;
  const same = noted && (noted[0] > noted[1]) === realWon;

  const innings = detail ? Math.max(9, detail.away.innings.length) : 0;
  return (
    <div className="rg">
      <button type="button" className="rg-back" onClick={onBack}><ChevronLeft size={18} aria-hidden />{t('Resultados')}</button>
      <section className="rg-main" aria-label={t('Partido real')}>
        <GameHeader
          icon={null}
          when={`${t('Liga real')} · ${longDate(g.date)}${g.n > 1 ? ` · ${t('2º partido')}` : ''}`}
          headline={realHeadline(g, info, nameOf, detail)}
          me={header(away, false)}
          rival={header(home, true)}
          score={[g.awayRuns, g.homeRuns]}
          facts={<>
            {detail?.venue && <span>{detail.venue}{detail.attendance ? ` · ${t('{n} espectadores', { n: number(detail.attendance) })}` : ''}</span>}
            <span>{t('Serie de la temporada')}: <b>{info.series.join('-')}</b></span>
          </>}
          labels={{ home: t('En casa'), away: t('Visitante'), average: '', averageTitle: '', result: '', editResult: '' }}
        />
        {detail && (
          <div className="rg-line">
            <div className="rg-scroll"><table>
              <thead><tr><th><span className="sr-only">{t('Equipo')}</span></th>{Array.from({ length: innings }, (_, i) => <th key={i}>{i + 1}</th>)}<th className="sum" title={t('Carreras')}>{abbr('C')}</th><th title={t('Hits')}>{abbr('H')}</th><th title={t('Errores')}>{abbr('E')}</th></tr></thead>
              <tbody>{([[away, detail.away, g.awayRuns], [home, detail.home, g.homeRuns]] as const).map(([s, d, runs]) => (
                <tr key={s.abbr}><th scope="row">{s.abbr}</th>{Array.from({ length: innings }, (_, i) => <td key={i} className={d.innings[i] ? 'ran' : ''}>{i < detail.away.innings.length ? d.innings[i] ?? 'X' : ''}</td>)}<td className="sum">{runs}</td><td>{d.hits}</td><td>{d.errors}</td></tr>
              ))}</tbody>
            </table></div>
            {(detail.winner || detail.loser) && (
              <p>
                {detail.winner && <span>{t('Gana')}: <b>{surname(detail.winner)}</b></span>}
                {detail.loser && <span>{t('Pierde')}: <b>{surname(detail.loser)}</b></span>}
                {detail.save && <span>{t('Salva')}: <b>{surname(detail.save)}</b></span>}
              </p>
            )}
          </div>
        )}
        <div className="rg-links">
          {detail && <button type="button" className="main" aria-expanded={boxOpen} onClick={() => setBoxOpen(!boxOpen)}><ListOrdered size={17} aria-hidden />{t('Box score')}<ChevronDown size={16} className={boxOpen ? 'flip' : ''} aria-hidden /></button>}
          <a href={highlightsUrl(nameOf(g.away), nameOf(g.home), g.date)} target="_blank" rel="noopener noreferrer"><PlayCircle size={17} aria-hidden />{t('Resumen')}<span className="sr-only"> ({t('abre una búsqueda de vídeos en Google')})</span></a>
        </div>
      </section>

      {!detail && (
        <div className="rg-card rg-wait" role="status">
          {failed ? <><p>{t('No se han podido cargar los líderes y el box score. Hace falta conexión la primera vez que abres un partido.')}</p><button type="button" onClick={() => setAttempt(attempt + 1)}>{t('Reintentar')}</button></> : <p>{t('Cargando líderes y box score…')}</p>}
        </div>
      )}

      {detail && boxOpen && (
        <section className="rg-card rg-boxes" ref={boxRef} aria-label={t('Box score')}>
          <BoxTables side={detail.away} title={nameOf(g.away)} />
          <BoxTables side={detail.home} title={nameOf(g.home)} />
        </section>
      )}

      <div className="rg-grid">
        <div>
          {detail && (
            <Card title={t('Líderes del partido')}>
              {teams}
              {STATS.map((s) => <LeaderRow key={s} stat={s} away={detail.away.leaders[s]} home={detail.home.leaders[s]} />)}
            </Card>
          )}
          {mine && (
            <Card title={t('Tu partida')}>
              <div className="rg-mine">
                <p>{noted
                  ? <><b>{noted[0] > noted[1] ? t('Victoria') : t('Derrota')} {noted[0]}-{noted[1]}</b><span className={same ? 'same' : ''}> · {same ? t('igual que en la realidad') : t('distinto a la realidad')}</span></>
                  : t('Todavía no has apuntado este partido.')}</p>
                <button type="button" onClick={() => setScoring(true)}><Pencil size={16} aria-hidden />{noted ? t('Editar') : t('Apuntar resultado')}</button>
              </div>
            </Card>
          )}
        </div>
        <div>
          <Card title={t('Así quedan tras el partido')}>
            {teams}
            <CompareRow label={t('Balance')} away={wl(away)} home={wl(home)} best={better(share(away.line), share(home.line))} />
            <CompareRow label={t('Últimos 10')} away={`${away.line.last10.w}-${away.line.last10.l}`} home={`${home.line.last10.w}-${home.line.last10.l}`} best={better(share(away.line.last10), share(home.line.last10))} />
            <CompareRow label={t('Racha')} away={streak(away.line.streak)} home={streak(home.line.streak)} best={better(streakValue(away.line.streak), streakValue(home.line.streak))} />
            <CompareRow label={t('Carreras a favor')} away={number(away.scored, 1)} home={number(home.scored, 1)} best={better(away.scored, home.scored)} />
            <CompareRow label={t('Carreras en contra')} away={number(away.allowed, 1)} home={number(home.allowed, 1)} best={better(home.allowed, away.allowed)} />
          </Card>
          {detail && (
            <Card title={t('Líderes de la temporada')}>
              {teams}
              {STATS.map((s) => <CompareRow key={s} label={t(STAT_LABEL[s])} away={seasonMark(detail.away.season[s])} home={seasonMark(detail.home.season[s])} />)}
              <p className="rg-foot">{t('Totales hasta este partido, entre los jugadores que cada equipo tenía ese día.')}</p>
            </Card>
          )}
        </div>
      </div>
      <p className="st-note">{t('Fuente: MLB Stats API')}</p>
      {scoring && mine && <ScoreSheet franchise={franchise} games={myGames} game={mine} onChange={onChange} onClose={() => setScoring(false)} />}
    </div>
  );
}
