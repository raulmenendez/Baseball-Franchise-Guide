import { useEffect, useState } from 'react';
import type { Franchise } from './types';
import { loadFranchises, saveFranchises, newId } from './storage';
import FranchiseView from './components/FranchiseView';
import { demoFranchise } from './demo';
import { defaultTeams } from './league';
import TeamSelect from './components/TeamSelect';
import Disclaimer from './components/Disclaimer';

export default function App() {
  const [franchises, setFranchises] = useState<Franchise[]>(loadFranchises);
  const [openId, setOpenId] = useState<string | null>(() => loadFranchises()[0]?.id ?? null);
  const [creating, setCreating] = useState(false);

  useEffect(() => saveFranchises(franchises), [franchises]);

  const open = franchises.find((f) => f.id === openId) ?? null;

  const update = (f: Franchise) =>
    setFranchises((list) => list.map((x) => (x.id === f.id ? { ...f, updatedAt: new Date().toISOString() } : x)));

  const remove = (id: string) => {
    if (!window.confirm('¿Borrar esta franquicia y todos sus datos?')) return;
    setFranchises((list) => list.filter((x) => x.id !== id));
    setOpenId(null);
  };

  if (open) return <FranchiseView franchise={open} onChange={update} onBack={() => setOpenId(null)} onDelete={() => remove(open.id)} />;

  return (
    <div className="page">
      <header className="topbar"><h1>⚾ Baseball Franchise Guide</h1></header>
      <main className="content">
        <h2>Tus franquicias</h2>
        {franchises.length === 0 && <p className="muted">Todavía no tienes ninguna. Crea la primera para empezar.</p>}
        <ul className="cards">
          {franchises.map((f) => (
            <li key={f.id} className="card clickable" onClick={() => setOpenId(f.id)}>
              <strong>{f.name}</strong>
              <span className="muted">{f.team} · Temporada {f.season} · {f.players.filter((p) => !p.team).length} jugadores</span>
            </li>
          ))}
        </ul>
        {creating ? (
          <NewFranchiseForm
            onCancel={() => setCreating(false)}
            onCreate={(f) => { setFranchises((l) => [...l, f]); setOpenId(f.id); setCreating(false); }}
          />
        ) : (
          <div className="row">
            <button className="primary" onClick={() => setCreating(true)}>+ Nueva franquicia</button>
            <button onClick={() => { const d = demoFranchise(); setFranchises((l) => [...l, d]); setOpenId(d.id); }}>Probar con datos de ejemplo</button>
          </div>
        )}
        <Disclaimer />
      </main>
    </div>
  );
}

function NewFranchiseForm({ onCreate, onCancel }: { onCreate: (f: Franchise) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [teams] = useState(defaultTeams);
  const [team, setTeam] = useState('');
  const [season, setSeason] = useState(new Date().getFullYear());
  const [budget, setBudget] = useState('');
  return (
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault();
        const now = new Date().toISOString();
        onCreate({
          id: newId(), name: name || team, team, season, budget: budget ? Number(budget) : undefined,
          teams, myTeamId: teams.find((t) => t.name === team)?.id,
          players: [], createdAt: now, updatedAt: now,
        });
      }}
    >
      <label>Tu equipo<TeamSelect teams={teams} value={team} onChange={setTeam} placeholder="Elige tu equipo…" /></label>
      <p className="muted">Puedes cambiar el nombre de cualquier equipo en Datos → Liga.</p>
      <label>Nombre de la partida<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Opcional" /></label>
      <label>Temporada<input type="number" value={season} onChange={(e) => setSeason(Number(e.target.value))} /></label>
      <label>Presupuesto salarial (M$)<input type="number" step="0.1" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="Opcional" /></label>
      <div className="row">
        <button type="submit" className="primary" disabled={!team}>Crear</button>
        <button type="button" onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}
