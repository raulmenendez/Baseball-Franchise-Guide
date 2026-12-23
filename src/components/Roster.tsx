import { useMemo, useState } from 'react';
import { LEVELS, levelLabel, POSITIONS, type Player } from '../types';
import { t } from '../i18n';
import { FranchiseBadge } from './Stars';

type SortKey = 'overall' | 'age' | 'name' | 'salary' | 'years';

export default function Roster({ players, franchisePlayers, onSelect, onAdd }: { players: Player[]; franchisePlayers: Player[]; onSelect: (p: Player) => void; onAdd: () => void }) {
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
        <input placeholder={t('Buscar…')} value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="">{t('Todos los niveles')}</option>
          {LEVELS.map((l) => <option key={l} value={l}>{levelLabel(l)}</option>)}
        </select>
        <select value={pos} onChange={(e) => setPos(e.target.value)}>
          <option value="">{t('Todas las posiciones')}</option>
          {POSITIONS.map((p) => <option key={p}>{p}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="overall">{t('Ordenar')}: OVR</option>
          <option value="age">{t('Ordenar')}: {t('Edad')}</option>
          <option value="salary">{t('Ordenar')}: {t('Salario')}</option>
          <option value="years">{t('Ordenar')}: {t('Años contrato')}</option>
          <option value="name">{t('Ordenar')}: {t('Nombre')}</option>
        </select>
      </div>
      <button className="primary" onClick={onAdd}>+ {t('Añadir jugador')}</button>
      <p className="muted">{t('{n} jugador(es)', { n: list.length })}</p>
      <table className="roster">
        <thead>
          <tr><th>OVR</th><th>{t('Nombre')}</th><th>Pos</th><th>{t('Edad')}</th><th>Pot</th><th>{t('Salario')}</th><th>{t('Años')}</th></tr>
        </thead>
        <tbody>
          {list.map((p) => (
            <tr key={p.id} onClick={() => onSelect(p)}>
              <td className="ovr">{p.overall || '—'}</td>
              <td>{p.name}{franchisePlayers.includes(p) && <FranchiseBadge short />}{p.level !== 'MLB' && <span className="muted"> · {p.level}</span>}</td>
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
