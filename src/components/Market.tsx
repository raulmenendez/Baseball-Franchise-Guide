import { useMemo, useState } from 'react';
import { FREE_AGENT, POSITIONS, STRATEGIES, isFreeAgent, isMine, isRetired, teamLabel, type Franchise, type Player, type Position } from '../types';
import { evaluateTrade, playerValue, rankCandidates, type Fit } from '../market';
import { depthChart } from '../analysis';
import { newId } from '../storage';
import { logChange } from '../log';
import { notify } from '../notices';
import TradeFromPhoto from './TradeFromPhoto';
import TeamSelect from './TeamSelect';
import { rivalTeams } from '../league';
import { t } from '../i18n';
import Gems, { GemBadge } from './Gems';
import { findGems, isShining, newGems, useGems, useGemsSeen } from '../gems';
import Advisor from './Advisor';
import { isFirstSeason } from '../season';
import { OPENING_DAY } from '../schedule';

/** A free agent joins your team. */
function signPlayer(franchise: Franchise, onChange: (f: Franchise) => void, p: Player) {
  const years = Math.max(1, p.contract.yearsLeft);
  onChange(logChange(franchise, { ...franchise, players: franchise.players.map((x) => (x.id === p.id ? { ...x, team: undefined, level: 'MLB', contract: { ...x.contract, yearsLeft: years, status: 'Firmado' } } : x)) }, 'sign'));
  notify(t('Fichado: {name} llega a tu equipo.', { name: p.name }));
}

/** Gems found by the day of the save, and the ids of the ones still shining (for the chip of the lists). */
function useSaveGems(franchise: Franchise) {
  const file = useGems();
  return useMemo(() => {
    const gems = findGems(franchise, file, franchise.currentDate ?? OPENING_DAY);
    return { gems, ids: new Set(gems.filter(isShining).map((g) => g.player.id)) };
  }, [franchise, file]);
}

interface Props { franchise: Franchise; onChange: (f: Franchise) => void; onSelect: (p: Player) => void; onAdd: (team: string) => void }

/** Agentes libres: ranked by how much they help your team, following your strategy. */
export function FreeAgents({ franchise, onChange, onSelect, onAdd }: Props) {
  const [pos, setPos] = useState('');
  const fas = useMemo(() => rankCandidates(franchise, franchise.players.filter(isFreeAgent)), [franchise]);
  const { ids } = useSaveGems(franchise);
  return (
    <>
      <StrategyCard franchise={franchise} onChange={onChange} />
      <h2>{t('Agentes libres')} ({fas.length})</h2>
      <PosFilter value={pos} onChange={setPos} add={t('Añadir agente libre')} onAdd={() => onAdd(FREE_AGENT)} />
      <FitList gems={ids} fits={atPosition(fas, pos)} empty={t('Añade los agentes libres que veas en el juego (a mano, por CSV o con una foto) y te digo cuáles encajan mejor.')}
        action={(f) => <button className="primary" onClick={() => signPlayer(franchise, onChange, f.player)}>{t('Fichar')}</button>} onSelect={onSelect} />
    </>
  );
}

export type AssistantView = 'advisor' | 'trade' | 'targets' | 'gems';

