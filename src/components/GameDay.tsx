import { Ic, Baseball } from './Icon';
import { CalendarDays, PenLine, Star } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Franchise, Player } from '../types';
import { myTeam, nickname, teamByAbbr, type LeagueTeam } from '../league';
import { OPENING_DAY, gameKey, loadSchedule, realResult, record, shortDate, weekday, type Game, type Schedule } from '../schedule';
import { battingOrder, divisionRank, gameKeys, positionDuels, probableStarters, realForm, rivalPlayers, savedResult, sideOvr, type Duel, type Key } from '../gameday';
import TeamBadge from './TeamBadge';
import ScoreSheet from './ScoreSheet';
import SeasonCalendar from './SeasonCalendar';
import SyncPhotos from './SyncPhotos';
import { t } from '../i18n';

/** Everything about the game in focus: the next one from the day your save is on, or one you pick. */
export function useMatchup(franchise: Franchise, schedule: Schedule | null, focusKey?: string | null) {
  return useMemo(() => {
    const me = myTeam(franchise);
    const day = franchise.currentDate ?? OPENING_DAY;
    const games = schedule && me ? schedule[me.abbr] ?? [] : [];
    const game = (focusKey && games.find((g) => gameKey(g) === focusKey)) || games.find((g) => g.date >= day);
    if (!schedule || !me || !game) return { me, day, games, game: undefined } as const;
    const rival = teamByAbbr(franchise, game.rival);
    const duels = positionDuels(franchise, rival);
    const sp = probableStarters(franchise, schedule, game, rival);
    const series = games.filter((g) => g.rival === game.rival);
    const before = games.filter((g) => gameKey(g) !== gameKey(game) && (g.date < game.date || (g.date === game.date && g.n < game.n)));
    return {
      me, day, games, game, rival, duels, sp,
      keys: gameKeys(franchise, schedule, game, duels, sp),
      myRecord: record(before, (g) => savedResult(franchise, g)),
      rivalForm: realForm(schedule, game.rival, game.date),
      myRank: divisionRank(franchise, schedule, me.abbr, game.date),
      rivalRank: divisionRank(franchise, schedule, game.rival, game.date),
      series: { i: series.findIndex((g) => gameKey(g) === gameKey(game)) + 1, n: series.length, real: record(series, realResult), mine: record(series, (g) => savedResult(franchise, g)) },
      upcoming: games.filter((g) => g.date > game.date || (g.date === game.date && g.n > game.n)).slice(0, 6),
    } as const;
  }, [franchise, schedule, focusKey]);
}
type Matchup = ReturnType<typeof useMatchup>;

const gameLabel = (g: Game, day: string) =>
  `${g.date === day ? t('Hoy') : `${weekday(g.date)} ${shortDate(g.date)}`} · ${g.away ? t('fuera') : t('en casa')}${g.n > 1 ? ` · ${t('2º partido')}` : ''}`;

const rankText = (n: number | null, team?: LeagueTeam) => (n && team ? `${n}º` : '');

