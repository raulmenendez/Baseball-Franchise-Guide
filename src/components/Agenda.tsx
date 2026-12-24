import { Ic } from './Icon';
import { CalendarDays, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Franchise } from '../types';
import { myTeam, teamByAbbr, teamsOf, nickname } from '../league';
import {
  OPENING_DAY, addDays, gameKey, keyDates, keyText, loadSchedule, longDate, realResult, record, shortDate, standings,
  type KeyDate, type Schedule,
} from '../schedule';
import TeamBadge from './TeamBadge';
import SeasonCalendar from './SeasonCalendar';
import { GameDayCard } from './GameDay';
import SyncPhotos from './SyncPhotos';
import PendingTasks from './PendingTasks';
import type { PendingMoves } from '../badges';
import type { MoveIndex, MovesSection } from '../moves';
import { saveRows } from '../saveStandings';
import { AdvisorCard } from './Advisor';
import { PlayoffsCard } from './Playoffs';
import { showBracket } from './Standings';
import { playoffsStart } from '../playoffs';
import { NextSeasonCard } from './NextSeason';
import { isFirstSeason, seasonIsOver } from '../season';
import { t } from '../i18n';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void; goTo: (tab: 'setup' | 'standings') => void; pending: PendingMoves | null; moveIndex: MoveIndex; onOpenMoves: (section: MovesSection, pendingOnly: boolean) => void; onEvaluateTrade: () => void; onOpenGameDay: () => void; onOpenAdvisor: () => void; calendarSignal?: number }

