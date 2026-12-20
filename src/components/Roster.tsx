import { useMemo, useState } from 'react';
import { LEVELS, levelLabel, POSITIONS, type Player } from '../types';

type SortKey = 'overall' | 'age' | 'name' | 'salary' | 'years';

export default function Roster({ players, onSelect, onAdd }: { players: Player[]; onSelect: (p: Player) => void; onAdd: () => void }) {
  const [level, setLevel] = useState<string>('MLB');
  const [pos, setPos] = useState<string>('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortKey>('overall');

  const list = useMemo(() => {
    const r = players.filter((p) =>
      (!level || p.level === level) &&
      (!pos || p.primaryPosition === pos || p.secondaryPositions.includes(pos as Player['primaryPosition'])) &&
      (!q || p.name.toLowerCase().includes(q.toLowerCase()))
    );
    const val = (p: Player) =>
      sort === 'salary' ? p.contract.salary : sort === 'years' ? p.contract.yearsLeft : sort === 'name' ? 0 : p[sort];
    return r.sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'age' ? val(a) - val(b) : val(b) - val(a)));
  }, [players, level, pos, q, sort]);

  return (
    <>
      <div className="filters">
        <input placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="">Todos los niveles</option>
          {LEVELS.map((l) => <option key={l} value={l}>{levelLabel(l)}</option>)}
        </select>
        <select value={pos} onChange={(e) => setPos(e.target.value)}>
          <option value="">Todas las posiciones</option>
          {POSITIONS.map((p) => <option key={p}>{p}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="overall">Ordenar: OVR</option>
          <option value="age">Ordenar: Edad</option>
          <option value="salary">Ordenar: Salario</option>
          <option value="years">Ordenar: Años contrato</option>
          <option value="name">Ordenar: Nombre</option>
        </select>
      </div>
      <button className="primary" onClick={onAdd}>+ Añadir jugador</button>
      <p className="muted">{list.length} jugador(es)</p>
      <table className="roster">
        <thead>
          <tr><th>OVR</th><th>Nombre</th><th>Pos</th><th>Edad</th><th>Pot</th><th>Salario</th><th>Años</th></tr>
        </thead>
        <tbody>
          {list.map((p) => (
            <tr key={p.id} onClick={() => onSelect(p)}>
              <td className="ovr">{p.overall}</td>
              <td>{p.name}{p.level !== 'MLB' && <span className="muted"> · {p.level}</span>}</td>
              <td>{p.primaryPosition}{p.secondaryPositions.length ? <span className="muted">/{p.secondaryPositions.join('/')}</span> : null}</td>
              <td>{p.age}</td>
              <td>{p.potential ?? '–'}</td>
              <td>{p.contract.salary.toFixed(1)}</td>
              <td>{p.contract.yearsLeft}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