/** The navy band of a game: both teams, averages, records and the result (or VS). */
function MatchHeader({ franchise, m, label, action, onScore }: { franchise: Franchise; m: Matchup; label: string; action?: ReactNode; onScore: () => void }) {
  if (!m.game || !m.me) return null;
  const g = m.game;
  const r = savedResult(franchise, g);
  const real = realResult(g);
  const myAvg = sideOvr(m.duels!, 'mine', m.sp!.mine);
  const theirAvg = sideOvr(m.duels!, 'theirs', m.sp!.theirs);
  const rf = m.rivalForm!;
  const save = franchise.saveStandings?.rows;
  return (
    <div className="mh">
      <div className="mh-top">
        <span className="mh-label"><Ic as={Baseball} />{label}</span>
        {action && <span className="mh-action">{action}</span>}
      </div>
      <div className="mh-teams">
        <TeamBadge team={m.me} size="lg" />
        <div className="mh-side">
          <b>{nickname(m.me)}</b>
          <small>{myAvg !== null ? <>{t('Media')} <b>{myAvg}</b></> : t('Añade tu plantilla')}</small>
          <small>{save?.[m.me.abbr] ? `${save[m.me.abbr][0]}-${save[m.me.abbr][1]}` : `${m.myRecord!.w}-${m.myRecord!.l}`}</small>
        </div>
        {r ? (
          <button className="mh-score" onClick={onScore} aria-label={t('Cambiar resultado')}>
            <span>{r[0]}-{r[1]}</span>
            <i className={r[0] > r[1] ? 'w' : 'l'}>{r[0] > r[1] ? t('Victoria') : t('Derrota')}</i>
          </button>
        ) : <button className="mh-vs" onClick={onScore} aria-label={t('Apuntar resultado')}>{g.away ? '@' : 'VS'}</button>}
        <div className="mh-side right">
          <b>{m.rival ? nickname(m.rival) : g.rival}</b>
          <small>{theirAvg !== null ? <>{t('Media')} <b>{theirAvg}</b></> : rivalPlayers(franchise, m.rival).length ? t('Pocos datos') : t('Sin datos')}</small>
          <small>{save?.[g.rival] ? `${save[g.rival][0]}-${save[g.rival][1]}` : `${rf.w}-${rf.l}`}{!save?.[g.rival] && rankText(m.rivalRank!, m.rival) ? ` · ${rankText(m.rivalRank!, m.rival)}` : ''}</small>
        </div>
        <TeamBadge team={m.rival} size="lg" />
      </div>
      <div className="mh-foot">
        <div>
          <span>{t('En la vida real')}: {real ? <b className={real[0] > real[1] ? 'w' : 'l'}>{real[0] > real[1] ? t('G') : t('P')} {real[0]}-{real[1]}</b> : '—'}{m.series!.n > 1 && <> ({t('partido {i} de {n}', { i: m.series!.i, n: m.series!.n })})</>}</span>
          <span>{t('Serie real')}: <b>{m.series!.real.w}-{m.series!.real.l}</b></span>
          {m.series!.mine.w + m.series!.mine.l > 0 && <span>{t('Tu serie')}: <b>{m.series!.mine.w}-{m.series!.mine.l}</b></span>}
        </div>
        <button className="mh-result" onClick={onScore}><Ic as={PenLine} />{t('Resultado')}</button>
      </div>
    </div>
  );
}

/** Tug of war from the centre towards the side that wins (a gap of `scale` fills that half). */
function TugBar({ a, b, ca, cb, scale = 10, thin }: { a?: number; b?: number; ca: string; cb: string; scale?: number; thin?: boolean }) {
  if (a === undefined || b === undefined) return <div className={`tug empty ${thin ? 'thin' : ''}`} />;
  const w = a > b ? 'a' : b > a ? 'b' : null;
  const pct = w ? Math.min(50, (Math.abs(a - b) / scale) * 50 + 3) : 0;
  return (
    <div className={`tug ${thin ? 'thin' : ''}`}>
      {w && <i style={{ background: w === 'a' ? ca : cb, width: `${pct}%`, ...(w === 'a' ? { right: '50%' } : { left: '50%' }) }} />}
      <b />
    </div>
  );
}

