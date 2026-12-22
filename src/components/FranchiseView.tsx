import { Ic } from './Icon';
import { Settings, SlidersHorizontal } from 'lucide-react';
import { ArrowLeftRight, CalendarDays, Camera, ClipboardList, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isMine, type Franchise, type Player } from '../types';
import Summary from './Summary';
import Roster from './Roster';
import ImportExport from './ImportExport';
import PlayerForm from './PlayerForm';
import PhotoImport from './PhotoImport';
import Market from './Market';
import RealMoves from './RealMoves';
import Stars from './Stars';
import { leagueStars } from '../stars';
import { rivalTeams, teamColors } from '../league';
import Disclaimer from './Disclaimer';
import Agenda from './Agenda';
import GameSetup from './GameSetup';
import { GameDayPage } from './GameDay';
import RealRosters from './RealRosters';
import LogoImporter from './LogoImporter';
import Standings from './Standings';
import Preferences from './Preferences';
import { t } from '../i18n';
import { teamTheme } from '../teamTheme';
import NextUp from './NextUp';
import { WIDE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';

type Tab = 'agenda' | 'summary' | 'roster' | 'stars' | 'market' | 'moves' | 'photo' | 'data' | 'setup' | 'gameday' | 'standings';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void; onBack: () => void; onDelete: () => void }