export default function Agenda({ franchise, onChange, goTo, pending, moveIndex, onOpenMoves, onEvaluateTrade, onOpenGameDay, onOpenAdvisor, calendarSignal = 0 }: Props) {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  useEffect(() => { loadSchedule(franchise.season).then(setSchedule); }, [franchise.season]);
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

  if (!me) return <p className="muted">{t('Elige tu equipo en el menú para ver tu agenda.')}</p>;
  if (!schedule) return <p className="muted">{t('Cargando calendario…')}</p>;

  const division = teamsOf(franchise).filter((t) => t.league === me.league && t.division === me.division);
  const saveTable = saveRows(franchise, games) ?? {};
  const hasSave = division.some((x) => saveTable[x.abbr]);
  const showSave = hasSave && (tableView === 'save' || !isFirstSeason(franchise));
  const table = showSave
    ? division.map((x) => ({ abbr: x.abbr, w: saveTable[x.abbr]?.[0] ?? 0, l: saveTable[x.abbr]?.[1] ?? 0 }))
        .sort((x, y) => y.w / Math.max(1, y.w + y.l) - x.w / Math.max(1, x.w + x.l))
        .map((r, i, arr) => ({ ...r, gb: i === 0 ? 0 : ((arr[0].w - r.w) + (r.l - arr[0].l)) / 2 }))
    : standings(schedule, division.map((t) => t.abbr), day);
  const first = isFirstSeason(franchise);
  const dates = keyDates(franchise.season);
  const inPlayoffs = day >= playoffsStart(franchise.season);
  const nextKey = dates.find((k) => k.date >= day);
  // Stops are evenly spaced; the bar fills between them in proportion to the days passed.
  const progress = (() => {
    const k = dates.map((x) => x.date);
    if (day <= k[0]) return 0;
    if (day >= k[k.length - 1]) return 1;
    const i = k.findIndex((d, j) => day >= d && day < k[j + 1]);
    return (i + daysBetween(k[i], day) / daysBetween(k[i], k[i + 1])) / (k.length - 1);
  })();

  return (
    <>
      <section className="savecard" aria-label={t('Tu partida está en')}>
        <div className="sc-eyebrow">{franchise.currentDate ? t('Tu partida está en') : `${t('Temporada')} 2026 · ${t(me.league)} ${t(me.division)}`}</div>
        {franchise.currentDate ? (
          <div className="sc-row">
            <button className="sc-arrow" aria-label={t('Día anterior')} onClick={() => setDay(addDays(day, -1))}>‹</button>
            <button className="sc-date" onClick={() => setCalOpen(true)} aria-label={t('Cambiar el día')}>
              <span className="sc-big">{longDay(day)} <i aria-hidden>▾</i></span>
              <small>{longWeekday(day)} · {phaseOf(day, dates)}</small>
            </button>
            <button className="sc-arrow" aria-label={t('Día siguiente')} onClick={() => setDay(addDays(day, 1))}>›</button>
          </div>
        ) : (
          <div className="sc-intro">
            <b>{t('¿En qué día está tu partida?')}</b>
            <p>{t('En la primera temporada el juego sigue el calendario real. Pon el día de tu partida y te digo qué toca.')}</p>
            <button className="sc-pick" onClick={() => setCalOpen(true)}><Ic as={CalendarDays} />{t('Elegir el día')}</button>
          </div>
        )}
        <div className="rail">
          <div className="rail-track" />
          {day >= dates[0].date && (
            <>
              <div className="rail-fill" style={{ width: `calc(83.33% * ${progress})` }} />
              <div className="rail-dot" style={{ left: `calc(8.33% + 83.33% * ${progress} - 8.5px)` }} />
            </>
          )}
          <div className="rail-stops">
            {dates.map((k) => (
              <button key={k.date} className={k.date <= day ? 'past' : ''} onClick={() => setDay(k.date)} title={keyText(k).long}>
                <span className="rd" /><b>{keyText(k).label}</b><small>{shortDate(k.date)}</small>
              </button>
            ))}
          </div>
        </div>
      </section>

      {pending && <PendingTasks franchise={franchise} onChange={onChange} day={day} pending={pending} index={moveIndex} hasGame={!!next} onOpen={onOpenMoves} />}

      {!first && <AdvisorCard franchise={franchise} onOpen={onOpenAdvisor} />}
      {inPlayoffs && <PlayoffsCard franchise={franchise} rows={saveRows(franchise, games)} onOpen={() => { showBracket(); goTo('standings'); }} />}
      {seasonIsOver(franchise) && <NextSeasonCard franchise={franchise} onChange={onChange} />}

      {nextKey && (
        <div className="nexthint">
          <span className="nh-icon" aria-hidden>▶</span>
          <p>
            <b>{t('Próxima fecha clave')}: {keyText(nextKey).long}, {shortDate(nextKey.date)} ({daysBetween(day, nextKey.date) === 0 ? t('hoy') : t('en {n} días', { n: daysBetween(day, nextKey.date) })})</b>
            {keyText(nextKey).tip && <><br /><span>{keyText(nextKey).tip}</span></>}
            {(nextKey.label === 'Traspasos' || nextKey.label === 'All-Star') && <> <a onClick={onEvaluateTrade}>{t('Evaluar un traspaso')}</a></>}
            {next && next.date !== day && <><br /><a onClick={() => setDay(next.date)}>{t('Ir al próximo partido')} ({shortDate(next.date)})</a></>}
          </p>
        </div>
      )}

      {first && day <= OPENING_DAY && (
        <section className="card clickable setuplink" onClick={() => goTo('setup')}>
          <h3 className="sectiontitle" style={{ margin: 0 }}><Ic as={SlidersHorizontal} />{t('Antes de empezar: configura tu partida')}</h3>
          <p className="muted" style={{ margin: '0.3rem 0 0' }}>{t('Ajustes y sliders recomendados para que la simulación se parezca a la temporada real.')}</p>
        </section>
      )}

      {first && !inPlayoffs && <GameDayCard franchise={franchise} schedule={schedule} onChange={onChange} onOpen={onOpenGameDay} onOpenCalendar={() => setCalOpen(true)} />}
      <SyncPhotos franchise={franchise} schedule={schedule} onChange={onChange} />

      {first && <section className="stats">
        <div className="stat"><span className="value">{mine.w}–{mine.l}</span><span className="label">{t('Tu partida')}</span></div>
        <div className="stat"><span className="value">{real.w}–{real.l}</span><span className="label">{t('Realidad hasta hoy')}</span></div>
        <div className="stat"><span className="value">{games.length - played.length}</span><span className="label">{t('Partidos por jugar')}</span></div>
      </section>}

      {(first || hasSave) && <section className="card">
        <h3 className="sectiontitle">{t(me.league)} {t(me.division)} · {showSave ? t('clasificación de tu partida') : t('clasificación real a esta fecha')}</h3>
        {hasSave && first && (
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
        <button className="st-more" onClick={() => goTo('standings')}>{first ? t('Clasificación completa y resultados reales') : t('Clasificación completa')} ›</button>
      </section>}

      <section className="card clickable" onClick={() => setCalOpen(true)}>
        <h3 className="sectiontitle" style={{ margin: 0 }}><Ic as={CalendarDays} />{t('Calendario de la temporada')}</h3>
        <p className="muted" style={{ margin: '0.3rem 0 0' }}>{first ? t('Los 162 partidos de tu equipo por meses, con los hitos (draft, All-Star, traspasos…) y tus resultados.') : t('Los hitos de la temporada: draft, All-Star, cierre de traspasos…')}</p>
      </section>

      {calOpen && <SeasonCalendar franchise={franchise} schedule={schedule} onChange={onChange} onClose={() => setCalOpen(false)} />}

    </>
  );
}

/** «12 may 2026» in the condensed headline of the save card. */
const longDay = (d: string) => `${shortDate(d)} ${d.slice(0, 4)}`;
const longWeekday = (d: string) => longDate(d).split(',')[0];

/** Where the season is on a day, between the key dates. */
function phaseOf(day: string, dates: readonly KeyDate[]) {
  const k = dates.map((x) => x.date);
  if (day < k[0]) return t('Pretemporada');
  if (day < k[1]) return t('Temporada regular');
  if (day < k[2]) return t('Semana del draft');
  if (day < k[3]) return t('Tras el All-Star');
  if (day < k[4]) return t('Tras el cierre de traspasos');
  if (day < k[5]) return t('Fin de la temporada regular');
  return t('Playoffs');
}

const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000);
