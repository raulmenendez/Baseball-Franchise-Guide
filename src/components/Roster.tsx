import { useMemo, useState, type CSSProperties } from 'react';
import { LEVELS, levelLabel, POSITIONS, type Franchise, type Player } from '../types';
import { Camera, Cross, MoreHorizontal, Star } from 'lucide-react';
import { t } from '../i18n';
import { MAX_FRANCHISE, toggleFranchise, type TeamStars } from '../stars';
import { NINE, isInjured, resetStarters, rosterNine, rotationOf, setStartersOf } from '../starters';
import { useClubOf } from '../tableTeam';
import { Ic } from './Icon';
import { RosterBox, RosterPlayer, RosterSection } from './RosterArt';
import { inkOn, isHex } from './SeasonMonth';
import StarterSheet from './StarterSheet';

type SortKey = 'overall' | 'age' | 'name' | 'salary' | 'years';

/** Players of a team, to filter, sort and edit, and to note who is injured and who starts. `team`: undefined for yours. */
export default function Roster({ franchise, team, players, stars, onChange, onSelect, onAdd, onPhoto }: {
  franchise: Franchise; team?: string; players: Player[]; stars?: TeamStars; onChange: (f: Franchise) => void;
  onSelect: (p: Player) => void; onAdd: () => void; onPhoto: () => void;
}) {
  const [level, setLevel] = useState<string>('MLB');
  const [pos, setPos] = useState<string>('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<SortKey>('overall');

  const [acting, setActing] = useState<Player | null>(null);
  const role = useMemo(() => {
    const { nine, covers } = rosterNine(franchise, team);
    const { list: rotation, covers: spCovers } = rotationOf(franchise, team);
    return (p: Player) => {
      const pos = NINE.find((x) => nine[x]?.id === p.id);
      const turn = rotation.findIndex((x) => x.id === p.id);
      const outAt = NINE.find((x) => covers[x]?.id === p.id);
      const sub = outAt ? nine[outAt] : rotation.find((x) => spCovers.get(x.id)?.id === p.id);
      return { spot: pos ?? (turn >= 0 ? `SP${turn + 1}` : undefined), covers: pos ? covers[pos] : spCovers.get(p.id), out: isInjured(franchise, p.id), sub };
    };
  }, [franchise, team]);
  const hurt = players.filter((p) => isInjured(franchise, p.id));
  const changed = !!setStartersOf(franchise, team);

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

  // As the list opens: who starts first, in order, and then the others
  const plain = !pos && !q && sort === 'overall' && (!level || level === 'MLB');
  const spotOrder = [...NINE, 'SP1', 'SP2', 'SP3', 'SP4', 'SP5'] as string[];
  const inNine = (p: Player) => NINE.includes(role(p).spot as (typeof NINE)[number]);
  const bySpot = (l: Player[]) => [...l].sort((a, b) => spotOrder.indexOf(role(a).spot!) - spotOrder.indexOf(role(b).spot!));
  const groups = (plain ? [
    { title: t('Alineación'), list: bySpot(list.filter(inNine)) },
    { title: t('Rotación'), list: bySpot(list.filter((p) => role(p).spot && !inNine(p))) },
    { title: t('Banquillo y bullpen'), list: list.filter((p) => !role(p).spot) },
  ] : [{ title: '', list }]).filter((g) => g.list.length);
  const club = useClubOf(franchise)({ team } as Player);
  const colors = { '--c': club.color, '--c2': club.color2, '--on': inkOn(isHex(club.color) ? club.color : '#334155') } as CSSProperties;
  const row = (p: Player) => {
    const r = role(p);
    return (
      <RosterPlayer key={p.id} num={(plain && r.spot) || p.primaryPosition} name={p.name} value={p.overall || '—'} onClick={() => onSelect(p)}
        sub={<>
          {[[p.primaryPosition, ...p.secondaryPositions].join('/'), p.age ? t('{n} años', { n: p.age }) : '', p.potential ? `Pot ${p.potential}` : '',
            p.contract.salary > 0 ? `${p.contract.salary.toFixed(1)} M$` : '', p.contract.yearsLeft > 0 ? t('contrato: {n}', { n: p.contract.yearsLeft }) : '', p.level !== 'MLB' ? p.level : ''].filter(Boolean).join(' · ')}
          <Role {...r} />
        </>}>
        {stars && p.overall > 0 && <StarToggle on={stars.franchise.includes(p)} full={stars.franchise.length >= MAX_FRANCHISE} name={p.name} onClick={() => onChange(toggleFranchise(franchise, stars, p))} />}
        <button className="rt-dots" aria-label={t('Lesión y titulares: {name}', { name: p.name })} onClick={() => setActing(p)}><MoreHorizontal size={20} aria-hidden /></button>
      </RosterPlayer>
    );
  };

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
      <div className="row">
        <button className="primary" onClick={() => onAdd()}>+ {t('Añadir jugador')}</button>
        <button onClick={onPhoto}><Ic as={Camera} />{t('Leer fotos')}</button>
      </div>
      <p className="muted">{t('{n} jugador(es)', { n: list.length })}</p>
      {(hurt.length > 0 || changed) && (
        <div className="stt-note">
          {hurt.length > 0 && <p><Ic as={Cross} />{t('Lesionados')}: {hurt.map((p) => p.name).join(', ')}</p>}
          {changed && <p>{t('Has cambiado titulares a mano.')} <button className="linkish" onClick={() => onChange(resetStarters(franchise, team))}>{t('Volver a los automáticos')}</button></p>}
        </div>
      )}
      <RosterBox>
        {groups.map((g) => (
          <div key={g.title} style={colors}>
            {g.title && <RosterSection>{g.title}</RosterSection>}
            <ul>{g.list.map(row)}</ul>
          </div>
        ))}
      </RosterBox>
      {acting && <StarterSheet franchise={franchise} player={acting} onChange={onChange} onEdit={() => { setActing(null); onSelect(acting); }} onClose={() => setActing(null)} />}
    </>
  );
}

/** Under the name: where he starts, who he covers for, or that he is injured and who plays instead. */
function Role({ spot, covers, out, sub }: { spot?: string; covers?: Player; out: boolean; sub?: Player }) {
  if (out) return <small className="stt-role out"><Ic as={Cross} />{t('Lesionado')}{sub && <> · {t('juega {name}', { name: sub.name })}</>}</small>;
  if (!spot) return null;
  return <small className="stt-role">{t('Titular')} {spot}{covers && <> · {t('por {name}', { name: covers.name })}</>}</small>;
}

/** Marks the franchise players of the team shown, without opening the player. */
function StarToggle({ on, full, name, onClick }: { on: boolean; full: boolean; name: string; onClick: () => void }) {
  return (
    <button className="str-pick" aria-pressed={on} disabled={!on && full} aria-label={t('Jugador franquicia: {name}', { name })} onClick={onClick}>
      <Star size={16} aria-hidden />
    </button>
  );
}
