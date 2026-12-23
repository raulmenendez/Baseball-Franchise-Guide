import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { findGems, gemsFor, useGems } from '../gems';
import { OPENING_DAY } from '../schedule';
import { teamDepth, teamSummary } from '../analysis';
import { byDivision, myTeam, nickname, teamsOf, type LeagueTeam } from '../league';
import { headline, leagueStars, type StarMove } from '../stars';
import { isFreeAgent, isRetired, type Franchise, type Player } from '../types';
import { t } from '../i18n';
import Roster from './Roster';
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
}

const changesText = (n: number) => (n === 1 ? t('1 cambio') : t('{n} cambios', { n }));

/**
 * Plantillas, as in the basketball app: one team in detail or the 30 of them. It opens on yours, and
 * any other shows the same: its stars, its players and what it lacks by position.
 */
export default function Teams({ franchise, changes, onChange, onOpenMove, onSelect, onAdd, onPhoto }: Props) {
  const me = myTeam(franchise);
  const teams = teamsOf(franchise);
  const [layout, setLayout] = useState<'team' | 'all'>('team');
  const [view, setView] = useState<'players' | 'positions'>('players');
  const [teamId, setTeamId] = useState(me?.id ?? teams[0]?.id);
  const team = teams.find((x) => x.id === teamId) ?? me ?? teams[0];
  const mine = !me || team.id === me.id;

  const byTeam = useMemo(() => {
    const out = new Map<string, Player[]>();
    for (const p of franchise.players) {
      if (isFreeAgent(p) || isRetired(p)) continue;
      const key = p.team ?? me?.name ?? '';
      const list = out.get(key);
      if (list) list.push(p); else out.set(key, [p]);
    }
    return out;
  }, [franchise.players, me?.name]);
  const players = byTeam.get(me ? team.name : '') ?? NONE;
  const stars = useMemo(() => leagueStars(franchise), [franchise]);
  const depth = useMemo(() => teamDepth(players), [players]);
  const gemFile = useGems();
  // Who could fix each weak spot of your team
  const gems = useMemo(() => (mine && view === 'positions' ? findGems(franchise, gemFile, franchise.currentDate ?? OPENING_DAY) : []), [franchise, gemFile, mine, view]);
  const needs = depth.filter((d) => d.flags.length).length;
  // Teams whose stars have already changed in the real league, so the red dot of the section leads somewhere.
  const dueIn = (x: LeagueTeam) => changes.filter((c) => c.due && c.teams.includes(x.abbr)).length;

  // Same order as the list: league, division, name.
  const groups = byDivision(teams).flatMap((l) => l.divisions.map((d) => ({ ...d, league: l.league })));
  const order = groups.flatMap((g) => g.teams);
  const step = (n: number) => setTeamId(order[(order.findIndex((x) => x.id === team.id) + n + order.length) % order.length].id);
  const s = stars.find((x) => x.team.id === team.id);

  return (
    <>
      <SectionTabs active={layout}>
        <div className="segmented mkswitch">
          <button className={layout === 'team' ? 'on' : ''} aria-pressed={layout === 'team'} onClick={() => setLayout('team')}>{t('Por equipo')}</button>
          <button className={layout === 'all' ? 'on' : ''} aria-pressed={layout === 'all'} onClick={() => setLayout('all')}>{t('Los 30 equipos')}</button>
        </div>
      </SectionTabs>

      {layout === 'all' ? (
        <AllTeams groups={groups} mine={me?.id} dueIn={dueIn} stars={stars} playersOf={(x) => byTeam.get(x.name) ?? NONE} onOpen={(id) => { setTeamId(id); setLayout('team'); window.scrollTo(0, 0); }} />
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

          {players.length > 0 && <TeamStats players={players} budget={mine ? franchise.budget : undefined} />}

          <nav className="subtabs" aria-label={team.name}>
            <button className={view === 'players' ? 'active' : ''} aria-pressed={view === 'players'} onClick={() => setView('players')}>{t('Jugadores')}</button>
            <button className={view === 'positions' ? 'active' : ''} aria-pressed={view === 'positions'} onClick={() => setView('positions')}>{t('Por posición')}{needs > 0 && ` · ${needs === 1 ? t('1 a reforzar') : t('{n} a reforzar', { n: needs })}`}</button>
          </nav>
          {view === 'players'
            ? <>
                {s && <TeamStarsCard s={s} franchise={franchise} changes={changes.filter((c) => c.teams.includes(team.abbr))} onChange={onChange} onSelect={onSelect} onOpenMove={onOpenMove} />}
                <Roster key={team.id} franchise={franchise} players={players} stars={s} onChange={onChange} onSelect={onSelect} onAdd={() => onAdd(mine ? undefined : team.name)} onPhoto={onPhoto} />
              </>
            : players.length ? <TeamPositions depth={depth} gemsAt={(d) => gemsFor(gems, d).slice(0, 2)} onSelect={onSelect} />
              : <p className="muted">{t('Añade jugadores o impórtalos desde el menú, en Datos y liga, para ver el análisis del equipo.')}</p>}
        </>
      )}
    </>
  );
}
const NONE: Player[] = [];

/** The 30 teams by division: average, best player and weak spots; tapping one opens it. */
function AllTeams({ groups, mine, dueIn, stars, playersOf, onOpen }: {
  groups: { league: string; division: string; teams: LeagueTeam[] }[]; mine?: string; dueIn: (x: LeagueTeam) => number;
  stars: ReturnType<typeof leagueStars>; playersOf: (x: LeagueTeam) => Player[]; onOpen: (id: string) => void;
}) {
  return (
    <>
      <p className="muted">{t('Toca un equipo para abrirlo. El número es la media OVR de su primer equipo.')}</p>
      {groups.map((g) => (
        <section key={g.league + g.division}>
          <h2 className="divtitle">{t(g.league)} · {t(g.division)}</h2>
          <div className="tmgrid">
            {g.teams.map((x) => {
              const players = playersOf(x);
              const avg = teamSummary(players).avgOvr;
              const best = stars.find((y) => y.team.id === x.id);
              const star = best && headline(best).star;
              const weak = players.length ? weakSpots(players) : 0;
              const due = dueIn(x);
              return (
                <button key={x.id} className={`tmcard ${x.id === mine ? 'mine' : ''}`} style={{ borderTopColor: x.color }} onClick={() => onOpen(x.id)}>
                  <span className="tm-top"><TeamBadge team={x} size="sm" /><b>{nickname(x)}</b>{avg > 0 && <span className="tm-avg">{avg.toFixed(0)}</span>}</span>
                  {star && <span className="tm-star">{star.name} <small>{star.primaryPosition} · {star.overall}</small></span>}
                  <span className="tm-foot">
                    {players.length ? (weak === 0 ? t('Sin huecos claros') : weak === 1 ? t('1 a reforzar') : t('{n} a reforzar', { n: weak })) : t('Sin jugadores')}
                    {due > 0 && <em> · {changesText(due)}</em>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
