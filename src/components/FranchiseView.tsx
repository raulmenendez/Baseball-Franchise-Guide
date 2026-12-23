import { ArrowLeftRight, CalendarDays, Camera, ClipboardList, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { isMine, type Franchise, type Player } from '../types';
import Summary from './Summary';
import Roster from './Roster';
import ImportExport from './ImportExport';
import PlayerForm from './PlayerForm';
import PhotoImport from './PhotoImport';
import Market from './Market';
import RealMoves, { type MovesView } from './RealMoves';
import { useNewRumors } from '../hooks/useNewRumors';
import { hasLiveRumors } from '../rumors';
import { indexMoves, loadMoves, type MovesFile } from '../moves';
import { OPENING_DAY, loadSchedule, type Schedule } from '../schedule';
import { newResults, useRealSeen } from '../realNews';
import { navBadges, pendingMoves, type NavBadge } from '../badges';
import { notify } from '../notices';
import Badge from './Badge';
import News from './News';
import Notices from './Notices';
import Stars from './Stars';
import { leagueStars } from '../stars';
import { rivalTeams, teamColors } from '../league';
import Disclaimer from './Disclaimer';
import Agenda from './Agenda';
import AgendaResizer from './AgendaResizer';
import GameSetup from './GameSetup';
import { GameDayPage } from './GameDay';
import RealRosters from './RealRosters';
import LogoImporter from './LogoImporter';
import Standings, { showStandingsView } from './Standings';
import Header, { type Tab } from './Header';
import MoveLog from './MoveLog';
import { logChange } from '../log';
import { t } from '../i18n';
import { teamTheme } from '../teamTheme';
import NextUp from './NextUp';
import { WIDE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void; saves: Franchise[]; onOpenSave: (id: string) => void; onBack: () => void; onDelete: () => void }

export default function FranchiseView({ franchise, onChange, saves, onOpenSave, onBack, onDelete }: Props) {
  // PC and landscape tablet show the agenda as a side column, so they open on Equipo instead.
  const wide = useMediaQuery(WIDE_QUERY);
  const [tab, setTab] = useState<Tab>(() => (window.matchMedia?.(WIDE_QUERY).matches ? 'summary' : 'agenda'));
  useEffect(() => { if (wide && tab === 'agenda') setTab('summary'); }, [wide, tab]);
  const go = (x: Tab) => { setTab(wide && x === 'agenda' ? 'summary' : x); setRequest((r) => (r.view === 'done' ? r : { view: 'done', n: r.n + 1 })); window.scrollTo(0, 0); };
  const [calSignal, setCalSignal] = useState(0);
  const [editing, setEditing] = useState<Player | 'new' | null>(null);
  const [newTeam, setNewTeam] = useState<string | undefined>(undefined);

  const savePlayer = (p: Player) => {
    const exists = franchise.players.some((x) => x.id === p.id);
    onChange(logChange(franchise, { ...franchise, players: exists ? franchise.players.map((x) => (x.id === p.id ? p : x)) : [...franchise.players, p] }, 'edit'));
    setEditing(null);
  };
  const deletePlayer = (id: string) => {
    onChange({ ...franchise, players: franchise.players.filter((x) => x.id !== id) });
    notify(t('Jugador borrado.'));
    setEditing(null);
  };

  // Badges and news, as in the basketball app: real moves due by the day of the save and what is new in the real league
  const day = franchise.currentDate ?? OPENING_DAY;
  const [real, setReal] = useState<{ moves: MovesFile | null; schedule: Schedule } | null>(null);
  useEffect(() => {
    let on = true;
    Promise.all([loadMoves(), loadSchedule()]).then(([moves, schedule]) => on && setReal({ moves, schedule }));
    return () => { on = false; };
  }, []);
  const moves = useMemo(() => real?.moves?.moves ?? [], [real]);
  const index = useMemo(() => indexMoves(franchise, moves), [franchise, moves]);
  const pending = useMemo(() => pendingMoves(franchise, moves, index, day), [franchise, moves, index, day]);
  const seen = useRealSeen(franchise.id);
  const results = useMemo(() => (real ? newResults(real.schedule, day, seen) : 0), [real, day, seen]);
  const rumors = useNewRumors(hasLiveRumors(franchise));
  // Opens Movimientos reales on what a notice is about (n remounts it there); any other way in starts it as usual.
  const [request, setRequest] = useState<{ view: MovesView; n: number }>({ view: 'done', n: 0 });
  const openMoves = (view: MovesView) => { go('moves'); setRequest((r) => ({ view, n: r.n + 1 })); };
  const badges = useMemo(() => navBadges(franchise, moves, index, day, pending, { rumors, results }), [franchise, moves, index, day, pending, rumors, results]);

  // Agenda and Game Day take your team's colours (on :root, so the sheets opened over the page get them too).
  const tc = teamColors(franchise);
  useEffect(() => {
    if (!tc) return;
    const vars = teamTheme(tc.color, tc.color2);
    const root = document.documentElement.style;
    for (const [k, v] of Object.entries(vars)) root.setProperty(k, v);
    return () => { for (const k of Object.keys(vars)) root.removeProperty(k); };
  }, [tc?.color, tc?.color2]);

  const agendaEl = <Agenda franchise={franchise} onChange={onChange} goTo={go} onOpenGameDay={() => go('gameday')} calendarSignal={calSignal} />;

  return (
    <div className={`page ${wide ? 'layout-wide' : 'layout-narrow'} ${tab === 'agenda' || tab === 'gameday' || tab === 'standings' || tab === 'stars' || tab === 'log' ? 'hwbg' : ''}`} style={(() => { const c = teamColors(franchise); return c ? ({ '--navy': c.color, '--red': c.color2 } as React.CSSProperties) : undefined; })()}>
      <Header franchise={franchise} onChange={onChange} saves={saves} onOpenSave={onOpenSave} onBack={onBack} onDelete={onDelete} wide={wide} tab={tab} go={go} sections={SECTIONS} badges={badges} />
      <div className="shell">
        <main className={`content ${wide ? '' : 'withnav'}`}>
          <News saveId={franchise.id} trades={pending.trades} signings={pending.signings} rumors={rumors} results={tab === 'standings' ? 0 : results}
            onOpen={(what) => {
              if (what === 'results') { showStandingsView('results'); go('standings'); }
              else openMoves(what === 'rumors' ? 'rumors' : what === 'signings' ? 'pendingSignings' : 'pending');
            }} />
          {tab === 'agenda' && !wide && <div className="agenda hw">{agendaEl}</div>}
          {tab === 'summary' && <Summary franchise={franchise} onSelect={setEditing} />}
          {/* Phone: the bottom bar has one Roster button for your players and the league's stars */}
          {!wide && (tab === 'roster' || tab === 'stars') && (
            <div className="segmented mkswitch">
              <button className={tab === 'roster' ? 'on' : ''} aria-pressed={tab === 'roster'} onClick={() => go('roster')}>{t('Mi plantilla')}</button>
              <button className={tab === 'stars' ? 'on' : ''} aria-pressed={tab === 'stars'} onClick={() => go('stars')}>{t('Estrellas')}<Badge badge={badges.stars} /></button>
            </div>
          )}
          {tab === 'stars' && <Stars franchise={franchise} onChange={onChange} onSelect={setEditing} />}
          {tab === 'roster' && <Roster players={franchise.players.filter(isMine)} franchisePlayers={leagueStars(franchise).find((s) => s.team.id === franchise.myTeamId)?.franchise ?? []} onSelect={setEditing} onAdd={() => { setNewTeam(undefined); setEditing('new'); }} />}
          {/* Phone: the bottom bar has one Market button for both; PC and landscape tablet have a tab for each */}
          {!wide && (tab === 'market' || tab === 'moves') && (
            <div className="segmented mkswitch">
              <button className={tab === 'market' ? 'on' : ''} aria-pressed={tab === 'market'} onClick={() => go('market')}>{t('Asistente')}</button>
              <button className={tab === 'moves' ? 'on' : ''} aria-pressed={tab === 'moves'} onClick={() => go('moves')}>{t('Movimientos reales')}<Badge badge={badges.moves} /></button>
            </div>
          )}
          {tab === 'moves' && <RealMoves key={request.n} initialView={request.view} pending={pending} franchise={franchise} onChange={onChange} />}
          {tab === 'market' && <Market franchise={franchise} onChange={onChange} onSelect={setEditing} onAdd={(team) => { setNewTeam(team); setEditing('new'); }} />}
          {tab === 'photo' && <PhotoImport franchise={franchise} onChange={onChange} onDone={() => go('roster')} />}
          {tab === 'data' && (
            <>
              <RealRosters franchise={franchise} onChange={onChange} />
              <LogoImporter />
              <ImportExport franchise={franchise} onChange={onChange} />
            </>
          )}
          {tab === 'setup' && <GameSetup />}
          {tab === 'log' && <MoveLog franchise={franchise} onChange={onChange} onOpenMoves={() => go('moves')} />}
          {tab === 'standings' && <Standings franchise={franchise} onChange={onChange} />}
          {tab === 'gameday' && <GameDayPage franchise={franchise} onChange={onChange} onBack={() => go('agenda')} showBack={!wide} />}
          <Disclaimer />
        </main>
        {/* PC and landscape tablet: the whole agenda, fixed beside every section; its left edge can be dragged */}
        {wide && (
          <aside className="agendacol" aria-label={t('Agenda de la temporada')}>
            <AgendaResizer />
            <div className="agendascroll"><div className="agenda hw">{agendaEl}</div></div>
          </aside>
        )}
      </div>
      {!wide && (
        <>
          {tab !== 'agenda' && tab !== 'gameday' && tab !== 'standings' && <NextUp franchise={franchise} onChange={onChange} due={pending.all} index={index} onOpen={() => go('agenda')} />}
          <nav className="bottomnav" aria-label={t('Secciones')}>
            <NavBtn icon={ClipboardList} label={t('Equipo')} on={tab === 'summary'} onClick={() => go('summary')} />
            <NavBtn icon={Users} label={t('Plantilla')} on={tab === 'roster' || tab === 'stars'} onClick={() => go('roster')} badge={badges.stars} />
            <button className={`navcenter ${tab === 'agenda' || tab === 'gameday' ? 'on' : ''}`} onClick={() => (tab === 'agenda' ? setCalSignal((n) => n + 1) : go('agenda'))} aria-current={tab === 'agenda' ? 'page' : undefined} ><span className="sr-only">{t('Agenda y calendario')}</span>
              <span className="navcircle" aria-hidden><CalendarDays size={24} strokeWidth={2} /></span>
              <Badge badge={badges.agenda} />
            </button>
            <NavBtn icon={ArrowLeftRight} label={t('Mercado')} on={tab === 'market' || tab === 'moves'} onClick={() => go('market')} badge={badges.moves} />
            <NavBtn icon={Camera} label={t('Foto')} on={tab === 'photo'} onClick={() => go('photo')} />
          </nav>
        </>
      )}
      <Notices franchise={franchise} onChange={onChange} />
      {editing && (
        <PlayerForm
          player={editing === 'new' ? null : editing}
          defaultTeam={newTeam}
          teams={rivalTeams(franchise)}
          onSave={savePlayer}
          onDelete={editing === 'new' ? undefined : () => deletePlayer(editing.id)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

const SECTIONS: { id: Tab; label: string }[] = [
  { id: 'summary', label: 'Equipo' },
  { id: 'roster', label: 'Plantilla' },
  { id: 'stars', label: 'Estrellas' },
  { id: 'gameday', label: 'Día de partido' },
  { id: 'standings', label: 'Clasificación' },
  { id: 'market', label: 'Mercado' },
  { id: 'moves', label: 'Movimientos' },
  { id: 'photo', label: 'Foto' },
];

function NavBtn({ icon: Icon, label, on, onClick, badge }: { icon: LucideIcon; label: string; on: boolean; onClick: () => void; badge?: NavBadge }) {
  return (
    <button className={on ? 'on' : ''} onClick={onClick} aria-current={on ? 'page' : undefined}>
      <Icon size={20} strokeWidth={on ? 2.25 : 1.75} aria-hidden /><small>{label}</small><Badge badge={badge} />
    </button>
  );
}
