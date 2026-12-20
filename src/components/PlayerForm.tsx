import { useState } from 'react';
import { CONTRACT_STATUSES, LEVELS, levelLabel, POSITIONS, RATING_GROUPS, isPitcher, type Hand, type Player, type Position, type Ratings } from '../types';
import { newId } from '../storage';

interface Props { player: Player | null; defaultTeam?: string; onSave: (p: Player) => void; onDelete?: () => void; onClose: () => void }

const blank = (): Player => ({
  id: newId(), name: '', primaryPosition: 'SP', secondaryPositions: [], age: 25, overall: 60,
  bats: 'R', throws: 'R', level: 'MLB', contract: { salary: 0.7, yearsLeft: 1, status: 'Pre-arbitraje' }, ratings: {},
});

export default function PlayerForm({ player, defaultTeam, onSave, onDelete, onClose }: Props) {
  const [p, setP] = useState<Player>(() => (player ? structuredClone(player) : { ...blank(), team: defaultTeam }));
  const set = <K extends keyof Player>(k: K, v: Player[K]) => setP((x) => ({ ...x, [k]: v }));
  const setC = (k: keyof Player['contract'], v: string | number) => setP((x) => ({ ...x, contract: { ...x.contract, [k]: v } }));
  const setR = (k: keyof Ratings, v: string) =>
    setP((x) => ({ ...x, ratings: { ...x.ratings, [k]: v === '' ? undefined : Number(v) } }));
  const toggleSecondary = (pos: Position) =>
    set('secondaryPositions', p.secondaryPositions.includes(pos) ? p.secondaryPositions.filter((x) => x !== pos) : [...p.secondaryPositions, pos]);

  // Show the rating groups that matter for this player first
  const groups = isPitcher(p.primaryPosition) ? [RATING_GROUPS[2]] : [RATING_GROUPS[0], RATING_GROUPS[1]];

  return (
    <div className="modal" onClick={onClose}>
      <form
        className="sheet form"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); onSave(p); }}
      >
        <h2>{player ? 'Editar jugador' : 'Nuevo jugador'}</h2>
        <label>Nombre<input required value={p.name} onChange={(e) => set('name', e.target.value)} /></label>
        <div className="grid">
          <label>Dónde está
            <select value={!p.team ? '' : p.team === 'FA' ? 'FA' : 'other'} onChange={(e) => set('team', e.target.value === 'other' ? (p.team && p.team !== 'FA' ? p.team : 'Otro equipo') : e.target.value || undefined)}>
              <option value="">Mi equipo</option><option value="FA">Agente libre</option><option value="other">Otro equipo</option>
            </select>
          </label>
          {p.team && p.team !== 'FA' && <label>Equipo<input value={p.team} onChange={(e) => set('team', e.target.value || 'Otro equipo')} /></label>}
        </div>
        <div className="grid">
          <label>Posición
            <select value={p.primaryPosition} onChange={(e) => set('primaryPosition', e.target.value as Position)}>
              {POSITIONS.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label>Nivel
            <select value={p.level} onChange={(e) => set('level', e.target.value as Player['level'])}>
              {LEVELS.map((x) => <option key={x} value={x}>{levelLabel(x)}</option>)}
            </select>
          </label>
          <label>OVR<input type="number" min={0} max={99} value={p.overall} onChange={(e) => set('overall', Number(e.target.value))} /></label>
          <label>Potencial<input value={p.potential ?? ''} maxLength={2} onChange={(e) => set('potential', e.target.value.toUpperCase() || undefined)} placeholder="A/B/C/D" /></label>
          <label>Edad<input type="number" min={15} max={50} value={p.age} onChange={(e) => set('age', Number(e.target.value))} /></label>
          <label>Batea
            <select value={p.bats} onChange={(e) => set('bats', e.target.value as Hand)}>
              <option value="R">Derecha</option><option value="L">Zurda</option><option value="S">Ambidiestro</option>
            </select>
          </label>
          <label>Lanza
            <select value={p.throws} onChange={(e) => set('throws', e.target.value as Hand)}>
              <option value="R">Derecha</option><option value="L">Zurda</option>
            </select>
          </label>
        </div>
        <fieldset>
          <legend>Posiciones secundarias</legend>
          <div className="chips">
            {POSITIONS.filter((x) => x !== p.primaryPosition).map((x) => (
              <button type="button" key={x} className={p.secondaryPositions.includes(x) ? 'chip on' : 'chip'} onClick={() => toggleSecondary(x)}>{x}</button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Contrato</legend>
          <div className="grid">
            <label>Salario (M$)<input type="number" step="0.1" min={0} value={p.contract.salary} onChange={(e) => setC('salary', Number(e.target.value))} /></label>
            <label>Años restantes<input type="number" min={0} max={15} value={p.contract.yearsLeft} onChange={(e) => setC('yearsLeft', Number(e.target.value))} /></label>
            <label>Estado
              <select value={p.contract.status} onChange={(e) => setC('status', e.target.value)}>
                {CONTRACT_STATUSES.map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          </div>
        </fieldset>
        {groups.map((g) => (
          <fieldset key={g.title}>
            <legend>{g.title} <span className="muted">(opcional)</span></legend>
            <div className="grid">
              {g.fields.map((f) => (
                <label key={f.key}>{f.label}
                  <input type="number" min={0} max={125} value={p.ratings[f.key] ?? ''} onChange={(e) => setR(f.key, e.target.value)} />
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <label>Notas<textarea value={p.notes ?? ''} onChange={(e) => set('notes', e.target.value || undefined)} /></label>
        <div className="row">
          <button type="submit" className="primary">Guardar</button>
          <button type="button" onClick={onClose}>Cancelar</button>
          {onDelete && <button type="button" className="danger" onClick={() => window.confirm(`¿Quitar a ${p.name}?`) && onDelete()}>Quitar</button>}
        </div>
      </form>
    </div>
  );
}
