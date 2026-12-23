import { useMemo, useState } from 'react';
import { LEVELS, levelLabel, POSITIONS, type Player } from '../types';
import { Camera, Star } from 'lucide-react';
import { t } from '../i18n';
import { myTeam, teamsOf } from '../league';
import { leagueStars, MAX_FRANCHISE, toggleFranchise, type StarMove } from '../stars';
import { isMine, type Franchise } from '../types';
import { Ic } from './Icon';
import { TeamStarsCard } from './Stars';

type SortKey = 'overall' | 'age' | 'name' | 'salary' | 'years';

export default function Roster({ franchise, changes, onChange, onOpenMove, onSelect, onAdd, onPhoto }: {
  franchise: Franchise; onChange: (f: Franchise) => void;
  /** Real moves still to do that change the stars of a team */
  changes: StarMove[]; onOpenMove: (c: StarMove) => void;
  onSelect: (p: Player) => void;
  /** `team`: undefined for yours */
  onAdd: (team?: string) => void; onPhoto: () => void;
}) {
  const me = myTeam(franchise);
  const [team, setTeam] = useState(''); // '' is your team
  const players = useMemo(() => franchise.players.filter((p) => (team ? p.team === team : isMine(p))), [franchise, team]);
  const leagueList = useMemo(() => leagueStars(franchise), [franchise]);
  const stars = leagueList.find((s) => (team ? s.team.name === team : s.team.id === me?.id));
  // Teams whose stars have already changed in the real league are marked in the list, so the red dot of the section leads somewhere.
  const dueIn = (abbr?: string) => { const n = changes.filter((c) => c.due && abbr && c.teams.includes(abbr)).length; return n ? ` · ${n === 1 ? t('1 cambio') : t('{n} cambios', { n })}` : ''; };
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
        <option value="">{me ? `${me.name} (${t('Mi equipo')})${dueIn(me.abbr)}` : t('Mi equipo')}</option>
        {teamsOf(franchise).filter((x) => x.id !== me?.id).sort((a, b) => a.name.localeCompare(b.name)).map((x) => <option key={x.id} value={x.name}>{x.name}{dueIn(x.abbr)}</option>)}
      </select>
      {stars && <TeamStarsCard s={stars} franchise={franchise} changes={changes.filter((c) => c.teams.includes(stars.team.abbr))} onChange={onChange} onSelect={onSelect} onOpenMove={onOpenMove} />}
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
              <td>{stars && p.overall > 0 && <StarToggle on={stars.franchise.includes(p)} full={stars.franchise.length >= MAX_FRANCHISE} name={p.name} onClick={() => onChange(toggleFranchise(franchise, stars, p))} />}{p.name}{p.level !== 'MLB' && <span className="muted"> · {p.level}</span>}</td>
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

/** Marks the franchise players of the team shown, without opening the player. */
function StarToggle({ on, full, name, onClick }: { on: boolean; full: boolean; name: string; onClick: () => void }) {
  return (
    <button className="str-pick" aria-pressed={on} disabled={!on && full} aria-label={t('Jugador franquicia: {name}', { name })} onClick={(e) => { e.stopPropagation(); onClick(); }}>
      <Star size={16} aria-hidden />
    </button>
  );
}