const colorOf = (team?: LeagueTeam, fallback = '#64748b') => team?.color ?? fallback;
/** Two teams with similar colours: use the second colour of the rival so the bars stay apart. */
function sideColors(me?: LeagueTeam, rival?: LeagueTeam) {
  const a = colorOf(me), b = colorOf(rival, '#94a3b8');
  const gap = (x: string, y: string) => { const n = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const [p, q] = [n(x), n(y)]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  return { ca: a, cb: gap(a, b) < 80 && rival?.color2 ? rival.color2 : b };
}

/** «◀ Blue Jays · Ganas 5 de 9 duelos · Rays ▶» */
function Tally({ duels, me, rival }: { duels: Duel[]; me: LeagueTeam; rival?: LeagueTeam }) {
  const both = duels.filter((d) => d.mine?.overall && d.theirs?.overall);
  const won = both.filter((d) => d.mine!.overall > d.theirs!.overall).length;
  const lost = both.filter((d) => d.mine!.overall < d.theirs!.overall).length;
  if (!both.length) return null;
  return <p className="tally">◀ {nickname(me)} · {t('Ganas {a} de {n} duelos', { a: won, n: both.length })}{lost ? ` · ${t('pierdes {b}', { b: lost })}` : ''} · {rival ? nickname(rival) : ''} ▶</p>;
}

function DuelRow({ label, a, b, ca, cb }: { label: string; a?: Player; b?: Player; ca: string; cb: string }) {
  const [open, setOpen] = useState(false);
  const win = a?.overall && b?.overall ? (a.overall > b.overall ? 'a' : b.overall > a.overall ? 'b' : null) : null;
  const rows: [string, number | undefined, number | undefined][] = a && b ? ([
    [t('Contacto'), avg(a.ratings.contactR, a.ratings.contactL), avg(b.ratings.contactR, b.ratings.contactL)],
    [t('Potencia'), avg(a.ratings.powerR, a.ratings.powerL), avg(b.ratings.powerR, b.ratings.powerL)],
    [t('Fildeo'), a.ratings.fielding, b.ratings.fielding],
    [t('Velocidad'), a.ratings.speed, b.ratings.speed],
    [t('Control'), a.ratings.control, b.ratings.control],
    [t('Velocidad lanz.'), a.ratings.velocity, b.ratings.velocity],
    [t('Edad'), a.age, b.age],
  ] as [string, number | undefined, number | undefined][]).filter(([, x, y]) => x !== undefined && y !== undefined) : [];
  return (
    <li className={`duel ${open ? 'open' : ''}`}>
      <button className="duel-top" onClick={() => setOpen(!open)} disabled={!rows.length} aria-expanded={open}>
        <span className={`dn left ${win === 'a' ? 'won' : ''}`}>
          {a ? <><b className="o" style={win === 'a' ? { background: ca } : undefined}>{a.overall || '—'}</b> {short(a.name)}</> : <span className="muted">—</span>}
        </span>
        <span className="dpos">{label}</span>
        <span className={`dn right ${win === 'b' ? 'won' : ''}`}>
          {b ? <>{short(b.name)} <b className="o" style={win === 'b' ? { background: cb } : undefined}>{b.overall || '—'}</b></> : <span className="muted">—</span>}
        </span>
      </button>
      <TugBar a={a?.overall || undefined} b={b?.overall || undefined} ca={ca} cb={cb} />
      {open && (
        <ul className="duel-skills">
          {rows.map(([k, x, y]) => (
            <li key={k}><b className={x! > y! && k !== t('Edad') ? 'won' : ''}>{x}</b><span>{k}</span><b className={y! > x! && k !== t('Edad') ? 'won' : ''}>{y}</b></li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Suggested batting order of either side against the other side's probable starter. */
function Lineup({ m, ca, cb }: { m: Matchup; ca: string; cb: string }) {
  const [side, setSide] = useState<'mine' | 'theirs'>('mine');
  const pitcher = side === 'mine' ? m.sp!.theirs : m.sp!.mine;
  const order = battingOrder(m.duels!, side, pitcher);
  const team = side === 'mine' ? m.me : m.rival;
  const color = side === 'mine' ? ca : cb;
  const handName = (h?: string) => (h === 'L' ? t('zurdo') : t('diestro'));
  return (
    <section className="card lineup">
      <div className="sectionhead">
        <h3 className="sectiontitle">{t('Alineación de bateo')}</h3>
        <div className="segmented small lu-seg" role="tablist">
          <button className={side === 'mine' ? 'on' : ''} onClick={() => setSide('mine')} role="tab" aria-selected={side === 'mine'}>{m.me ? nickname(m.me) : t('Tu equipo')}</button>
          <button className={side === 'theirs' ? 'on' : ''} onClick={() => setSide('theirs')} role="tab" aria-selected={side === 'theirs'}>{m.rival ? nickname(m.rival) : m.game!.rival}</button>
        </div>
      </div>
      {pitcher && <p className="lu-vs">{t('Contra {name}, {hand}', { name: pitcher.name, hand: handName(pitcher.throws) })}</p>}
      {order.length < 9 ? (
        <p className="muted">{side === 'mine' ? t('Faltan titulares en tu plantilla para completar los 9 bateadores.') : t('Haz una foto a la plantilla de {team} en tu partida para ver sus titulares.', { team: team?.name ?? m.game!.rival })}</p>
      ) : (
        <ol className="lu-list">
          <li className="lu-head" aria-hidden><span>#</span><span>{t('Bateador')}</span><span>{t('Pos')}</span><span>{t('Bat')}</span><span>{t('Con')}</span><span>{t('Pot')}</span></li>
          {order.map((s, i) => (
            <li key={s.player.id}>
              <span className="lu-n" style={{ background: color }}>{i + 1}</span>
              <span className="lu-name">{s.player.name} <small>{s.player.overall || '—'}</small></span>
              <span className="lu-pos">{s.position}</span>
              <span className={`lu-hand ${s.platoon ? 'edge' : ''}`} title={s.platoon ? t('Ventaja de mano contra el abridor') : undefined}>{s.player.bats}</span>
              <span className="lu-num">{s.contact ?? '—'}</span>
              <span className="lu-num">{s.power ?? '—'}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="small-print muted">
        {t('Orden sugerido con contacto y potencia contra la mano del abridor: los que más se embasan arriba, la mejor potencia 4º. En verde, quien batea desde el lado contrario al lanzador. En el juego puedes ajustarla antes del partido.')}
      </p>
    </section>
  );
}

const avg = (x?: number, y?: number) => (x === undefined && y === undefined ? undefined : Math.round(((x ?? y)! + (y ?? x)!) / 2));
const short = (name: string) => { const p = name.split(' '); return p.length > 1 ? `${p[0][0]}. ${p.slice(1).join(' ')}` : name; };

/** Duels at a glance in the card: «Ruiz 78 [C] ——|—— 82 Ferrer». */
function MatchupStrip({ duels, ca, cb, onOpen }: { duels: Duel[]; ca: string; cb: string; onOpen: () => void }) {
  const both = duels.filter((d) => d.mine?.overall && d.theirs?.overall);
  const won = both.filter((d) => d.mine!.overall > d.theirs!.overall).length;
  const lost = both.filter((d) => d.mine!.overall < d.theirs!.overall).length;
  return (
    <button className="mstrip" onClick={onOpen} aria-label={t('Duelos por posición')}>
      <span className="ms-head">
        <span className="gd-sec">{t('Duelos por posición')}</span>
        {both.length > 0 && <span className="ms-tally">{t('Ganas')} <b style={{ color: ca }}>{won}</b>-{lost}</span>}
      </span>
      {duels.filter((d) => d.mine || d.theirs).map((d) => {
        const a = d.mine, b = d.theirs;
        const w = a?.overall && b?.overall ? (a.overall > b.overall ? 'a' : b.overall > a.overall ? 'b' : null) : null;
        return (
          <span key={d.position} className="ms-row">
            <span className={`ms-n left ${w === 'a' ? 'won' : ''}`}>{a ? last(a.name) : '—'}</span>
            <b className="ms-o" style={{ color: w === 'a' ? ca : undefined }}>{a?.overall || ''}</b>
            <span className="ms-pos">{d.position}</span>
            <TugBar a={a?.overall || undefined} b={b?.overall || undefined} ca={ca} cb={cb} thin />
            <b className="ms-o" style={{ color: w === 'b' ? cb : undefined }}>{b?.overall || ''}</b>
            <span className={`ms-n ${w === 'b' ? 'won' : ''}`}>{b ? last(b.name) : '—'}</span>
          </span>
        );
      })}
    </button>
  );
}
const last = (name: string) => { const p = name.split(' '); return p.length > 1 ? p.slice(1).join(' ') : name; };

function KeyLine({ k }: { k: Key }) {
  return <p className={`keyline ${k.tone}`}><span aria-hidden>{k.tone === 'good' ? '▲' : k.tone === 'bad' ? '▼' : 'ℹ'}</span> {k.text}</p>;
}

/** The game in the Agenda: header, the duels at a glance, a key and the next games. */
export function GameDayCard({ franchise, schedule, onChange, onOpen, onOpenCalendar }: {
  franchise: Franchise; schedule: Schedule; onChange: (f: Franchise) => void; onOpen: () => void; onOpenCalendar: () => void;
}) {
  const m = useMatchup(franchise, schedule);
  const [scoring, setScoring] = useState(false);
  if (!m.me) return null;
  if (!m.game) return <section className="card"><h2 style={{ marginTop: 0 }}>{t('Temporada regular terminada')}</h2><p className="muted">{t('Tu equipo ya ha jugado sus 162 partidos.')}</p></section>;
  const { ca, cb } = sideColors(m.me, m.rival);
  const shown = m.duels!.filter((d) => d.mine || d.theirs);
  return (
    <section className="gdcard" aria-label={t('Día de partido')}>
      <MatchHeader franchise={franchise} m={m} label={`${t('Día de partido')} · ${gameLabel(m.game, m.day)}`} onScore={() => setScoring(true)}
        action={<button className="mh-link" onClick={onOpenCalendar}><Ic as={CalendarDays} />{t('Calendario')}</button>} />
      {(m.sp!.mine || m.sp!.theirs) && (
        <div className="gd-sp">
          <span className="gd-sec"><Ic as={Star} />{t('Abridores probables')}</span>
          <ul className="duels"><DuelRow label="SP" a={m.sp!.mine} b={m.sp!.theirs} ca={ca} cb={cb} /></ul>
        </div>
      )}
      {shown.length >= 3 && <MatchupStrip duels={m.duels!} ca={ca} cb={cb} onOpen={onOpen} />}
      {m.keys![0] && <div className="gd-key"><KeyLine k={m.keys![0]} /></div>}
      {m.upcoming!.length > 0 && (
        <div className="gd-next">
          <span className="gd-sub">{t('Próximos rivales')}</span>
          <ul>
            {m.upcoming!.map((g) => {
              const r = teamByAbbr(franchise, g.rival);
              return (
                <li key={gameKey(g)}>
                  <span className="mini" style={{ background: r?.color, boxShadow: `inset 0 -2px 0 ${r?.color2}` }}>{g.away && <i>@</i>}{g.rival}</span>
                  <small>{shortDate(g.date)}</small>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className="gd-foot"><button className="gd-go" onClick={onOpen}>{t('Previa completa')} ›</button></div>
      {scoring && <ScoreSheet franchise={franchise} games={m.games} game={m.game} onChange={onChange} onClose={() => setScoring(false)} />}
    </section>
  );
}

/** Your next games in a row, to jump between previews; the calendar itself is the Agenda's. */
function GamesStrip({ franchise, m, onPick, onCalendar }: { franchise: Franchise; m: Matchup; onPick: (key: string) => void; onCalendar: () => void }) {
  const ref = useRef<HTMLUListElement>(null);
  const from = Math.max(0, m.games.findIndex((g) => m.game && gameKey(g) === gameKey(m.game)) - 2);
  const list = m.games.slice(from, from + 14);
  const rec = record(m.games, (g) => savedResult(franchise, g));
  useEffect(() => { ref.current?.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [m.game]);
  return (
    <section className="gstrip" aria-label={t('Tus partidos')}>
      <div className="gs-head">
        <h2>{t('Próximos partidos')}</h2>
        <span>{t('Tu balance')} <b>{rec.w}-{rec.l}</b></span>
        <button onClick={onCalendar}><Ic as={CalendarDays} />{t('Calendario')}</button>
      </div>
      <ul className="gs-list" ref={ref}>
        {list.map((g) => {
          const r = teamByAbbr(franchise, g.rival);
          const s = savedResult(franchise, g);
          const on = !!m.game && gameKey(g) === gameKey(m.game);
          return (
            <li key={gameKey(g)}>
              <button className={`gs-game ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onPick(gameKey(g))}>
                <span className="mini" style={{ background: r?.color, boxShadow: `inset 0 -2px 0 ${r?.color2}` }}>{g.away && <i>@</i>}{g.rival}</span>
                <small>{shortDate(g.date)}</small>
                {s && <b className={s[0] > s[1] ? 'w' : 'l'}>{s[0] > s[1] ? t('G') : t('P')} {s[0]}-{s[1]}</b>}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Full preview of a game (Game Day page). */
export function GameDayPage({ franchise, onChange, onBack, showBack }: { franchise: Franchise; onChange: (f: Franchise) => void; onBack: () => void; showBack: boolean }) {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  useEffect(() => { loadSchedule().then(setSchedule); }, []);
  const [picked, setPicked] = useState<string | null>(null);
  // The save moved to another day (from the agenda column or the calendar): follow the next game again.
  const [shownDay, setShownDay] = useState(franchise.currentDate);
  if (shownDay !== franchise.currentDate) { setShownDay(franchise.currentDate); setPicked(null); }
  const m = useMatchup(franchise, schedule, picked);
  const [scoring, setScoring] = useState(false);
  const [calOpen, setCalOpen] = useState(false);

  const head = (
    <>
      {showBack && <button className="backlink" onClick={onBack}>‹ {t('Agenda')}</button>}
      <header className="pagehead hwhead"><small><Ic as={Baseball} />{t('Temporada')} 2026</small><h1>{t('Día de partido')}</h1></header>
    </>
  );
  if (!schedule) return <>{head}<p className="muted">{t('Cargando calendario…')}</p></>;
  if (!m.me || !m.game) return <>{head}<p className="card">{t('Tu equipo ya ha jugado sus 162 partidos.')}</p></>;
  const { ca, cb } = sideColors(m.me, m.rival);
  const hasRival = rivalPlayers(franchise, m.rival).length > 0;
  return (
    <div className="gdpage hw">
      {head}
      <GamesStrip franchise={franchise} m={m} onPick={setPicked} onCalendar={() => setCalOpen(true)} />
      <section className="gdcard">
        <MatchHeader franchise={franchise} m={m} label={gameLabel(m.game, m.day)} onScore={() => setScoring(true)} />
      </section>

      <section className="card">
        <h3 className="sectiontitle">{t('Abridores probables')}</h3>
        <ul className="duels"><DuelRow label="SP" a={m.sp!.mine} b={m.sp!.theirs} ca={ca} cb={cb} /></ul>
        <p className="small-print muted">{t('Según tu rotación de 5 abridores (por OVR) y el orden de los partidos. Puede variar por descansos o lesiones.')}</p>
      </section>

      <section className="card">
        <div className="sectionhead">
          <h3 className="sectiontitle">{t('Duelos por posición')}</h3>
          <SyncPhotos franchise={franchise} schedule={schedule} onChange={onChange} compact />
        </div>
        <Tally duels={m.duels!} me={m.me} rival={m.rival} />
        <ul className="duels">
          {m.duels!.map((d) => <DuelRow key={d.position} label={d.position} a={d.mine} b={d.theirs} ca={ca} cb={cb} />)}
        </ul>
        <p className="small-print muted">
          {hasRival ? t('Titulares según la plantilla que tienes de cada equipo. Toca un duelo para comparar sus ratings.') : t('Haz una foto a la plantilla de {team} en tu partida para ver sus titulares.', { team: m.rival?.name ?? m.game.rival })}
        </p>
      </section>

      <Lineup m={m} ca={ca} cb={cb} />

      {m.keys!.length > 0 && (
        <section className="card">
          <h3 className="sectiontitle">{t('Claves del partido')}</h3>
          {m.keys!.map((k) => <KeyLine key={k.text} k={k} />)}
        </section>
      )}

      <section className="card">
        <h3 className="sectiontitle">{t('Forma real de {team}', { team: m.rival ? nickname(m.rival) : m.game.rival })}</h3>
        <div className="formgrid">
          <span><b>{m.rivalForm!.w}-{m.rivalForm!.l}</b><small>{t('Balance')}</small></span>
          <span><b>{m.rivalForm!.last10.w}-{m.rivalForm!.last10.l}</b><small>{t('Últimos 10')}</small></span>
          <span><b>{m.rivalForm!.streak ? `${m.rivalForm!.streak[0] === 'W' ? t('G') : t('P')}${m.rivalForm!.streak.slice(1)}` : '—'}</b><small>{t('Racha')}</small></span>
          <span><b>{m.rivalForm!.home.w}-{m.rivalForm!.home.l}</b><small>{t('En casa')}</small></span>
          <span><b>{m.rivalForm!.away.w}-{m.rivalForm!.away.l}</b><small>{t('Fuera')}</small></span>
        </div>
      </section>

      {scoring && <ScoreSheet franchise={franchise} games={m.games} game={m.game} onChange={onChange} onClose={() => setScoring(false)} />}
      {calOpen && <SeasonCalendar franchise={franchise} schedule={schedule} onChange={(f) => { setPicked(null); onChange(f); }} onClose={() => setCalOpen(false)} />}
    </div>
  );
}
