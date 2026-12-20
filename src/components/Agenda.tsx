import { useEffect, useMemo, useRef, useState } from 'react';
import type { Franchise } from '../types';
import { myTeam, teamByAbbr, teamsOf, nickname } from '../league';
import {
  KEY_DATES, OPENING_DAY, addDays, gameKey, keyText, loadSchedule, realResult, record, shortDate, standings, weekday,
  type Game, type Schedule,
} from '../schedule';
import { depthChart, teamStrength } from '../analysis';
import TeamBadge from './TeamBadge';
import SeasonCalendar from './SeasonCalendar';
import { t } from '../i18n';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void; goTo: (tab: 'market' | 'photo' | 'summary' | 'setup') => void; calendarSignal?: number }

export default function Agenda({ franchise, onChange, goTo, calendarSignal = 0 }: Props) {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  useEffect(() => { loadSchedule().then(setSchedule); }, []);
  // The centre button of the bottom bar opens the calendar when you are already on the agenda
  const firstSignal = useRef(calendarSignal);
  useEffect(() => { if (calendarSignal !== firstSignal.current) setCalOpen(true); }, [calendarSignal]);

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

  if (!me) return <p className="muted">{t('Elige tu equipo en Ajustes (⚙) → Liga para ver tu agenda.')}</p>;
  if (!schedule) return <p className="muted">{t('Cargando calendario…')}</p>;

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
        <p className="eyebrow">{t('Temporada')} 2026 · {t(me.league)} {t(me.division)}</p>
        <h2>{t('¿En qué día está tu partida?')}</h2>
        <p className="muted-light">{t('En la primera temporada el juego sigue el calendario real. Pon el día de tu partida y te digo qué toca.')}</p>
        <div className="daypicker">
          <button aria-label={t('Día anterior')} onClick={() => setDay(addDays(day, -1))}>‹</button>
          <button className="datebtn" onClick={() => setCalOpen(true)}>📅 {weekday(day)} {shortDate(day)}</button>
          <button aria-label={t('Día siguiente')} onClick={() => setDay(addDays(day, 1))}>›</button>
          {next && next.date !== day && <button className="pill" onClick={() => setDay(next.date)}>{t('Ir al próximo partido')}</button>}
        </div>
        <div className="timeline">
          <div className="track"><i style={{ width: `${progress * 100}%` }} /></div>
          {KEY_DATES.map((k) => (
            <button key={k.date} className={`stop ${k.date <= day ? 'past' : ''}`} onClick={() => setDay(k.date)}>
              <span className="dot" /><b>{keyText(k).label}</b><small>{shortDate(k.date)}</small>
            </button>
          ))}
        </div>
        {nextKey && (
          <p className="nextkey">{t('Próxima fecha clave')}: <b>{keyText(nextKey).long}</b>, {shortDate(nextKey.date)} ({daysBetween(day, nextKey.date) === 0 ? t('hoy') : t('en {n} días', { n: daysBetween(day, nextKey.date) })}). {keyText(nextKey).tip}
            {nextKey.label === 'Traspasos' || nextKey.label === 'All-Star' ? <> <a onClick={() => goTo('market')}>{t('Ir al Mercado')}</a></> : null}
          </p>
        )}
      </section>

      {day <= OPENING_DAY && (
        <section className="card clickable setuplink" onClick={() => goTo('setup')}>
          <h3 className="sectiontitle" style={{ margin: 0 }}>🎛️ {t('Antes de empezar: configura tu partida')}</h3>
          <p className="muted" style={{ margin: '0.3rem 0 0' }}>{t('Ajustes y sliders recomendados para que la simulación se parezca a la temporada real.')}</p>
        </section>
      )}

      {next ? (
        <GameCard franchise={franchise} game={next} day={day} strength={hasRoster ? strength : null} schedule={schedule} onCalendar={() => setCalOpen(true)}
          result={results[gameKey(next)]} onResult={(r) => onChange({ ...franchise, results: setResult(results, gameKey(next), r) })} />
      ) : (
        <section className="card"><h2 style={{ marginTop: 0 }}>{t('Temporada regular terminada')}</h2><p className="muted">{t('Tu equipo ya ha jugado sus 162 partidos.')}</p></section>
      )}

      {upcoming.length > 0 && (
        <section className="card">
          <h3 className="sectiontitle">{t('Próximos rivales')}</h3>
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
        <div className="stat"><span className="value">{mine.w}–{mine.l}</span><span className="label">{t('Tu partida')}</span></div>
        <div className="stat"><span className="value">{real.w}–{real.l}</span><span className="label">{t('Realidad hasta hoy')}</span></div>
        <div className="stat"><span className="value">{games.length - played.length}</span><span className="label">{t('Partidos por jugar')}</span></div>
      </section>

      <section className="card">
        <h3 className="sectiontitle">{t(me.league)} {t(me.division)} · {t('clasificación real a esta fecha')}</h3>
        <table className="standings">
          <thead><tr><th>{t('Equipo')}</th><th>{t('G')}</th><th>{t('P')}</th><th>{t('Dif')}</th></tr></thead>
          <tbody>
            {table.map((r) => {
              const tm = teamByAbbr(franchise, r.abbr);
              return (
                <tr key={r.abbr} className={r.abbr === me.abbr ? 'me' : ''}>
                  <td><TeamBadge team={tm} size="sm" /> {tm ? nickname(tm) : r.abbr}</td>
                  <td>{r.w}</td><td>{r.l}</td><td>{r.gb === 0 ? '–' : r.gb.toFixed(1)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card clickable" onClick={() => setCalOpen(true)}>
        <h3 className="sectiontitle" style={{ margin: 0 }}>📅 {t('Calendario de la temporada')}</h3>
        <p className="muted" style={{ margin: '0.3rem 0 0' }}>{t('Los 162 partidos de tu equipo por meses, con los hitos (draft, All-Star, traspasos…) y tus resultados.')}</p>
      </section>

      {calOpen && <SeasonCalendar franchise={franchise} schedule={schedule} onChange={onChange} onClose={() => setCalOpen(false)} />}

      <section className="card clickable" onClick={() => goTo('photo')}>
        <h3 className="sectiontitle" style={{ margin: 0 }}>📷 {t('Sincroniza con fotos')}</h3>
        <p className="muted" style={{ margin: '0.3rem 0 0' }}>{t('Haz una foto a la plantilla de tu partida para mantener la app al día.')}</p>
      </section>
    </>
  );
}

function setResult(results: Record<string, [number, number]>, key: string, r: [number, number] | null) {
  const { [key]: _, ...rest } = results;
  return r ? { ...rest, [key]: r } : rest;
}

const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000);

function GameCard({ franchise, game, day, strength, schedule, result, onResult, onCalendar }: {
  franchise: Franchise; game: Game; day: string; strength: number | null; schedule: Schedule; onCalendar: () => void;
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
  const when = game.date === day ? t('HOY') : `${weekday(game.date).toUpperCase()} ${shortDate(game.date).toUpperCase()}`;

  return (
    <section className="gamecard">
      <div className="gamehead">
        <span className="eyebrow">⚾ {t('Día de partido')} · {when} · {game.away ? t('Fuera') : t('En casa')}{game.n > 1 ? ` · ${t('2º del doble')}` : ''}</span>
        <button className="callink" onClick={onCalendar}>📅 {t('Calendario')}</button>
      </div>
      <div className="matchup">
        <div className="side">
          <TeamBadge team={me} size="lg" />
          <div><strong>{nickname(me)}</strong><small>{strength !== null ? `${t('Media')} ${strength.toFixed(0)}` : t('Añade tu plantilla')}</small></div>
        </div>
        <span className="vs">{game.away ? '@' : 'VS'}</span>
        <div className="side right">
          <div><strong>{rival ? nickname(rival) : game.rival}</strong><small>{rivalAvg !== null ? `${t('Media')} ${rivalAvg.toFixed(0)}` : rivalPlayers.length ? t('Pocos datos') : t('Sin datos')}</small></div>
          <TeamBadge team={rival} size="lg" />
        </div>
      </div>
      <div className="gamefoot">
        <p>{t('En la vida real')}: {r ? <b className={r[0] > r[1] ? 'win' : 'loss'}>{r[0] > r[1] ? t('G') : t('P')} {r[0]}-{r[1]}</b> : '—'} <span className="muted-light">({t('partido {i} de {n} entre ambos', { i: idx, n: series.length })})</span></p>
        <p>{t('Serie real de la temporada')}: <b>{seriesReal.w}-{seriesReal.l}</b></p>
        <form className="resultform" onSubmit={(e) => { e.preventDefault(); if (mineRuns !== '' && theirRuns !== '') onResult([Number(mineRuns), Number(theirRuns)]); }}>
          <span>{t('Tu resultado')}</span>
          <input type="number" min={0} inputMode="numeric" aria-label={t('Tus carreras')} value={mineRuns} onChange={(e) => setMine(e.target.value)} />
          <span>-</span>
          <input type="number" min={0} inputMode="numeric" aria-label={t('Carreras del rival')} value={theirRuns} onChange={(e) => setTheirs(e.target.value)} />
          <button type="submit" className="pill">{result ? t('Actualizar') : t('Guardar')}</button>
          {result && <button type="button" className="pill ghosty" onClick={() => onResult(null)}>{t('Borrar')}</button>}
        </form>
      </div>
    </section>
  );
}
