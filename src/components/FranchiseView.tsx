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

type Tab = 'summary' | 'roster' | 'market' | 'photo' | 'data';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void; onBack: () => void; onDelete: () => void }

export default function FranchiseView({ franchise, onChange, onBack, onDelete }: Props) {
  const [tab, setTab] = useState<Tab>('summary');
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
        <button className="ghost" onClick={onBack} aria-label="Volver">‹</button>
        <h1>{franchise.team} <small>{franchise.season}</small></h1>
      </header>
      <nav className="tabs">
        <button className={tab === 'summary' ? 'active' : ''} onClick={() => setTab('summary')}>Equipo</button>
        <button className={tab === 'roster' ? 'active' : ''} onClick={() => setTab('roster')}>Plantilla</button>
        <button className={tab === 'market' ? 'active' : ''} onClick={() => setTab('market')}>Mercado</button>
        <button className={tab === 'photo' ? 'active' : ''} onClick={() => setTab('photo')}>Foto</button>
        <button className={tab === 'data' ? 'active' : ''} onClick={() => setTab('data')}>Datos</button>
      </nav>
      <main className="content">
        {tab === 'summary' && <Summary franchise={franchise} onSelect={setEditing} />}
        {tab === 'roster' && <Roster players={franchise.players.filter(isMine)} onSelect={setEditing} onAdd={() => { setNewTeam(undefined); setEditing('new'); }} />}
        {tab === 'market' && <Market franchise={franchise} onChange={onChange} onSelect={setEditing} onAdd={(team) => { setNewTeam(team); setEditing('new'); }} />}
        {tab === 'photo' && <PhotoImport franchise={franchise} onChange={onChange} onDone={() => setTab('roster')} />}
        {tab === 'data' && <ImportExport franchise={franchise} onChange={onChange} onDelete={onDelete} />}
        <Disclaimer />
      </main>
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
