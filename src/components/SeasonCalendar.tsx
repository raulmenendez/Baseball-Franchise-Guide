import { useEffect, useMemo, useState } from 'react';
import type { Franchise } from '../types';
import { myTeam, teamByAbbr } from '../league';
import { KEY_DATES, MONTHS_LONG, gameKey, realResult, record, shortDate, type Game, type Schedule } from '../schedule';

interface Props {
  franchise: Franchise;
  schedule: Schedule;
  onChange: (f: Franchise) => void;
  onClose: () => void;
}

const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const FIRST_MONTH = 3, LAST_MONTH = 10;

/** Month calendar of your team's season: games, key dates and the results of your save. */
export default function SeasonCalendar({ franchise, schedule, onChange, onClose }: Props) {
  const me = myTeam(franchise)!;
  const current = franchise.currentDate ?? '2026-03-25';
  const [selected, setSelected] = useState(current);
  const [month, setMonth] = useState(Math.min(LAST_MONTH, Math.max(FIRST_MONTH, Number(current.slice(5, 7)))));
  const [show, setShow] = useState<'mine' | 'real'>('mine');
  const results = franchise.results ?? {};

  const byDay = useMemo(() => {
    const m = new Map<string, Game[]>();
    for (const g of schedule[me.abbr] ?? []) m.set(g.date, [...(m.get(g.date) ?? []), g]);
    return m;
  }, [schedule, me.abbr]);
  const keyByDay = useMemo(() => new Map<string, (typeof KEY_DATES)[number]>(KEY_DATES.map((k) => [k.date, k])), []);

  // Close with Escape, like any sheet
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const year = 2026;
  const first = new Date(year, month - 1, 1);
  const offset = (first.getDay() + 6) % 7; // Monday first
  const days = new Date(year, month, 0).getDate();
  const cells: (string | null)[] = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => iso(year, month, i + 1))];

  const all = schedule[me.abbr] ?? [];
  const mine = record(all, (g) => results[gameKey(g)] ?? null);
  const real = record(all.filter((g) => g.date < current), realResult);
  const monthGames = all.filter((g) => Number(g.date.slice(5, 7)) === month);
  const monthMine = record(monthGames, (g) => results[gameKey(g)] ?? null);

  const setResult = (g: Game, r: [number, number] | null) => {
    const { [gameKey(g)]: _, ...rest } = results;
    onChange({ ...franchise, results: r ? { ...rest, [gameKey(g)]: r } : rest });
  };

  const dayGames = byDay.get(selected) ?? [];
  const dayKey = keyByDay.get(selected);

  return (
    <div className="modal" onClick={onClose}>
      <div className="sheet calsheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Calendario de la temporada">
        <div className="calhead">
          <h2>Calendario 2026</h2>
          <button className="ghost-dark close" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>Tus partidos y los hitos de la temporada, día a día. Toca un día para verlo.</p>

        <div className="milestones">
          {KEY_DATES.map((k) => (
            <button key={k.date} className={`milestone ${selected === k.date ? 'on' : ''}`} onClick={() => { setSelected(k.date); setMonth(Number(k.date.slice(5, 7))); }}>
              <b>{k.long}</b> <span>{shortDate(k.date)}</span>
            </button>
          ))}
        </div>

        <div className="monthnav">
          <button onClick={() => setMonth(Math.max(FIRST_MONTH, month - 1))} disabled={month <= FIRST_MONTH} aria-label="Mes anterior">‹</button>
          <div><strong>{MONTHS_LONG[month - 1]} {year}</strong><small>{monthGames.length} partidos{monthMine.w + monthMine.l ? ` · tu partida ${monthMine.w}–${monthMine.l}` : ''}</small></div>
          <button onClick={() => setMonth(Math.min(LAST_MONTH, month + 1))} disabled={month >= LAST_MONTH} aria-label="Mes siguiente">›</button>
        </div>

        <div className="segmented small">
          <button className={show === 'mine' ? 'on' : ''} onClick={() => setShow('mine')}>Mi partida</button>
          <button className={show === 'real' ? 'on' : ''} onClick={() => setShow('real')}>Realidad</button>
        </div>

        <div className="calgrid">
          {WEEK.map((d) => <span key={d} className="wd">{d}</span>)}
          {cells.map((d, i) => {
            if (!d) return <span key={`e${i}`} />;
            const games = byDay.get(d) ?? [];
            const k = keyByDay.get(d);
            return (
              <button key={d} className={`day ${d === selected ? 'sel' : ''} ${d === current ? 'today' : ''} ${k ? 'key' : ''} ${d < current ? 'past' : ''}`} onClick={() => setSelected(d)}>
                <span className="num">{Number(d.slice(8, 10))}</span>
                {games.slice(0, 1).map((g) => {
                  const t = teamByAbbr(franchise, g.rival);
                  const r = show === 'mine' ? results[gameKey(g)] : realResult(g);
                  return (
                    <span key={gameKey(g)} className="gamechip-wrap">
                      <span className="gamechip" style={{ background: t?.color, boxShadow: `inset 0 -2px 0 ${t?.color2}` }}>{g.away ? '@' : ''}{g.rival}{games.length > 1 ? '×2' : ''}</span>
                      {r && <span className={`res ${r[0] > r[1] ? 'w' : 'l'}`}>{r[0] > r[1] ? 'G' : 'P'} {r[0]}-{r[1]}</span>}
                    </span>
                  );
                })}
                {k && <span className="keytag">{k.label}</span>}
              </button>
            );
          })}
        </div>
        <p className="legend"><span className="lg key" /> hito · <span className="lg today" /> día de tu partida · @ fuera · <b className="w">G</b>/<b className="l">P</b> {show === 'mine' ? 'tus resultados' : 'resultados reales'}</p>

        <section className="daypanel">
          <h3>{new Date(selected + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
          {dayKey && <p className="keyinfo"><b>{dayKey.long}.</b> {dayKey.tip}</p>}
          {dayGames.length === 0 && <p className="muted">Día sin partido.</p>}
          {dayGames.map((g) => <DayGame key={gameKey(g)} franchise={franchise} game={g} mine={results[gameKey(g)]} onResult={(r) => setResult(g, r)} />)}
          <button className="primary wide" onClick={() => { onChange({ ...franchise, currentDate: selected }); onClose(); }}>
            📍 Mi partida está en el {shortDate(selected)}
          </button>
        </section>

        <div className="calfoot">
          <span>Tu partida <b>{mine.w}–{mine.l}</b></span>
          <span>Realidad hasta tu día <b>{real.w}–{real.l}</b></span>
          <span className="muted">{all.length} partidos</span>
        </div>
      </div>
    </div>
  );
}

function DayGame({ franchise, game, mine, onResult }: { franchise: Franchise; game: Game; mine?: [number, number]; onResult: (r: [number, number] | null) => void }) {
  const t = teamByAbbr(franchise, game.rival);
  const real = realResult(game);
  const [a, setA] = useState(mine ? String(mine[0]) : '');
  const [b, setB] = useState(mine ? String(mine[1]) : '');
  useEffect(() => { setA(mine ? String(mine[0]) : ''); setB(mine ? String(mine[1]) : ''); }, [mine, game]);
  return (
    <div className="daygame">
      <div className="dg-top">
        <span className="gamechip big" style={{ background: t?.color, boxShadow: `inset 0 -3px 0 ${t?.color2}` }}>{game.rival}</span>
        <span>{game.away ? 'Fuera, en' : 'En casa contra'} <b>{t?.name ?? game.rival}</b>{game.n > 1 ? ' · 2º partido' : ''}</span>
      </div>
      <p className="muted" style={{ margin: '0.3rem 0' }}>Realidad: {real ? <b className={real[0] > real[1] ? 'w' : 'l'}>{real[0] > real[1] ? 'G' : 'P'} {real[0]}-{real[1]}</b> : '—'}</p>
      <form className="resultform" onSubmit={(e) => { e.preventDefault(); if (a !== '' && b !== '') onResult([Number(a), Number(b)]); }}>
        <span>Tu partida</span>
        <input type="number" min={0} inputMode="numeric" aria-label="Tus carreras" value={a} onChange={(e) => setA(e.target.value)} />
        <span>-</span>
        <input type="number" min={0} inputMode="numeric" aria-label="Carreras del rival" value={b} onChange={(e) => setB(e.target.value)} />
        <button type="submit" className="pill">{mine ? 'Actualizar' : 'Guardar'}</button>
        {mine && <button type="button" className="pill ghosty" onClick={() => onResult(null)}>Borrar</button>}
      </form>
    </div>
  );
}
