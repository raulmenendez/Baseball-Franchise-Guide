import { useEffect, useMemo, useRef, useState } from 'react';
import type { Franchise } from '../types';
import { myTeam, teamByAbbr, teamsOf, nickname } from '../league';
import {
  KEY_DATES, OPENING_DAY, addDays, gameKey, keyText, loadSchedule, realResult, record, shortDate, standings, weekday,
  type Schedule,
} from '../schedule';
import TeamBadge from './TeamBadge';
import SeasonCalendar from './SeasonCalendar';
import { GameDayCard } from './GameDay';
import SyncPhotos from './SyncPhotos';
import { t } from '../i18n';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void; goTo: (tab: 'market' | 'photo' | 'summary' | 'setup') => void; onOpenGameDay: () => void; calendarSignal?: number }

export default function Agenda({ franchise, onChange, goTo, onOpenGameDay, calendarSignal = 0 }: Props) {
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
  const played = games.filter((g) => g.date < day);
  const mine = record(games, (g) => results[gameKey(g)] ?? null);
  const real = record(played, realResult);
  const [tableView, setTableView] = useState<'save' | 'real'>('save');

  if (!me) return <p className="muted">{t('Elige tu equipo en Ajustes (⚙) → Liga para ver tu agenda.')}</p>;
  if (!schedule) return <p className="muted">{t('Cargando calendario…')}</p>;

  const division = teamsOf(franchise).filter((t) => t.league === me.league && t.division === me.division);
  const saveRows = franchise.saveStandings?.rows ?? {};
  const hasSave = division.some((x) => saveRows[x.abbr]);
  const showSave = hasSave && tableView === 'save';
  const table = showSave
    ? division.map((x) => ({ abbr: x.abbr, w: saveRows[x.abbr]?.[0] ?? 0, l: saveRows[x.abbr]?.[1] ?? 0 }))
        .sort((x, y) => y.w / Math.max(1, y.w + y.l) - x.w / Math.max(1, x.w + x.l))
        .map((r, i, arr) => ({ ...r, gb: i === 0 ? 0 : ((arr[0].w - r.w) + (r.l - arr[0].l)) / 2 }))
    : standings(schedule, division.map((t) => t.abbr), day);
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

      <GameDayCard franchise={franchise} schedule={schedule} onChange={onChange} onOpen={onOpenGameDay} onOpenCalendar={() => setCalOpen(true)} />
      <SyncPhotos franchise={franchise} schedule={schedule} onChange={onChange} />


      <section className="stats">
        <div className="stat"><span className="value">{mine.w}–{mine.l}</span><span className="label">{t('Tu partida')}</span></div>
        <div className="stat"><span className="value">{real.w}–{real.l}</span><span className="label">{t('Realidad hasta hoy')}</span></div>
        <div className="stat"><span className="value">{games.length - played.length}</span><span className="label">{t('Partidos por jugar')}</span></div>
      </section>

      <section className="card">
        <h3 className="sectiontitle">{t(me.league)} {t(me.division)} · {showSave ? t('clasificación de tu partida') : t('clasificación real a esta fecha')}</h3>
        {hasSave && (
          <div className="segmented small left">
            <button className={showSave ? 'on' : ''} onClick={() => setTableView('save')}>{t('Mi partida')}</button>
            <button className={!showSave ? 'on' : ''} onClick={() => setTableView('real')}>{t('Realidad')}</button>
          </div>
        )}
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

    </>
  );
}

const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000);
