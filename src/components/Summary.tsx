import { isMine, type Franchise, type Player } from '../types';
import { depthChart, teamSummary, SLOTS } from '../analysis';

export default function Summary({ franchise, onSelect }: { franchise: Franchise; onSelect: (p: Player) => void }) {
  const s = teamSummary(franchise.players);
  const depth = depthChart(franchise.players);
  const needs = depth.filter((d) => d.flags.length);

  if (!franchise.players.some(isMine))
    return <p className="muted">Añade jugadores en la pestaña Plantilla o impórtalos desde Datos para ver el análisis del equipo.</p>;

  return (
    <>
      <section className="stats">
        <Stat label="Jugadores MLB" value={`${s.mlbCount}/26`} />
        <Stat label="Media OVR" value={s.avgOvr.toFixed(1)} />
        <Stat label="Edad media" value={s.avgAge.toFixed(1)} />
        <Stat
          label="Nómina MLB"
          value={`${s.payroll.toFixed(1)} M$`}
          sub={franchise.budget ? `de ${franchise.budget} M$` : undefined}
          warn={!!franchise.budget && s.payroll > franchise.budget}
        />
        <Stat label="Contratos que acaban" value={String(s.expiring)} />
      </section>

      <h2>Puntos a reforzar</h2>
      {needs.length === 0 ? <p className="muted">No veo huecos claros con los datos actuales.</p> : (
        <ul className="needs">
          {needs.map((d) => (
            <li key={d.position}><span className="pos">{d.position}</span> {d.flags.join(' · ')}</li>
          ))}
        </ul>
      )}

      <h2>Profundidad por posición</h2>
      <div className="depth">
        {depth.map((d) => (
          <div key={d.position} className={`card depthcard ${d.flags.length ? 'flagged' : ''}`}>
            <div className="depthhead">
              <span className="pos">{d.position}</span>
              <span className="muted">{d.starterAvg !== null ? `media ${d.starterAvg.toFixed(0)}` : 'vacío'} · {SLOTS[d.position]} plaza(s)</span>
            </div>
            <ol>
              {d.players.slice(0, SLOTS[d.position] + 2).map((p) => (
                <li key={p.id} className={d.starters.includes(p) ? "" : "bench"} onClick={() => onSelect(p)}>
                  <span className="ovr">{p.overall}</span> {p.name}
                  <span className="muted"> · {p.age}a{p.level !== 'MLB' ? ` · ${p.level}` : ''}{p.primaryPosition !== d.position ? ` · (${p.primaryPosition})` : ''}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </>
  );
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div className={`stat ${warn ? 'warn' : ''}`}>
      <span className="value">{value}</span>
      <span className="label">{label}{sub ? ` ${sub}` : ''}</span>
    </div>
  );
}
