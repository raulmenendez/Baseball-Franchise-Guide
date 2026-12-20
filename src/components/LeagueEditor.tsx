import { useState } from 'react';
import type { Franchise } from '../types';
import { byDivision, defaultTeams, teamsOf, type LeagueTeam } from '../league';

/** Rename teams on this device and pick which one is yours. Player assignments follow the rename. */
export default function LeagueEditor({ franchise, onChange }: { franchise: Franchise; onChange: (f: Franchise) => void }) {
  const teams = teamsOf(franchise);
  const [draft, setDraft] = useState<Record<string, string>>({});

  const rename = (t: LeagueTeam, name: string) => {
    const clean = name.trim();
    setDraft(({ [t.id]: _, ...rest }) => rest);
    if (!clean || clean === t.name || teams.some((x) => x.id !== t.id && x.name === clean)) return;
    onChange({
      ...franchise,
      teams: teams.map((x) => (x.id === t.id ? { ...x, name: clean } : x)),
      team: franchise.myTeamId === t.id ? clean : franchise.team,
      players: franchise.players.map((p) => (p.team === t.name ? { ...p, team: clean } : p)),
    });
  };

  const setMine = (t: LeagueTeam) => {
    if (franchise.myTeamId === t.id) return;
    onChange({ ...franchise, myTeamId: t.id, team: t.name, teams });
  };

  const reset = () => {
    const defs = new Map(defaultTeams().map((t) => [t.id, t.name]));
    const colors = new Map(defaultTeams().map((t) => [t.id, t]));
    const renamed = new Map(teams.map((t) => [t.name, defs.get(t.id) ?? t.name]));
    onChange({
      ...franchise,
      teams: teams.map((t) => ({ ...t, name: defs.get(t.id) ?? t.name, color: colors.get(t.id)?.color ?? t.color, color2: colors.get(t.id)?.color2 ?? t.color2 })),
      team: franchise.myTeamId ? defs.get(franchise.myTeamId) ?? franchise.team : franchise.team,
      players: franchise.players.map((p) => (p.team && renamed.has(p.team) ? { ...p, team: renamed.get(p.team) } : p)),
    });
  };

  return (
    <section className="card">
      <h2 style={{ marginTop: 0 }}>Liga</h2>
      <p className="muted">
        30 equipos en 2 ligas y 6 divisiones, con la estructura de la temporada 2026. Puedes cambiar el nombre de
        cualquier equipo; los cambios se guardan en este dispositivo.
      </p>
      {byDivision(teams).map((l) => (
        <div key={l.league}>
          <h3 className="leaguehead">{l.league}</h3>
          <div className="divgrid">
            {l.divisions.map((d) => (
              <div key={d.division} className="divbox">
                <h4>{d.division}</h4>
                {d.teams.map((t) => (
                  <div key={t.id} className={`teamrow ${franchise.myTeamId === t.id ? 'mine' : ''}`}>
                    <span className="swatch" style={{ background: t.color, borderColor: t.color2 }} />
                    <input
                      aria-label={`Nombre de ${t.abbr}`}
                      value={draft[t.id] ?? t.name}
                      onChange={(e) => setDraft({ ...draft, [t.id]: e.target.value })}
                      onBlur={(e) => rename(t, e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    />
                    <button className={franchise.myTeamId === t.id ? 'chip on' : 'chip'} onClick={() => setMine(t)} title="Marcar como mi equipo">
                      {franchise.myTeamId === t.id ? `★ ${t.abbr}` : t.abbr}
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
      <button onClick={reset}>Restaurar nombres originales</button>
    </section>
  );
}
