import { ChevronLeft, ChevronRight, Cross, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { findGems, gemsFor, useGems } from '../gems';
import { OPENING_DAY } from '../schedule';
import { teamDepth, teamSummary } from '../analysis';
import { byDivision, myTeam, teamsOf, type LeagueTeam } from '../league';
import { leagueStars, type StarMove } from '../stars';
import { norm } from '../realLineups';
import { NINE, depthWithStarters, isInjured, rosterNine, rotationOf } from '../starters';
import { useTableTeam } from '../tableTeam';
import { isFreeAgent, isRetired, levelLabel, teamLabel, type Franchise, type Player } from '../types';
import { t } from '../i18n';
import type { Reality, RealPlayer } from '../reality';
import { rosterPlayers, type RosterFile } from '../rosters';
import { Pills } from './FilterBar';
import { Ic } from './Icon';
import PageHead from './PageHead';
import { RealityCard } from './RealityMeter';
import Roster from './Roster';
import { RosterBox, RosterHead, RosterList, RosterMore, RosterPlayer, RosterRow, RosterSheet, type RosterLine } from './RosterArt';
import SectionTabs from './SectionTabs';
import TeamBadge from './TeamBadge';
import { TeamPositions, TeamStats, weakSpots } from './TeamAnalysis';
import { TeamStarsCard } from './Stars';

interface Props {
  franchise: Franchise;
  /** Real moves still to do that change the stars of a team */
  changes: StarMove[];
  onChange: (f: Franchise) => void;
  onOpenMove: (c: StarMove) => void;
  onSelect: (p: Player) => void;
  /** `team`: undefined for yours */
  onAdd: (team?: string) => void;
  onPhoto: () => void;
  /** First season only: the rosters you start with, the real ones on the day of your save and how close yours are to them */
  file: RosterFile | null;
  real: Map<string, RealPlayer[]> | null;
  reality: Reality | null;
  onOpenGaps: () => void;
  /** The meter is already in the strip under the header */
  wide: boolean;
}

/** Which rosters: the ones of the start, your league or the real ones */
type Mode = 'start' | 'live' | 'real';

const changesText = (n: number) => (n === 1 ? t('1 cambio') : t('{n} cambios', { n }));

/**
 * Plantillas, as in the basketball app: one team in detail or the 30 of them. It opens on yours, and
 * any other shows the same: its stars, its players and what it lacks by position.
 */
export default function Teams({ franchise, changes, onChange, onOpenMove, onSelect, onAdd, onPhoto, file, real, reality, onOpenGaps, wide }: Props) {
  const [picked, setMode] = useState<Mode>('live');
  const mode = file && real ? picked : 'live';
  const me = myTeam(franchise);
  const teams = teamsOf(franchise);
  const [layout, setLayout] = useState<'team' | 'all'>('team');
  const [view, setView] = useState<'players' | 'positions'>('players');
  const [teamId, setTeamId] = useState(me?.id ?? teams[0]?.id);
  const team = teams.find((x) => x.id === teamId) ?? me ?? teams[0];
  const mine = !me || team.id === me.id;

  const start = useMemo(() => (mode === 'live' || !file ? NONE : rosterPlayers(franchise, file)), [mode, file, franchise.teams, franchise.myTeamId]);
  const byTeam = useMemo(() => {
    const out = new Map<string, Player[]>();
    if (mode === 'real' && real) {
      // The full card of each real player comes from the starting rosters.
      const cards = new Map(start.map((p) => [`${p.name}|${p.overall}`, p]));
      for (const [abbr, list] of real) {
        const x = teams.find((y) => y.abbr === abbr);
        if (x) out.set(x.name, list.flatMap((r) => cards.get(`${r.name}|${r.ovr}`) ?? []));
      }
      return out;
    }
    for (const p of mode === 'start' ? start : franchise.players) {
      if (isFreeAgent(p) || isRetired(p)) continue;
      const key = p.team ?? me?.name ?? '';
      const list = out.get(key);
      if (list) list.push(p); else out.set(key, [p]);
    }
    return out;
  }, [franchise.players, me?.name, mode, start, real]);
  const players = byTeam.get(me ? team.name : '') ?? NONE;
  const stars = useMemo(() => leagueStars(franchise), [franchise]);
  const depth = useMemo(() => teamDepth(players), [players]);
  const gemFile = useGems();
  // Who could fix each weak spot of your team
  const gems = useMemo(() => (mine && view === 'positions' ? findGems(franchise, gemFile, franchise.currentDate ?? OPENING_DAY) : []), [franchise, gemFile, mine, view]);
  const needs = depth.filter((d) => d.flags.length).length;
  // Teams whose stars have already changed in the real league, so the red dot of the section leads somewhere.
  const dueIn = (x: LeagueTeam) => (mode === 'live' ? changes.filter((c) => c.due && c.teams.includes(x.abbr)).length : 0);

  // Same order as the list: league, division, name.
  const groups = byDivision(teams).flatMap((l) => l.divisions.map((d) => ({ ...d, league: l.league })));
  const order = groups.flatMap((g) => g.teams);
  const step = (n: number) => setTeamId(order[(order.findIndex((x) => x.id === team.id) + n + order.length) % order.length].id);
  const s = stars.find((x) => x.team.id === team.id);

  // Teams unfolded in the list: yours to begin with
  const [open, setOpen] = useState<string[]>(me ? [me.id] : []);
  const toggle = (id: string) => setOpen((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  // A team opens from its top, and going back leaves the list where you were.
  const listScroll = useRef(0);
  const goTo = (to: 'team' | 'all', id?: string) => {
    if (id) setTeamId(id);
    if (to === layout) return;
    if (to === 'team') listScroll.current = window.scrollY;
    setLayout(to);
  };
  const last = useRef(layout);
  useEffect(() => {
    if (last.current === layout) return;
    last.current = layout;
    window.scrollTo(0, layout === 'team' ? 0 : listScroll.current);
  }, [layout]);
  // The starting and the real rosters have their own starters, without your notes.
  const shown = useMemo<Franchise>(() => (mode === 'live' ? franchise
    : { ...franchise, players: [...byTeam].flatMap(([name, list]) => list.map((p) => ({ ...p, team: name === me?.name ? undefined : name }))), injured: {}, setStarters: {}, myLineups: undefined }), [mode, franchise, byTeam, me?.name]);
  const art = useTableTeam(franchise)(team.abbr);
  const summary = teamSummary(players);

  return (
    <>
      <PageHead icon={Users} eyebrow={`${t('Temporada')} ${franchise.season} · ${mode === 'live' ? t('Tu liga') : mode === 'real' ? t('Liga real') : t('Inicio')}`}
        title={mode === 'live' ? t('Plantillas de tu liga') : mode === 'real' ? t('Plantillas reales') : t('Plantillas del inicio')} brief
        text={mode === 'live' ? t('Las plantillas actuales de tu liga, con todos los traspasos, fichajes y retiradas que has hecho.')
          : mode === 'real' ? t('Los 26 mejores jugadores de cada equipo en la liga real, en el día de tu partida. Solo para consultar.')
            : t('Las plantillas con las que empieza la partida (roster Live). Solo para consultar.')} />
      {!wide && reality && mode === 'live' && <RealityCard r={reality} onOpen={onOpenGaps} />}
      <SectionTabs active={layout}>
        <div className="pillrow">
          {file && real && <Pills label={t('Plantillas')} value={mode} onChange={setMode} options={[['start', t('Inicio')], ['live', t('Tu liga')], ['real', t('Real')]]} />}
          <Pills label={t('Vista')} value={layout} onChange={(v) => goTo(v)} options={[['all', t('Todos los equipos')], ['team', t('Detalle de equipo')]]} />
        </div>
      </SectionTabs>

      {layout === 'all' ? (
        <AllTeams franchise={shown} groups={groups} live={mode === 'live'} dueIn={dueIn} playersOf={(x) => byTeam.get(x.name) ?? NONE} open={open} onToggle={toggle} onOpen={(id) => goTo('team', id)} />
      ) : (
        <>
          <div className="teampicker">
            <button onClick={() => step(-1)} aria-label={t('Equipo anterior')}><ChevronLeft size={20} aria-hidden /></button>
            <TeamBadge team={team} />
            <select value={team.id} onChange={(e) => setTeamId(e.target.value)} aria-label={t('Equipo')}>
              {groups.map((g) => (
                <optgroup key={g.league + g.division} label={`${t(g.league)} · ${t(g.division)}`}>
                  {g.teams.map((x) => <option key={x.id} value={x.id}>{x.name}{x.id === me?.id ? ` (${t('Mi equipo')})` : ''}{dueIn(x) ? ` · ${changesText(dueIn(x))}` : ''}</option>)}
                </optgroup>
              ))}
            </select>
            <button onClick={() => step(1)} aria-label={t('Equipo siguiente')}><ChevronRight size={20} aria-hidden /></button>
          </div>
          {!mine && <button className="linkish backtomine" onClick={() => setTeamId(me!.id)}>‹ {t('Volver a mi equipo')}</button>}

          <RosterSheet team={art} city={team.name.slice(0, -art.name.length).trim() || t(team.league)}
            line={[`${t(team.league)} ${t(team.division)}`, t('{n} jugadores', { n: players.length }), summary.avgOvr ? t('Media OVR {n}', { n: summary.avgOvr.toFixed(0) }) : ''].filter(Boolean).join(' · ')}>
            {mode !== 'live' ? <ReadOnly franchise={franchise} players={players} real={mode === 'real'} /> : players.length > 0 && <TeamStats players={players} budget={mine ? franchise.budget : undefined} />}
          </RosterSheet>

          {mode === 'live' && <>

          <nav className="subtabs" aria-label={team.name}>
            <button className={view === 'players' ? 'active' : ''} aria-pressed={view === 'players'} onClick={() => setView('players')}>{t('Jugadores')}</button>
            <button className={view === 'positions' ? 'active' : ''} aria-pressed={view === 'positions'} onClick={() => setView('positions')}>{t('Por posición')}{needs > 0 && ` · ${needs === 1 ? t('1 a reforzar') : t('{n} a reforzar', { n: needs })}`}</button>
          </nav>
          {view === 'players'
            ? <>
                {s && <TeamStarsCard s={s} franchise={franchise} changes={changes.filter((c) => c.teams.includes(team.abbr))} onChange={onChange} onSelect={onSelect} onOpenMove={onOpenMove} />}
                <Roster key={team.id} franchise={franchise} team={mine ? undefined : team.name} players={players} stars={s} onChange={onChange} onSelect={onSelect} onAdd={() => onAdd(mine ? undefined : team.name)} onPhoto={onPhoto} />
              </>
            : players.length ? <TeamPositions franchise={franchise} depth={depthWithStarters(franchise, mine ? undefined : team.name, depth)} gemsAt={(d) => gemsFor(gems, d).slice(0, 2)} onSelect={onSelect} />
              : <p className="muted">{t('Añade jugadores o impórtalos desde el menú, en Datos y liga, para ver el análisis del equipo.')}</p>}
          </>}
        </>
      )}
    </>
  );
}
const NONE: Player[] = [];

/** Starting or real roster of a team, to look at; in the real one, who is somewhere else in your league. */
function ReadOnly({ franchise, players, real }: { franchise: Franchise; players: Player[]; real: boolean }) {
  const now = useMemo(() => {
    const out = new Map<string, Player>();
    for (const p of franchise.players) { const k = norm(p.name); const old = out.get(k); if (!old || p.overall > old.overall) out.set(k, p); }
    return out;
  }, [franchise.players]);
  const me = myTeam(franchise);
  const list = real ? players : [...players].sort((a, b) => Number(b.level === 'MLB') - Number(a.level === 'MLB') || b.overall - a.overall);
  if (!list.length) return <p className="rt-body">{t('Sin jugadores')}</p>;
  return (
    <ul>
      {list.map((p) => {
        const mine = now.get(norm(p.name));
        const away = real && mine && (mine.team ?? me?.name) !== (p.team ?? me?.name) ? teamLabel(mine) : null;
        return (
          <RosterPlayer key={p.id} num={p.primaryPosition} name={p.name} value={p.overall || '—'}
            sub={<>
              {[[p.primaryPosition, ...p.secondaryPositions.slice(0, 2)].join('/'), p.age ? t('{n} años', { n: p.age }) : '', p.level !== 'MLB' ? levelLabel(p.level) : ''].filter(Boolean).join(' · ')}
              {away && <span className="rt-warn"> · {t('en tu liga: {team}', { team: away })}</span>}
            </>} />
        );
      })}
    </ul>
  );
}

/** «T. J. McConnell» → «McConnell», «Vladimir Guerrero Jr.» → «Guerrero Jr.» */
const lastName = (name: string) => name.replace(/^\S+ (?:[A-Z]\. )*/, '');
const line = (pos: string, p: Player, covers?: Player): RosterLine => ({ id: pos, pos, name: p.name, note: covers && t('por {name}', { name: covers.name }), value: p.overall || '—' });

/** The 30 teams by division: a row each in its colours, which unfolds the nine and the rotation. */
function AllTeams({ franchise, groups, live, dueIn, playersOf, open, onToggle, onOpen }: {
  /** Your save, or the same with the rosters shown */
  franchise: Franchise; groups: { league: string; division: string; teams: LeagueTeam[] }[]; live: boolean; dueIn: (x: LeagueTeam) => number;
  playersOf: (x: LeagueTeam) => Player[]; open: string[]; onToggle: (id: string) => void; onOpen: (id: string) => void;
}) {
  const art = useTableTeam(franchise);
  const me = myTeam(franchise);
  const row = (x: LeagueTeam) => {
    const players = playersOf(x);
    const key = x.id === me?.id ? undefined : x.name;
    const { nine, covers } = rosterNine(franchise, key);
    const { list: rotation, covers: spCovers } = rotationOf(franchise, key);
    const starters = [...NINE.flatMap((pos) => nine[pos] ?? []), ...rotation];
    const best = [...new Set(starters)].sort((a, b) => b.overall - a.overall).slice(0, 3);
    const avg = teamSummary(players).avgOvr;
    const weak = players.length ? weakSpots(players) : 0;
    const due = dueIn(x);
    const hurt = live ? players.filter((p) => isInjured(franchise, p.id)) : [];
    return (
      <RosterRow key={x.id} team={art(x.abbr)} open={open.includes(x.id)} onToggle={() => onToggle(x.id)}
        line={best.map((p) => lastName(p.name)).join(', ') || t('Sin jugadores')}
        openLine={[t('{n} jugadores', { n: players.length }), players.length > 0 && (weak === 0 ? t('Sin huecos claros') : weak === 1 ? t('1 a reforzar') : t('{n} a reforzar', { n: weak }))].filter(Boolean).join(' · ')}
        badge={due > 0 ? changesText(due) : undefined} injured={{ n: hurt.length, label: t('Lesionados') }}
        value={avg > 0 ? avg.toFixed(0) : undefined} valueTitle={t('Media OVR del primer equipo')}>
        {starters.length > 0 && (
          <div className="rt-cols">
            <div><div className="rt-cap">{t('Alineación')}</div><RosterList players={NINE.flatMap((pos) => (nine[pos] ? [line(pos, nine[pos]!, covers[pos])] : []))} /></div>
            <div><div className="rt-cap">{t('Rotación')}</div><RosterList players={rotation.map((p, i) => line(`SP${i + 1}`, p, spCovers.get(p.id)))} /></div>
          </div>
        )}
        {hurt.length > 0 && <p className="rt-out"><Ic as={Cross} /><b>{t('Lesionados')}:</b> {hurt.map((p) => p.name).join(', ')}</p>}
        <RosterMore label={t('Plantilla completa y detalles')} onClick={() => onOpen(x.id)} />
      </RosterRow>
    );
  };
  return (
    <>
      <p className="muted">{t('Toca un equipo para ver sus titulares. El número es la media OVR de su primer equipo.')}</p>
      {groups.map((g) => (
        <section key={g.league + g.division} className="rt-group">
          <RosterHead title={t(g.division)} note={t(g.league)} />
          <RosterBox>{g.teams.map(row)}</RosterBox>
        </section>
      ))}
    </>
  );
}
