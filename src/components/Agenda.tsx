import { useEffect, useMemo, useState } from 'react';
import type { Franchise } from '../types';
import { myTeam, teamByAbbr, teamsOf, nickname } from '../league';
import {
  KEY_DATES, MONTHS_LONG, OPENING_DAY, addDays, gameKey, loadSchedule, realResult, record, shortDate, standings, weekday,
  type Game, type Schedule,
} from '../schedule';
import { depthChart, teamStrength } from '../analysis';
import TeamBadge from './TeamBadge';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void; goTo: (tab: 'market' | 'photo' | 'summary') => void }

export default function Agenda({ franchise, onChange, goTo }: Props) {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => { loadSchedule().then(setSchedule); }, []);

  const me = myTeam(franchise);
  const day = franchise.currentDate ?? OPENING_DAY;
  const setDay = (d: string) => onChange({ ...franchise, currentDate: d });
  const results = franchise.results ?? {};

  const games = useMemo(() => (schedule && me ? schedule[me.abbr] ?? [] : []), [schedule, me]);
  const next = games.find((g) => g.date >= day);
  const upcoming = games.filter((g) => g.date >= day).slice(1, 7);
  const played = games.filter((g) => g.date < day);
  const mine = record(games, (g) => results[gameKey(g)] ?? null);
  const real = record(played, realResult);
  const strength = teamStrength(depthChart(franchise.players));
  const hasRoster = franchise.players.some((p) => !p.team);

  if (!me) return <p className="muted">Elige tu equipo en Datos → Liga para ver tu agenda.</p>;
  if (!schedule) return <p className="muted">Cargando calendario…</p>;

  const division = teamsOf(franchise).filter((t) => t.league === me.league && t.division === me.division);
  const table = standings(schedule, division.map((t) => t.abbr), day);
  const nextKey = KEY_DATES.find((k) => k.date >= day);
  // Stops are evenly spaced; the bar fills between them in proportion to the days passed.
  const progress = (() => {
    const k = KEY_DATES.map((x) => x.date);
    if (day <= k[0]) return 0;
    if (day >= k[k.length - 1]) return 1;
    const i = k.findIndex((d, j) => day >= d && day < k[j + 1]);
    return (i + daysBetween(k[i], day) / daysBetween(k[i], k[i + 1])) / (k.length - 1);
  })();

  return (
    <>
      <section className="hero-card">
        <p className="eyebrow">Temporada 2026 · {me.league} {me.division}</p>
        <h2>¿En qué día está tu partida?</h2>
        <p className="muted-light">En la primera temporada el juego sigue el calendario real. Pon el día de tu partida y te digo qué toca.</p>
        <div className="daypicker">
          <button aria-label="Día anterior" onClick={() => setDay(addDays(day, -1))}>‹</button>
          <input type="date" value={day} min="2026-02-01" max="2026-11-30" onChange={(e) => e.target.value && setDay(e.target.value)} />
          <button aria-label="Día siguiente" onClick={() => setDay(addDays(day, 1))}>›</button>
          {next && next.date !== day && <button className="pill" onClick={() => setDay(next.date)}>Ir al próximo partido</button>}
        </div>
        <div className="timeline">
          <div className="track"><i style={{ width: `${progress * 100}%` }} /></div>
          {KEY_DATES.map((k) => (
            <button key={k.date} className={`stop ${k.date <= day ? 'past' : ''}`} onClick={() => setDay(k.date)}>
              <span className="dot" /><b>{k.label}</b><small>{shortDate(k.date)}</small>
            </button>
          ))}
        </div>
        {nextKey && (
          <p className="nextkey">Próxima fecha clave: <b>{nextKey.long}</b>, {shortDate(nextKey.date)} ({daysBetween(day, nextKey.date) === 0 ? 'hoy' : `en ${daysBetween(day, nextKey.date)} días`}). {nextKey.tip}
            {nextKey.label === 'Traspasos' || nextKey.label === 'All-Star' ? <> <a onClick={() => goTo('market')}>Ir al Mercado</a></> : null}
          </p>
        )}
      </section>

      {next ? (
        <GameCard franchise={franchise} game={next} day={day} strength={hasRoster ? strength : null} schedule={schedule}
          result={results[gameKey(next)]} onResult={(r) => onChange({ ...franchise, results: setResult(results, gameKey(next), r) })} />
      ) : (
        <section className="card"><h2 style={{ marginTop: 0 }}>Temporada regular terminada</h2><p className="muted">Tu equipo ya ha jugado sus 162 partidos.</p></section>
      )}

      {upcoming.length > 0 && (
        <section className="card">
          <h3 className="sectiontitle">Próximos rivales</h3>
          <div className="rivals">
            {upcoming.map((g) => (
              <button key={gameKey(g)} className="rival" onClick={() => setDay(g.date)}>
                <span className="rivalchip" style={{ background: teamByAbbr(franchise, g.rival)?.color, boxShadow: `inset 0 -3px 0 ${teamByAbbr(franchise, g.rival)?.color2}` }}>{g.away ? '@' : ''}{g.rival}</span>
                <small>{shortDate(g.date)}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="stats">
        <div className="stat"><span className="value">{mine.w}–{mine.l}</span><span className="label">Tu partida</span></div>
        <div className="stat"><span className="value">{real.w}–{real.l}</span><span className="label">Realidad hasta hoy</span></div>
        <div className="stat"><span className="value">{games.length - played.length}</span><span className="label">Partidos por jugar</span></div>
      </section>

      <section className="card">
        <h3 className="sectiontitle">{me.league} {me.division} · clasificación real a esta fecha</h3>
        <table className="standings">
          <thead><tr><th>Equipo</th><th>G</th><th>P</th><th>Dif</th></tr></thead>
          <tbody>
            {table.map((r) => {
              const t = teamByAbbr(franchise, r.abbr);
              return (
                <tr key={r.abbr} className={r.abbr === me.abbr ? 'me' : ''}>
                  <td><TeamBadge team={t} size="sm" /> {t ? nickname(t) : r.abbr}</td>
                  <td>{r.w}</td><td>{r.l}</td><td>{r.gb === 0 ? '–' : r.gb.toFixed(1)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between', margin: 0 }}>
          <h3 className="sectiontitle" style={{ margin: 0 }}>Calendario de tu equipo</h3>
          <button onClick={() => setShowAll(!showAll)}>{showAll ? 'Ocultar' : 'Ver los 162 partidos'}</button>
        </div>
        {showAll && <FullCalendar franchise={franchise} games={games} day={day} onPick={setDay} />}
      </section>

      <section className="card clickable" onClick={() => goTo('photo')}>
        <h3 className="sectiontitle" style={{ margin: 0 }}>📷 Sincroniza con fotos</h3>
        <p className="muted" style={{ margin: '0.3rem 0 0' }}>Haz una foto a la plantilla de tu partida para mantener la app al día.</p>
      </section>
    </>
  );
}

function setResult(results: Record<string, [number, number]>, key: string, r: [number, number] | null) {
  const { [key]: _, ...rest } = results;
  return r ? { ...rest, [key]: r } : rest;
}

const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000);

function GameCard({ franchise, game, day, strength, schedule, result, onResult }: {
  franchise: Franchise; game: Game; day: string; strength: number | null; schedule: Schedule;
  result?: [number, number]; onResult: (r: [number, number] | null) => void;
}) {
  const me = myTeam(franchise)!;
  const rival = teamByAbbr(franchise, game.rival);
  const series = (schedule[me.abbr] ?? []).filter((g) => g.rival === game.rival);
  const idx = series.findIndex((g) => gameKey(g) === gameKey(game)) + 1;
  const seriesReal = record(series, realResult);
  const rivalPlayers = franchise.players.filter((p) => p.team === rival?.name && p.level === 'MLB');
  const rivalAvg = rivalPlayers.length >= 5 ? rivalPlayers.reduce((s, p) => s + p.overall, 0) / rivalPlayers.length : null;
  const [mineRuns, setMine] = useState(result ? String(result[0]) : '');
  const [theirRuns, setTheirs] = useState(result ? String(result[1]) : '');
  useEffect(() => { setMine(result ? String(result[0]) : ''); setTheirs(result ? String(result[1]) : ''); }, [result, game]);
  const r = realResult(game);
  const when = game.date === day ? 'HOY' : `${weekday(game.date).toUpperCase()} ${shortDate(game.date).toUpperCase()}`;

  return (
    <section className="gamecard">
      <div className="gamehead">
        <span className="eyebrow">⚾ Día de partido · {when} · {game.away ? 'Fuera' : 'En casa'}{game.n > 1 ? ' · 2º del doble' : ''}</span>
      </div>
      <div className="matchup">
        <div className="side">
          <TeamBadge team={me} size="lg" />
          <div><strong>{nickname(me)}</strong><small>{strength !== null ? `Media ${strength.toFixed(0)}` : 'Añade tu plantilla'}</small></div>
        </div>
        <span className="vs">{game.away ? '@' : 'VS'}</span>
        <div className="side right">
          <div><strong>{rival ? nickname(rival) : game.rival}</strong><small>{rivalAvg !== null ? `Media ${rivalAvg.toFixed(0)}` : `${rivalPlayers.length ? 'Pocos datos' : 'Sin datos'}`}</small></div>
          <TeamBadge team={rival} size="lg" />
        </div>
      </div>
      <div className="gamefoot">
        <p>En la vida real: {r ? <b className={r[0] > r[1] ? 'win' : 'loss'}>{r[0] > r[1] ? 'G' : 'P'} {r[0]}-{r[1]}</b> : '—'} <span className="muted-light">(partido {idx} de {series.length} entre ambos)</span></p>
        <p>Serie real de la temporada: <b>{seriesReal.w}-{seriesReal.l}</b></p>
        <form className="resultform" onSubmit={(e) => { e.preventDefault(); if (mineRuns !== '' && theirRuns !== '') onResult([Number(mineRuns), Number(theirRuns)]); }}>
          <span>Tu resultado</span>
          <input type="number" min={0} inputMode="numeric" aria-label="Tus carreras" value={mineRuns} onChange={(e) => setMine(e.target.value)} />
          <span>-</span>
          <input type="number" min={0} inputMode="numeric" aria-label="Carreras del rival" value={theirRuns} onChange={(e) => setTheirs(e.target.value)} />
          <button type="submit" className="pill">{result ? 'Actualizar' : 'Guardar'}</button>
          {result && <button type="button" className="pill ghosty" onClick={() => onResult(null)}>Borrar</button>}
        </form>
      </div>
    </section>
  );
}

function FullCalendar({ franchise, games, day, onPick }: { franchise: Franchise; games: Game[]; day: string; onPick: (d: string) => void }) {
  const months = new Map<number, Game[]>();
  for (const g of games) { const m = Number(g.date.slice(5, 7)); months.set(m, [...(months.get(m) ?? []), g]); }
  const results = franchise.results ?? {};
  return (
    <div className="fullcal">
      {[...months.entries()].map(([m, list]) => (
        <div key={m}>
          <h4>{MONTHS_LONG[m - 1]}</h4>
          <ul>
            {list.map((g) => {
              const r = realResult(g); const mine = results[gameKey(g)];
              return (
                <li key={gameKey(g)} className={g.date === day ? 'today' : g.date < day ? 'past' : ''} onClick={() => onPick(g.date)}>
                  <span className="d">{weekday(g.date)} {Number(g.date.slice(8, 10))}</span>
                  <span className="o">{g.away ? '@' : 'vs'} {g.rival}</span>
                  <span className={r ? (r[0] > r[1] ? 'win' : 'loss') : ''}>{r ? `${r[0] > r[1] ? 'G' : 'P'} ${r[0]}-${r[1]}` : ''}</span>
                  <span className="mine">{mine ? `Tú: ${mine[0]}-${mine[1]}` : ''}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
