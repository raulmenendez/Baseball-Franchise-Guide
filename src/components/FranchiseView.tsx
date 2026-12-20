import { useState } from 'react';
import { isMine, type Franchise, type Player } from '../types';
import Summary from './Summary';
import Roster from './Roster';
import ImportExport from './ImportExport';
import PlayerForm from './PlayerForm';
import PhotoImport from './PhotoImport';
import Market from './Market';
import { rivalTeams, teamColors } from '../league';
import Disclaimer from './Disclaimer';
import Agenda from './Agenda';
import GameSetup from './GameSetup';
import Preferences from './Preferences';
import { t } from '../i18n';

type Tab = 'agenda' | 'summary' | 'roster' | 'market' | 'photo' | 'data' | 'setup';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void; onBack: () => void; onDelete: () => void }

export default function FranchiseView({ franchise, onChange, onBack, onDelete }: Props) {
  const [tab, setTab] = useState<Tab>('agenda');
  const go = (t: Tab) => { setTab(t); window.scrollTo(0, 0); };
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

  return (
    <div className="page" style={(() => { const c = teamColors(franchise); return c ? ({ '--navy': c.color, '--red': c.color2 } as React.CSSProperties) : undefined; })()}>
      <header className="topbar">
        <button className="ghost" onClick={onBack} aria-label={t('Volver')}>‹</button>
        <h1>{franchise.team} <small>{franchise.season}</small></h1>
        <button className={`ghost settings ${tab === 'data' || tab === 'setup' ? 'on' : ''}`} onClick={() => go('data')} aria-label={t('Ajustes')}>⚙︎</button>
      </header>
      <main className="content withnav">
        {tab === 'agenda' && <Agenda franchise={franchise} onChange={onChange} goTo={go} calendarSignal={calSignal} />}
        {tab === 'summary' && <Summary franchise={franchise} onSelect={setEditing} />}
        {tab === 'roster' && <Roster players={franchise.players.filter(isMine)} onSelect={setEditing} onAdd={() => { setNewTeam(undefined); setEditing('new'); }} />}
        {tab === 'market' && <Market franchise={franchise} onChange={onChange} onSelect={setEditing} onAdd={(team) => { setNewTeam(team); setEditing('new'); }} />}
        {tab === 'photo' && <PhotoImport franchise={franchise} onChange={onChange} onDone={() => go('roster')} />}
        {tab === 'data' && (
          <>
            <Preferences />
            <section className="card clickable setuplink" onClick={() => go('setup')}>
              <h3 className="sectiontitle" style={{ margin: 0 }}>🎛️ {t('Configurar el juego')}</h3>
              <p className="muted" style={{ margin: '0.3rem 0 0' }}>{t('Ajustes de franquicia, estilo de juego y sliders recomendados para una simulación realista.')}</p>
            </section>
            <ImportExport franchise={franchise} onChange={onChange} onDelete={onDelete} />
          </>
        )}
        {tab === 'setup' && <GameSetup />}
        <Disclaimer />
      </main>
      <nav className="bottomnav" aria-label={t('Secciones')}>
        <NavBtn icon="📋" label={t('Equipo')} on={tab === 'summary'} onClick={() => go('summary')} />
        <NavBtn icon="👥" label={t('Plantilla')} on={tab === 'roster'} onClick={() => go('roster')} />
        <button className={`navcenter ${tab === 'agenda' ? 'on' : ''}`} onClick={() => (tab === 'agenda' ? setCalSignal((n) => n + 1) : go('agenda'))} aria-label={t('Agenda y calendario')}><span>📅</span></button>
        <NavBtn icon="🔁" label={t('Mercado')} on={tab === 'market'} onClick={() => go('market')} />
        <NavBtn icon="📷" label={t('Foto')} on={tab === 'photo'} onClick={() => go('photo')} />
      </nav>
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

function NavBtn({ icon, label, on, onClick }: { icon: string; label: string; on: boolean; onClick: () => void }) {
  return (
    <button className={on ? 'on' : ''} onClick={onClick} aria-current={on ? 'page' : undefined}>
      <span aria-hidden>{icon}</span><small>{label}</small>
    </button>
  );
}