export default function FranchiseView({ franchise, onChange, onBack, onDelete }: Props) {
  // PC and landscape tablet show the agenda as a side column, so they open on Equipo instead.
  const wide = useMediaQuery(WIDE_QUERY);
  const [tab, setTab] = useState<Tab>(() => (window.matchMedia?.(WIDE_QUERY).matches ? 'summary' : 'agenda'));
  useEffect(() => { if (wide && tab === 'agenda') setTab('summary'); }, [wide, tab]);
  const go = (x: Tab) => { setTab(wide && x === 'agenda' ? 'summary' : x); window.scrollTo(0, 0); };
  const [calSignal, setCalSignal] = useState(0);
  const [editing, setEditing] = useState<Player | 'new' | null>(null);
  const [newTeam, setNewTeam] = useState<string | undefined>(undefined);

  const savePlayer = (p: Player) => {
    const exists = franchise.players.some((x) => x.id === p.id);
    onChange({ ...franchise, players: exists ? franchise.players.map((x) => (x.id === p.id ? p : x)) : [...franchise.players, p] });
    setEditing(null);
  };
  const deletePlayer = (id: string) => {
    onChange({ ...franchise, players: franchise.players.filter((x) => x.id !== id) });
    setEditing(null);
  };

  // Agenda and Game Day take your team's colours (on :root, so the sheets opened over the page get them too).
  const tc = teamColors(franchise);
  useEffect(() => {
    if (!tc) return;
    const vars = teamTheme(tc.color, tc.color2);
    const root = document.documentElement.style;
    for (const [k, v] of Object.entries(vars)) root.setProperty(k, v);
    return () => { for (const k of Object.keys(vars)) root.removeProperty(k); };
  }, [tc?.color, tc?.color2]);

  const settingsOn = tab === 'data' || tab === 'setup';
  const agendaEl = <Agenda franchise={franchise} onChange={onChange} goTo={go} onOpenGameDay={() => go('gameday')} calendarSignal={calSignal} />;

  return (
    <div className={`page ${wide ? 'layout-wide' : 'layout-narrow'} ${tab === 'agenda' || tab === 'gameday' || tab === 'standings' || tab === 'stars' ? 'hwbg' : ''}`} style={(() => { const c = teamColors(franchise); return c ? ({ '--navy': c.color, '--red': c.color2 } as React.CSSProperties) : undefined; })()}>
      <header className={`topbar ${wide ? 'hwtop' : ''}`}>
        <div className="topbar-in">
          <button className={wide ? 'tb-round' : 'ghost'} onClick={onBack} aria-label={t('Volver')}>‹</button>
          {wide ? (
            <button className="tb-brand" onClick={() => go('summary')}>
              <small>Franchise Guide</small>
              <b>{franchise.team} <span>{franchise.season}</span></b>
            </button>
          ) : (
            <h1>{franchise.team} <small>{franchise.season}</small></h1>
          )}
          {/* PC and landscape tablet: sections as text tabs in the header, like the basketball app */}
          {wide && (
            <nav className="topnav" aria-label={t('Secciones')}>
              {SECTIONS.map((x) => (
                <button key={x.id} className={tab === x.id ? 'on' : ''} aria-current={tab === x.id ? 'page' : undefined} onClick={() => go(x.id)}>
                  {t(x.label)}
                </button>
              ))}
            </nav>
          )}
          <button className={`${wide ? 'tb-round' : 'ghost'} settings ${settingsOn ? 'on' : ''}`} onClick={() => go('data')} aria-label={t('Ajustes')} title={t('Ajustes')}><Settings size={18} strokeWidth={2} aria-hidden /></button>
        </div>
        {wide && <div className="tb-stripes" aria-hidden />}
      </header>
      <div className="shell">
        <main className={`content ${wide ? '' : 'withnav'}`}>
          {tab === 'agenda' && !wide && <div className="agenda hw">{agendaEl}</div>}
          {tab === 'summary' && <Summary franchise={franchise} onSelect={setEditing} />}
          {/* Phone: the bottom bar has one Roster button for your players and the league's stars */}
          {!wide && (tab === 'roster' || tab === 'stars') && (
            <div className="segmented mkswitch">
              <button className={tab === 'roster' ? 'on' : ''} aria-pressed={tab === 'roster'} onClick={() => go('roster')}>{t('Mi plantilla')}</button>
              <button className={tab === 'stars' ? 'on' : ''} aria-pressed={tab === 'stars'} onClick={() => go('stars')}>{t('Estrellas')}</button>
            </div>
          )}
          {tab === 'stars' && <Stars franchise={franchise} onChange={onChange} onSelect={setEditing} />}
          {tab === 'roster' && <Roster players={franchise.players.filter(isMine)} franchisePlayers={leagueStars(franchise).find((s) => s.team.id === franchise.myTeamId)?.franchise ?? []} onSelect={setEditing} onAdd={() => { setNewTeam(undefined); setEditing('new'); }} />}
          {/* Phone: the bottom bar has one Market button for both; PC and landscape tablet have a tab for each */}
          {!wide && (tab === 'market' || tab === 'moves') && (
            <div className="segmented mkswitch">
              <button className={tab === 'market' ? 'on' : ''} aria-pressed={tab === 'market'} onClick={() => go('market')}>{t('Asistente')}</button>
              <button className={tab === 'moves' ? 'on' : ''} aria-pressed={tab === 'moves'} onClick={() => go('moves')}>{t('Movimientos reales')}</button>
            </div>
          )}
          {tab === 'moves' && <RealMoves franchise={franchise} onChange={onChange} />}
          {tab === 'market' && <Market franchise={franchise} onChange={onChange} onSelect={setEditing} onAdd={(team) => { setNewTeam(team); setEditing('new'); }} />}
          {tab === 'photo' && <PhotoImport franchise={franchise} onChange={onChange} onDone={() => go('roster')} />}
          {tab === 'data' && (
            <>
              <Preferences />
              <section className="card clickable setuplink" onClick={() => go('setup')}>
                <h3 className="sectiontitle" style={{ margin: 0 }}><Ic as={SlidersHorizontal} />{t('Configurar el juego')}</h3>
                <p className="muted" style={{ margin: '0.3rem 0 0' }}>{t('Ajustes de franquicia, estilo de juego y sliders recomendados para una simulación realista.')}</p>
              </section>
              <RealRosters franchise={franchise} onChange={onChange} />
              <LogoImporter />
              <ImportExport franchise={franchise} onChange={onChange} onDelete={onDelete} />
            </>
          )}
          {tab === 'setup' && <GameSetup />}
          {tab === 'standings' && <Standings franchise={franchise} onChange={onChange} />}
          {tab === 'gameday' && <GameDayPage franchise={franchise} onChange={onChange} onBack={() => go('agenda')} showBack={!wide} />}
          <Disclaimer />
        </main>
        {/* PC and landscape tablet: the whole agenda, fixed beside every section */}
        {wide && (
          <aside className="agendacol" aria-label={t('Agenda de la temporada')}>
            <div className="agenda hw">{agendaEl}</div>
          </aside>
        )}
      </div>
      {!wide && (
        <>
          {tab !== 'agenda' && tab !== 'gameday' && tab !== 'standings' && <NextUp franchise={franchise} onOpen={() => go('agenda')} />}
          <nav className="bottomnav" aria-label={t('Secciones')}>
            <NavBtn icon={ClipboardList} label={t('Equipo')} on={tab === 'summary'} onClick={() => go('summary')} />
            <NavBtn icon={Users} label={t('Plantilla')} on={tab === 'roster' || tab === 'stars'} onClick={() => go('roster')} />
            <button className={`navcenter ${tab === 'agenda' || tab === 'gameday' ? 'on' : ''}`} onClick={() => (tab === 'agenda' ? setCalSignal((n) => n + 1) : go('agenda'))} aria-current={tab === 'agenda' ? 'page' : undefined} aria-label={t('Agenda y calendario')}>
              <span className="navcircle" aria-hidden><CalendarDays size={24} strokeWidth={2} /></span>
            </button>
            <NavBtn icon={ArrowLeftRight} label={t('Mercado')} on={tab === 'market' || tab === 'moves'} onClick={() => go('market')} />
            <NavBtn icon={Camera} label={t('Foto')} on={tab === 'photo'} onClick={() => go('photo')} />
          </nav>
        </>
      )}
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

function NavBtn({ icon: Icon, label, on, onClick }: { icon: LucideIcon; label: string; on: boolean; onClick: () => void }) {
  return (
    <button className={on ? 'on' : ''} onClick={onClick} aria-current={on ? 'page' : undefined}>
      <Icon size={20} strokeWidth={on ? 2.25 : 1.75} aria-hidden /><small>{label}</small>
    </button>
  );
}
