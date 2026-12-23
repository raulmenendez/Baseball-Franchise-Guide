import { useMemo, useState } from 'react';
import { LEVELS, levelLabel, POSITIONS, type Player } from '../types';
import { Camera } from 'lucide-react';
import { t } from '../i18n';
import { myTeam, teamsOf } from '../league';
import { leagueStars } from '../stars';
import { isMine, type Franchise } from '../types';
import { Ic } from './Icon';
import { FranchiseBadge } from './Stars';

type SortKey = 'overall' | 'age' | 'name' | 'salary' | 'years';

export default function Roster({ franchise, onSelect, onAdd, onPhoto }: {
  franchise: Franchise; onSelect: (p: Player) => void;
  /** `team`: undefined for yours */
  onAdd: (team?: string) => void; onPhoto: () => void;
}) {
  const me = myTeam(franchise);
  const [team, setTeam] = useState(''); // '' is your team
  const players = useMemo(() => franchise.players.filter((p) => (team ? p.team === team : isMine(p))), [franchise, team]);
  const franchisePlayers = useMemo(() => leagueStars(franchise).find((s) => (team ? s.team.name === team : s.team.id === me?.id))?.franchise ?? [], [franchise, team, me?.id]);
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
      <select className="teamselect" value={team} onChange={(e) => setTeam(e.target.value)} aria-label={t('Equipo')}>
        <option value="">{me ? `${me.name} (${t('Mi equipo')})` : t('Mi equipo')}</option>
        {teamsOf(franchise).filter((x) => x.id !== me?.id).sort((a, b) => a.name.localeCompare(b.name)).map((x) => <option key={x.id} value={x.name}>{x.name}</option>)}
      </select>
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
      <div className="row">
        <button className="primary" onClick={() => onAdd(team || undefined)}>+ {t('Añadir jugador')}</button>
        <button onClick={onPhoto}><Ic as={Camera} />{t('Leer fotos')}</button>
      </div>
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
