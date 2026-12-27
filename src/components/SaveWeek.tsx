import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, type CSSProperties } from 'react';
import { myTeam, nickname, teamByAbbr } from '../league';
import { savedResult } from '../gameday';
import { isKeyMove, type MoveIndex, type MovesFile } from '../moves';
import { myPlayoffs } from '../myPlayoffs';
import { playoffsEnd } from '../playoffs';
import { saveRows } from '../saveStandings';
import { OPENING_DAY, addDays, gameKey, keyDates, keyText, longDate, monthShort, weekdayInitial, type Game, type Schedule } from '../schedule';
import type { Franchise } from '../types';
import { useLogos } from '../logos';
import { t } from '../i18n';
import { Ic } from './Icon';
import { playoffSteps } from './PlayoffRun';
import { inkOn, isHex } from './SeasonMonth';

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
/** Monday of that day's week. */
export const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T12:00:00`).getDay() + 6) % 7));

/**
 * The one date of the home screen: the week of the day shown, with your games and their results. Picking a day only shows
 * it, here and in your league; the save moves with its own button (Agenda) or from the calendar.
 */
export default function SaveWeek({ franchise, schedule, shown, onShow, onOpenCalendar, onOpenBracket, file, moveIndex }: {
  franchise: Franchise; schedule: Schedule; /** Day on screen */ shown: string; onShow: (day: string) => void; onOpenCalendar: (day?: string) => void; onOpenBracket: () => void;
  /** Real moves of the season, when your save follows them */ file: MovesFile | null; moveIndex: MoveIndex;
}) {
  const me = myTeam(franchise);
  const today = franchise.currentDate ?? OPENING_DAY;
  const logos = useLogos();
  const games = useMemo(() => (me ? schedule[me.abbr] ?? [] : []), [schedule, me]);
  const playoffs = useMemo(() => myPlayoffs(franchise, saveRows(franchise, games), games), [franchise, games]);
  const byDay = useMemo(() => {
    const m = new Map<string, { game: Game; result: [number, number] | null }[]>();
    const add = (game: Game, result: [number, number] | null) => m.set(game.date, [...(m.get(game.date) ?? []), { game, result }]);
    for (const game of games) add(game, savedResult(franchise, game));
    for (const game of playoffs?.games ?? []) add(game, playoffs!.results[gameKey(game)] ?? null);
    return m;
  }, [franchise, games, playoffs]);
  const moveDays = useMemo(() => new Set((file?.moves ?? []).filter((m) => isKeyMove(m, moveIndex, me?.abbr)).map((m) => m.d)), [file, moveIndex, me?.abbr]);
  if (!me) return null;

  if (!franchise.currentDate) return (
    <div className="sc-intro">
      <div className="sc-eyebrow">{t('Temporada')} {franchise.season} · {`${t(me.league)} ${t(me.division)}`}</div>
      <b>{t('¿En qué día está tu partida?')}</b>
      <p>{t('En la primera temporada el juego sigue el calendario real. Pon el día de tu partida y te digo qué toca.')}</p>
      <button className="sc-pick" onClick={() => onOpenCalendar()}><Ic as={CalendarDays} />{t('Elegir el día')}</button>
    </div>
  );

  const monday = mondayOf(shown);
  const [start, end] = [`${franchise.season}-03-01`, `${franchise.season}-11-30`];
  const arrow = (step: 7 | -7) => {
    const to = addDays(shown, step);
    const Icon = step < 0 ? ChevronLeft : ChevronRight;
    return <button className="wk-arrow" disabled={to < start || to > end} onClick={() => onShow(to)} aria-label={step < 0 ? t('Semana anterior') : t('Semana siguiente')}><Icon size={20} aria-hidden /></button>;
  };
  const cell = (d: string) => {
    // Two games in a doubleheader: the day has the W-L of both.
    const own = byDay.get(d) ?? [];
    const mine = own[0];
    const scores = own.flatMap((x) => (x.result ? [x.result] : []));
    const wins = scores.filter(([a, b]) => a > b).length;
    // A playoff game to come, on its proposed day; its rival may still be unknown.
    const coming = playoffs?.upcoming.find((g) => g.date === d && (!mine || mine.game === playoffs.next));
    const against = mine?.game.rival ?? coming?.rival;
    const rival = against ? teamByAbbr(franchise, against) : undefined;
    const away = mine ? mine.game.away : coming?.away;
    const place = own.length > 1 ? t('{n} partidos', { n: own.length }) : !against || away === undefined ? undefined : away ? t('Fuera') : t('Casa');
    const note = own.length > 1 ? `×${own.length}` : place;
    const score = scores.length > 1 ? `${wins}-${scores.length - wins}` : scores.length === 1 && own.length === 1 ? scores[0].join('-') : undefined;
    const letter = scores.length === 1 && own.length === 1 ? (wins ? t('G') : t('P')) : undefined;
    // Neither won nor lost when two games were split.
    const tone = !score || wins * 2 === scores.length ? '' : wins * 2 > scores.length ? 'w' : 'l';
    const c1 = isHex(rival?.color) ? rival.color : '#334155';
    const style = (against || coming) && ({ '--c1': c1, '--c2': isHex(rival?.color2) ? rival.color2 : '#64748b', '--ink': inkOn(c1) } as CSSProperties) || undefined;
    const logo = against && logos[against];
    const moves = moveDays.has(d);
    const label = [d === today && t('Hoy'), longDate(d), against && [place, rival ? nickname(rival) : against].filter(Boolean).join(', '), score && [letter, score].filter(Boolean).join(' '),
      coming && !against && `${t('Playoffs')}, ${t('Por decidir')}`, coming && !coming.sure && t('Si hace falta'), moves && t('Movimientos reales')].filter(Boolean).join(' · ');
    return (
      <button key={d} className={`wk-day ${against || coming ? 'game' : ''} ${coming && !coming.sure ? 'maybe' : ''} ${d === shown ? 'on' : ''} ${d === today ? 'today' : ''}`} style={style} aria-pressed={d === shown} aria-label={label} onClick={() => onShow(d)}>
        {/* The word only where it fits: on a phone, your day is the one with its number on white */}
        <small>{d === today && <span className="wk-word">{t('Hoy')}</span>}<span className="wk-letter">{weekdayInitial(d)}</span></small>
        <b>{Number(d.slice(8))}</b>
        {logo ? <img className="wk-logo" src={logo} alt="" draggable={false} /> : (against || coming) && <span className="wk-abbr">{against ?? '?'}</span>}
        {(score ?? note) && <span className={`wk-note ${tone}`}>{score ? <>{letter}<i> {score}</i></> : note}</span>}
        {moves && <i className="wk-moves" title={t('Movimientos reales')} />}
      </button>
    );
  };

  const dates = keyDates(franchise.season);
  const next = dates.find((k) => k.date >= today);
  const run = playoffs?.run;
  const onPath = !!run?.path.length && today <= playoffsEnd(franchise.season);
  const left = next ? daysBetween(today, next.date) : 0;
  const name = next && keyText(next).label;
  const steps = onPath ? playoffSteps(franchise, run!) : null;
  const round = steps?.find((s) => s.current);
  return (
    <div className="wk">
      <div className="wk-line">
        <div className="wk-month">
          {arrow(-7)}
          <button className="wk-date" onClick={() => onOpenCalendar(shown)} aria-label={`${t('Calendario de la temporada')}: ${longDate(shown)}`}>{monthShort(shown)} <span className="wk-year">{shown.slice(0, 4)}</span><ChevronDown size={16} aria-hidden /></button>
          {arrow(7)}
        </div>
        {steps && round ? (
          <button className="wk-goal" onClick={onOpenBracket} aria-label={[round.label, round.rival, round.score, t('Cuadro')].filter(Boolean).join(' · ')}>
            <b className={`wk-series ${round.lost ? 'lost' : ''}`}>{round.score}</b>
            <span>{round.label}</span>
            <span className="wk-rounds">{steps.map((s) => <i key={s.label} className={s.reached ? 'on' : ''} />)}</span>
            <ChevronRight size={16} aria-hidden />
          </button>
        ) : next && (
          <button className="wk-goal" onClick={() => onOpenCalendar(next.date)} title={keyText(next).long} aria-label={`${t('Próxima fecha clave')}: ${left === 0 ? t('{name}: hoy', { name: name! }) : left === 1 ? t('{name} mañana', { name: name! }) : t('{name} en {n} días', { name: name!, n: left })}`}>
            <span>{name}</span>
            <b>{left === 0 ? t('Hoy') : `${left} d`}</b>
            <ChevronRight size={16} aria-hidden />
          </button>
        )}
      </div>
      <div className="wk-days">{Array.from({ length: 7 }, (_, i) => cell(addDays(monday, i)))}</div>
    </div>
  );
}
