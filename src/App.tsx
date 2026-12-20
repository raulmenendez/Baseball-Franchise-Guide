import { useEffect, useState } from 'react';
import type { Franchise } from './types';
import { loadFranchises, saveFranchises, newId } from './storage';
import FranchiseView from './components/FranchiseView';
import { demoFranchise } from './demo';
import { byDivision, defaultTeams, myTeam, nickname, type LeagueTeam } from './league';
import TeamBadge from './components/TeamBadge';
import Disclaimer from './components/Disclaimer';
import { OPENING_DAY } from './schedule';

export default function App() {
  const [franchises, setFranchises] = useState<Franchise[]>(loadFranchises);
  const [openId, setOpenId] = useState<string | null>(() => loadFranchises()[0]?.id ?? null);

  useEffect(() => saveFranchises(franchises), [franchises]);

  const open = franchises.find((f) => f.id === openId) ?? null;

  const update = (f: Franchise) =>
    setFranchises((list) => list.map((x) => (x.id === f.id ? { ...f, updatedAt: new Date().toISOString() } : x)));

  const remove = (id: string) => {
    if (!window.confirm('¿Borrar esta franquicia y todos sus datos?')) return;
    setFranchises((list) => list.filter((x) => x.id !== id));
    setOpenId(null);
  };

  const start = (team: LeagueTeam) => {
    const now = new Date().toISOString();
    const teams = defaultTeams();
    const f: Franchise = {
      id: newId(), name: team.name, team: team.name, season: 2026, teams, myTeamId: team.id, currentDate: OPENING_DAY,
      strategy: 'balanced', players: [], createdAt: now, updatedAt: now,
    };
    setFranchises((l) => [...l, f]);
    setOpenId(f.id);
  };

  if (open) return <FranchiseView franchise={open} onChange={update} onBack={() => setOpenId(null)} onDelete={() => remove(open.id)} />;

  return (
    <div className="home">
      <header className="homehero">
        <div className="brand">
          <span className="logo" aria-hidden>⚾</span>
          <div><p className="kicker">Baseball Franchise Guide</p><p className="brandname">Temporada 2026</p></div>
        </div>
        <h1>Lleva tu franquicia al día con el calendario real</h1>
        <p className="lead">
          En la primera temporada tu partida juega el calendario real de 2026. La app te dice qué toca cada día, cómo va tu
          equipo frente a la realidad y te ayuda con fichajes, traspasos y el draft.
        </p>
        <div className="chips">
          <span>📅 Agenda real</span><span>🔁 Traspasos</span><span>✍️ Agentes libres</span><span>📷 Fotos</span>
        </div>
      </header>

      <main className="content">
        {franchises.length > 0 && (
          <section>
            <h2 className="eyebrow-dark">Tus partidas</h2>
            <div className="saves">
              {franchises.map((f) => {
                const t = myTeam(f);
                return (
                  <button key={f.id} className="save" onClick={() => setOpenId(f.id)} style={{ borderColor: t?.color }}>
                    <TeamBadge team={t} />
                    <span><strong>{f.team}</strong><small>Temporada {f.season} · {f.players.filter((p) => !p.team).length} jugadores</small></span>
                    <span className="go">›</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section>
          <h2 className="eyebrow-dark">{franchises.length ? 'Empezar otra partida' : '¿Con qué equipo juegas?'}</h2>
          <p className="muted">La app toma los colores de tu equipo. Puedes cambiarlo más tarde en Datos.</p>
          {byDivision(defaultTeams()).map((l) => (
            <div key={l.league}>
              <h3 className="leaguetitle">{l.league}</h3>
              {l.divisions.map((d) => (
                <div key={d.division}>
                  <h4 className="divtitle">{d.division}</h4>
                  <div className="teamgrid">
                    {d.teams.map((t) => (
                      <button key={t.id} className="teampick" onClick={() => start(t)}>
                        <TeamBadge team={t} />
                        <span><small>{t.city}</small><strong>{nickname(t)}</strong></span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
          <p className="center"><button className="linkish" onClick={() => { const d = demoFranchise(); setFranchises((l) => [...l, d]); setOpenId(d.id); }}>O prueba con una partida de ejemplo</button></p>
        </section>
        <Disclaimer />
      </main>
    </div>
  );
}