/** Traspasos → Evaluar: the advisor, the verdict on a trade of yours, and the players of other teams who would fit. */
export function TradeAssistant({ franchise, onChange, onSelect, onAdd, give, setGive, get, setGet, initialView = 'advisor' }: Props & TBProps & { initialView?: AssistantView }) {
  const [view, setView] = useState<AssistantView>(initialView);
  const { gems, ids } = useSaveGems(franchise);
  const fresh = newGems(franchise, gems, useGemsSeen(franchise.id)).length;
  const [pos, setPos] = useState('');
  const targets = useMemo(() => rankCandidates(franchise, franchise.players.filter((p) => !isMine(p) && !isFreeAgent(p) && !isRetired(p))), [franchise]);
  const toTrade = (p: Player) => { setGet(get.some((x) => x.id === p.id) ? get : [...get, p]); setView('trade'); };
  return (
    <>
      <StrategyCard franchise={franchise} onChange={onChange} />
      <nav className="subtabs tight" aria-label={t('Evaluar')}>
        <button className={view === 'advisor' ? 'active' : ''} aria-pressed={view === 'advisor'} onClick={() => setView('advisor')}>{t('Asesor')}</button>
        <button className={view === 'trade' ? 'active' : ''} aria-pressed={view === 'trade'} onClick={() => setView('trade')}>{t('Evaluar traspaso')}</button>
        <button className={view === 'targets' ? 'active' : ''} aria-pressed={view === 'targets'} onClick={() => setView('targets')}>{t('Objetivos')}</button>
        {isFirstSeason(franchise) && <button className={view === 'gems' ? 'active' : ''} aria-pressed={view === 'gems'} onClick={() => setView('gems')}>{t('Gemas')}{view !== 'gems' && fresh > 0 ? <> · <b>{fresh === 1 ? t('1 nueva') : t('{n} nuevas', { n: fresh })}</b></> : ` (${gems.length})`}</button>}
      </nav>
      {view === 'advisor' ? (
        <Advisor franchise={franchise} onChange={onChange} onSelect={onSelect} onSign={(p) => signPlayer(franchise, onChange, p)}
          onTrade={(a, b) => { setGive(a.map((p) => p.id)); setGet(b); setView('trade'); window.scrollTo(0, 0); }} />
      ) : view === 'trade' ? (
        <TradeBuilder franchise={franchise} onChange={onChange} give={give} setGive={setGive} get={get} setGet={setGet} />
      ) : view === 'gems' ? (
        <Gems franchise={franchise} onChange={onChange} onSelect={onSelect} onTrade={toTrade} onSign={(p) => signPlayer(franchise, onChange, p)} />
      ) : (
        <>
          <PosFilter value={pos} onChange={setPos} add={t('Añadir jugador de otro equipo')} onAdd={() => onAdd(rivalTeams(franchise)[0]?.name ?? 'Otro equipo')} />
          <FitList gems={ids} fits={atPosition(targets, pos)} empty={t('Añade jugadores de otros equipos que te interesen y te los ordeno por encaje y por lo que costarían.')}
            action={(f) => <button className="primary" onClick={() => toTrade(f.player)}>{t('Evaluar traspaso')}</button>} onSelect={onSelect} />
        </>
      )}
    </>
  );
}

const atPosition = (l: Fit[], pos: string) => (pos ? l.filter((x) => x.player.primaryPosition === pos || x.position === pos) : l);

function PosFilter({ value, onChange, add, onAdd }: { value: string; onChange: (v: string) => void; add: string; onAdd: () => void }) {
  return (
    <div className="row">
      <select value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 'auto' }} aria-label={t('Todas las posiciones')}>
        <option value="">{t('Todas las posiciones')}</option>
        {POSITIONS.map((p) => <option key={p}>{p}</option>)}
      </select>
      <button onClick={onAdd}>+ {add}</button>
    </div>
  );
}

/** How the assistant weighs now against the future, for free agents and trades alike. */
function StrategyCard({ franchise, onChange }: { franchise: Franchise; onChange: (f: Franchise) => void }) {
  const strategy = franchise.strategy ?? 'balanced';
  return (
    <section className="card">
      <h2 style={{ marginTop: 0 }}>{t('Estrategia')}</h2>
      <div className="segmented">
        {STRATEGIES.map((s) => (
          <button key={s.id} className={strategy === s.id ? 'on' : ''} aria-pressed={strategy === s.id} onClick={() => onChange({ ...franchise, strategy: s.id })}>{t(s.label)}</button>
        ))}
      </div>
      <p className="muted">{t(STRATEGIES.find((s) => s.id === strategy)!.hint)}</p>
    </section>
  );
}

function FitList({ fits, gems, empty, action, onSelect }: { fits: Fit[]; gems: Set<string>; empty: string; action: (f: Fit) => JSX.Element; onSelect: (p: Player) => void }) {
  if (!fits.length) return <p className="muted">{empty}</p>;
  return (
    <ul className="fits">
      {fits.map((f, i) => (
        <li key={f.player.id} className={`card fit ${f.gain > 0 ? 'helps' : ''}`}>
          <div className="fithead" onClick={() => onSelect(f.player)}>
            <span className="rank">{i + 1}</span>
            <span className="ovr big">{f.player.overall || '—'}</span>
            <div>
              <strong>{f.player.name}</strong> {gems.has(f.player.id) && <GemBadge />}
              <div className="muted">{f.player.primaryPosition}{f.player.secondaryPositions.length ? `/${f.player.secondaryPositions.join('/')}` : ''} · {t('{n} años', { n: f.player.age })} · pot {f.player.potential ?? '–'} · {teamLabel(f.player)}</div>
              <div className="muted">{f.cost.toFixed(1)} {t('M$/año')}{f.player.contract.yearsLeft ? ` · ${t('{n} años', { n: f.player.contract.yearsLeft })}` : ''} · {t('valor')} {f.value.toFixed(0)}</div>
            </div>
          </div>
          <ul className="reasons">{f.reasons.map((r, j) => <li key={r} className={f.tones[j]}>{r}</li>)}</ul>
          <div className="row">{action(f)}</div>
        </li>
      ))}
    </ul>
  );
}

interface TBProps { franchise: Franchise; onChange: (f: Franchise) => void; give: string[]; setGive: (g: string[]) => void; get: Player[]; setGet: (g: Player[]) => void }

function TradeBuilder({ franchise, onChange, give, setGive, get, setGet }: TBProps) {
  const mine = franchise.players.filter(isMine).sort((a, b) => b.overall - a.overall);
  const others = franchise.players.filter((p) => !isMine(p) && !isRetired(p) && !get.some((g) => g.id === p.id)).sort((a, b) => b.overall - a.overall);
  const givePlayers = mine.filter((p) => give.includes(p.id));
  const result = givePlayers.length || get.length ? evaluateTrade(franchise, givePlayers, get) : null;
  const [quick, setQuick] = useState({ name: '', pos: 'SS' as Position, ovr: '', age: '', salary: '', years: '', pot: '', team: '' });

  const addQuick = () => {
    if (!quick.name) return;
    setGet([...get, {
      id: newId(), name: quick.name, primaryPosition: quick.pos, secondaryPositions: [], age: Number(quick.age) || 27, overall: Number(quick.ovr) || 70,
      potential: quick.pot || undefined, bats: 'R', throws: 'R', level: 'MLB', ratings: {}, team: quick.team || t('Otro equipo'),
      contract: { salary: Number(quick.salary) || 0, yearsLeft: Number(quick.years) || 1, status: 'Firmado' },
    }]);
    setQuick({ ...quick, name: '', ovr: '', age: '', salary: '', years: '', pot: '' });
  };

  // When you give less value than you get, suggest bench or minor-league pieces that would balance it
  const balancers = useMemo(() => {
    if (!result || result.valueGet - result.valueGive < 5) return [];
    const starters = new Set(depthChart(franchise.players).flatMap((d) => d.starters.map((s) => s.id)));
    const gap = result.valueGet - result.valueGive;
    return mine.filter((p) => !give.includes(p.id) && !starters.has(p.id))
      .map((p) => ({ p, v: playerValue(p, franchise.strategy) }))
      .filter((x) => x.v > 2)
      .sort((a, b) => Math.abs(a.v - gap) - Math.abs(b.v - gap))
      .slice(0, 3);
  }, [result, franchise, give, mine]);

  const accept = () => {
    if (!result) return;
    const otherTeam = get.find((p) => p.team && p.team !== FREE_AGENT)?.team ?? t('Otro equipo');
    const getIds = new Set(get.map((p) => p.id));
    // Players typed in for this trade join their team first, so the log knows where they came from.
    const before = { ...franchise, players: franchise.players.concat(get.filter((p) => !franchise.players.some((x) => x.id === p.id))) };
    const players = before.players
      .map((p) => (give.includes(p.id) ? { ...p, team: otherTeam } : getIds.has(p.id) ? { ...p, team: undefined } : p));
    onChange(logChange(before, { ...before, players }, 'trade'));
    setGive([]); setGet([]);
    notify(t('Traspaso hecho: llegan {a} y se van {b}.', { a: get.map((p) => p.name).join(', ') || t('nadie'), b: givePlayers.map((p) => p.name).join(', ') || t('nadie') }));
  };

  return (
    <>
      <TradeFromPhoto franchise={franchise} onRead={(g, r) => { setGive([...new Set([...give, ...g])]); setGet([...get, ...r.filter((p) => !get.some((x) => x.id === p.id))]); }} />
      <div className="tradecols">
        <section className="card">
          <h2 style={{ marginTop: 0 }}>{t('Das')}</h2>
          <select value="" onChange={(e) => e.target.value && setGive([...give, e.target.value])}>
            <option value="">+ {t('Añadir jugador tuyo…')}</option>
            {mine.filter((p) => !give.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.overall} · {p.name} · {p.primaryPosition}{p.level !== 'MLB' ? ` · ${p.level}` : ''}</option>)}
          </select>
          <PlayerChips players={givePlayers} strategy={franchise.strategy} onRemove={(id) => setGive(give.filter((x) => x !== id))} />
        </section>
        <section className="card">
          <h2 style={{ marginTop: 0 }}>{t('Recibes')}</h2>
          <select value="" onChange={(e) => { const p = others.find((x) => x.id === e.target.value); if (p) setGet([...get, p]); }}>
            <option value="">+ {t('Añadir de tu lista de objetivos…')}</option>
            {others.map((p) => <option key={p.id} value={p.id}>{p.overall} · {p.name} · {p.primaryPosition} · {teamLabel(p)}</option>)}
          </select>
          <details>
            <summary className="muted">{t('O añade uno rápido')}</summary>
            <div className="grid quick">
              <label>{t('Nombre')}<input value={quick.name} onChange={(e) => setQuick({ ...quick, name: e.target.value })} /></label>
              <label>Pos<select value={quick.pos} onChange={(e) => setQuick({ ...quick, pos: e.target.value as Position })}>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select></label>
              <label>OVR<input type="number" value={quick.ovr} onChange={(e) => setQuick({ ...quick, ovr: e.target.value })} /></label>
              <label>{t('Edad')}<input type="number" value={quick.age} onChange={(e) => setQuick({ ...quick, age: e.target.value })} /></label>
              <label>Pot<input value={quick.pot} maxLength={1} onChange={(e) => setQuick({ ...quick, pot: e.target.value.toUpperCase() })} /></label>
              <label>{t('Salario')} M$<input type="number" step="0.1" value={quick.salary} onChange={(e) => setQuick({ ...quick, salary: e.target.value })} /></label>
              <label>{t('Años')}<input type="number" value={quick.years} onChange={(e) => setQuick({ ...quick, years: e.target.value })} /></label>
              <label>{t('Equipo')}<TeamSelect teams={rivalTeams(franchise)} value={quick.team} onChange={(v) => setQuick({ ...quick, team: v })} placeholder={t('Elige…')} /></label>
            </div>
            <button onClick={addQuick} disabled={!quick.name}>{t('Añadir')}</button>
          </details>
          <PlayerChips players={get} strategy={franchise.strategy} onRemove={(id) => setGet(get.filter((x) => x.id !== id))} />
        </section>
      </div>

      {result && (
        <section className={`card verdict ${result.verdict}`}>
          <h2 style={{ marginTop: 0 }}>{result.headline}</h2>
          <div className="bars">
            <ValueBar label={t('Das')} value={result.valueGive} max={Math.max(result.valueGive, result.valueGet, 1)} />
            <ValueBar label={t('Recibes')} value={result.valueGet} max={Math.max(result.valueGive, result.valueGet, 1)} />
          </div>
          <ul className="reasons">{result.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          {result.positionChanges.length > 0 && (
            <p className="muted">{t('Cambios en titulares')}: {result.positionChanges.map((c) => `${c.position} ${c.before?.toFixed(0) ?? '–'}→${c.after?.toFixed(0) ?? '–'}`).join(' · ')}</p>
          )}
          {balancers.length > 0 && (
            <p className="muted">{t('Si la IA del juego no acepta, podrías añadir')}: {balancers.map((b) => `${b.p.name} (${b.p.primaryPosition}, ${t('valor')} ${b.v.toFixed(0)})`).join(', ')}.</p>
          )}
          <div className="row">
            <button className="primary" onClick={accept}>{t('Lo he aceptado en el juego: aplicar')}</button>
            <button onClick={() => { setGive([]); setGet([]); }}>{t('Limpiar')}</button>
          </div>
        </section>
      )}
    </>
  );
}

function PlayerChips({ players, strategy, onRemove }: { players: Player[]; strategy: Franchise['strategy']; onRemove: (id: string) => void }) {
  if (!players.length) return <p className="muted">{t('Nadie todavía.')}</p>;
  return (
    <ul className="chiplist">
      {players.map((p) => (
        <li key={p.id}>
          <span className="ovr">{p.overall || '—'}</span> {p.name} <span className="muted">{p.primaryPosition} · {p.age}{t('a')} · {p.contract.salary.toFixed(1)} M$ · {t('valor')} {playerValue(p, strategy).toFixed(0)}</span>
          <button className="ghost-dark" aria-label={t('Quitar a {name}', { name: p.name })} onClick={() => onRemove(p.id)}>✕</button>
        </li>
      ))}
    </ul>
  );
}

function ValueBar({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div className="vbar">
      <span>{label}</span>
      <div><i style={{ width: `${(value / max) * 100}%` }} /></div>
      <b>{value.toFixed(0)}</b>
    </div>
  );
}
