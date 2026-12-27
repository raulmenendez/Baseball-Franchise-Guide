import { Ic } from './Icon';
import { MapPin, PenLine } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Franchise } from '../types';
import { myTeam, nickname, teamByAbbr } from '../league';
import { OPENING_DAY, gameKey, keyDates, keyText, longDate, monthName, monthShort, realResult, record, shortDate, type Game, type KeyDate, type Schedule } from '../schedule';
import { resultsText, savedResult } from '../gameday';
import { ownCalendar } from '../mySchedule';
import { myPlayoffs } from '../myPlayoffs';
import { saveRows } from '../saveStandings';
import { DayGame } from './MatchupPick';
import ScoreSheet from './ScoreSheet';
import SyncPhotos from './SyncPhotos';
import { MonthCover, MonthGrid, MonthMatch, MonthTabs, type MonthDay, type MonthTeam } from './SeasonMonth';
import { useBigLogo, useLogos } from '../logos';
import { getLang, t } from '../i18n';

interface Props {
  franchise: Franchise;
  schedule: Schedule;
  onChange: (f: Franchise) => void;
  onClose: () => void;
  /** Day it opens on; the one of your save if not given */
  start?: string;
  /** Shows a day without moving the save */
  onShow?: (day: string) => void;
}

const WEEK = { es: ['L', 'M', 'X', 'J', 'V', 'S', 'D'], en: ['M', 'T', 'W', 'T', 'F', 'S', 'S'] };
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const FIRST_MONTH = 3, LAST_MONTH = 11;

/**
 * The season calendar, as in the basketball app: each day shows your game (rival, @ when away,
 * W/L of your save) and the season milestones. From here you set the day your save is on and
 * note results. With imported logos the days wear the rival's colours (SeasonMonth.tsx).
 */
export default function SeasonCalendar({ franchise, schedule, onChange, onClose, start, onShow }: Props) {
  const me = myTeam(franchise)!;
  const saved = franchise.currentDate ?? OPENING_DAY;
  const [sel, setSel] = useState(start ?? saved);
  const [month, setMonth] = useState(Math.min(LAST_MONTH, Math.max(FIRST_MONTH, Number((start ?? saved).slice(5, 7)))));
  const [scoring, setScoring] = useState<Game | null>(null);
  const [copied, setCopied] = useState(false);

  const logos = useLogos();
  const myLogo = useBigLogo(me.abbr);
  const poster = Object.keys(logos).length > 0;
  const own = ownCalendar(franchise);
  const all = schedule[me.abbr] ?? [];
  const byDay = useMemo(() => {
    const m = new Map<string, Game[]>();
    for (const g of all) m.set(g.date, [...(m.get(g.date) ?? []), g]);
    return m;
  }, [all]);
  // Your playoff games, noted in the bracket.
  const playoffs = useMemo(() => new Map((franchise.playoffs?.games ?? []).filter((g) => g.team === me.abbr).map((g) => [g.date, g])), [franchise.playoffs, me.abbr]);
  // The ones still to come, on their proposed days
  const upcoming = useMemo(() => myPlayoffs(franchise, saveRows(franchise, all), all)?.upcoming ?? [], [franchise, all]);
  const comingOn = (d: string) => (byDay.has(d) || playoffs.has(d) ? undefined : upcoming.find((g) => g.date === d));
  const dates = useMemo(() => keyDates(franchise.season), [franchise.season]);
  const keyByDay = useMemo(() => new Map<string, KeyDate>(dates.map((k) => [k.date, k])), [dates]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !scoring && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, scoring]);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const year = franchise.season;
  const lead = (new Date(year, month - 1, 1).getDay() + 6) % 7; // Monday first
  const days = new Date(year, month, 0).getDate();
  const choose = (d: string) => { setSel(d); setMonth(Number(d.slice(5, 7))); };
  const mine = record(all, (g) => savedResult(franchise, g));
  const dayGames = byDay.get(sel) ?? [];
  const dayPlayoff = playoffs.get(sel);
  const dayComing = comingOn(sel);
  const dayKey = keyByDay.get(sel);

  /* With logos: the month in the rivals' colours */
  const teamLook = (abbr: string): MonthTeam => { const x = teamByAbbr(franchise, abbr); return { abbr, logo: logos[abbr], color: x?.color, color2: x?.color2 }; };
  const inMonth = all.filter((g) => g.date.startsWith(iso(year, month, 1).slice(0, 7)));
  const monthRecord = record(inMonth, (g) => savedResult(franchise, g));
  const facts = [
    monthRecord.w + monthRecord.l > 0 ? t('{r} en el mes', { r: `${monthRecord.w}-${monthRecord.l}` }) : inMonth.length > 0 && t('{n} partidos', { n: inMonth.length }),
    mine.w + mine.l > 0 && t('{r} en total', { r: `${mine.w}-${mine.l}` }),
  ].filter((x): x is string => !!x);
  const monthTabs = () => Array.from({ length: LAST_MONTH - FIRST_MONTH + 1 }, (_, i) => {
    const m = FIRST_MONTH + i;
    const y = franchise.season, mo = m;
    const first = iso(y, mo, 1);
    const key = dates.filter((k) => k.date.startsWith(first.slice(0, 7))).pop();
    return { id: String(m), name: monthShort(first), note: key && keyText(key).label };
  });
  const monthDays = (): MonthDay[] =>
    Array.from({ length: days }, (_, i) => {
      const d = iso(year, month, i + 1);
      const games = byDay.get(d) ?? [];
      const po = playoffs.get(d);
      const coming = comingOn(d);
      const g = games[0] ?? po ?? coming?.game;
      // Two games in a doubleheader: the day has the W-L of both.
      const scores: [number, number][] = po ? [[po.runs, po.rivalRuns]] : games.flatMap((x) => { const r = savedResult(franchise, x); return r ? [r] : []; });
      const wins = scores.filter(([a, b]) => a > b).length;
      const both = scores.length > 1;
      const won = both && wins * 2 === scores.length ? null : wins * 2 > scores.length;
      const letter = won ? t('G') : t('P');
      const k = keyByDay.get(d);
      const rival = g && teamByAbbr(franchise, g.rival);
      const place = g?.away ? t('Fuera') : t('Casa');
      return {
        id: d, number: i + 1, selected: d === sel, save: d === saved, key: !!k,
        label: [longDate(d), d === saved && t('día de tu partida'), g && `${place}, ${rival ? nickname(rival) : g.rival}${games.length > 1 ? ' ×2' : ''}`, scores.length ? (both ? `${wins}-${scores.length - wins}` : `${letter} ${scores[0].join('-')}`) : '', coming && !coming.game && `${t('Playoffs')}, ${t('Por decidir')}`, coming && !coming.sure && t('Si hace falta'), k && keyText(k).label].filter(Boolean).join(' · '),
        game: !g ? coming && { abbr: '?', away: false, place: '' } : { ...teamLook(g.rival), away: g.away, twice: games.length > 1, place, result: scores.length ? (both ? { won, score: `${wins}-${scores.length - wins}` } : { won, letter, score: scores[0].join('-') }) : undefined },
      };
    });

  const share = async () => {
    const text = resultsText(franchise, schedule);
    if (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: `${me.name} ${franchise.season}`, text }); return; } catch (e) { if ((e as Error)?.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ }
  };

  return createPortal(
    <>
    <div className="modal hw" onClick={onClose}>
      <div className={`sheet calsheet ${poster ? 'sm sm-sheet' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t('Calendario de la temporada')}>
        {poster ? (
          <>
            <MonthCover team={{ ...teamLook(me.abbr), logo: myLogo }} eyebrow={`${t('Temporada')} ${franchise.season}`} month={monthName(month)} facts={facts} onClose={onClose} closeLabel={t('Cerrar')} />
            <MonthTabs months={monthTabs()} value={String(month)} onPick={(m) => setMonth(Number(m))} label={t('Calendario de la temporada')} />
          </>
        ) : (
          <>
            <div className="grabber" aria-hidden />
            <div className="calhead">
              <h2>{t('¿En qué día está tu partida?')}</h2>
              <button className="ghost-dark close" onClick={onClose} aria-label={t('Cerrar')}>✕</button>
            </div>
            <p className="calsub">{all.length ? t('Tus partidos y los hitos de la temporada, día a día. Toca un día para verlo.') : t('Los hitos de la temporada, con fechas aproximadas. Sube fotos del calendario del juego o toca un día para añadir su partido.')}</p>

            <div className="milestones">
              {dates.map((k) => (
                <button key={k.date} className={`milestone ${sel === k.date ? 'on' : ''}`} onClick={() => choose(k.date)}>
                  {keyText(k).label} <span>{shortDate(k.date)}</span>
                </button>
              ))}
            </div>

            <div className="monthnav">
              <button onClick={() => setMonth(month - 1)} disabled={month <= FIRST_MONTH} aria-label={t('Mes anterior')}>‹</button>
              <strong>{monthName(month)} {year}</strong>
              <button onClick={() => setMonth(month + 1)} disabled={month >= LAST_MONTH} aria-label={t('Mes siguiente')}>›</button>
            </div>
          </>
        )}

        <div className={poster ? 'sm-cols' : undefined}>
        <div>
        {poster ? (
          <MonthGrid weekdays={WEEK[getLang()]} lead={lead} days={monthDays()} onPick={setSel} legend={{ save: t('día de tu partida'), key: t('hito'), away: t('fuera') }} />
        ) : (
          <>
            <div className="calgrid">
              {WEEK[getLang()].map((d, i) => <span key={i} className="wd">{d}</span>)}
              {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
              {Array.from({ length: days }, (_, i) => {
                const d = iso(year, month, i + 1);
                const games = byDay.get(d) ?? [];
                const po = playoffs.get(d);
                const coming = comingOn(d);
                const g = games[0] ?? po ?? coming?.game;
                const rival = g ? teamByAbbr(franchise, g.rival) : undefined;
                const r: [number, number] | null = po ? [po.runs, po.rivalRuns] : games[0] ? savedResult(franchise, games[games.length - 1]) ?? savedResult(franchise, games[0]) : null;
                const k = keyByDay.get(d);
                const past = d < sel;
                const label = [shortDate(d), g ? `${g.away ? '@' : ''}${g.rival}${games.length > 1 ? ' ×2' : ''}` : '', r ? `${r[0] > r[1] ? t('G') : t('P')} ${r[0]}-${r[1]}` : '', coming && !coming.game ? `${t('Playoffs')}, ${t('Por decidir')}` : '', coming && !coming.sure ? t('Si hace falta') : '', k ? keyText(k).label : ''].filter(Boolean).join(' · ');
                return (
                  <button key={d} aria-pressed={d === sel} aria-label={label} onClick={() => setSel(d)}
                    className={`day ${d === sel ? 'sel' : ''} ${d === saved ? 'save' : ''} ${k ? 'key' : ''} ${past ? 'past' : ''}`}>
                    <span className="num">{i + 1}</span>
                    {g && (
                      <span className={`mini ${past && d !== sel ? 'faded' : ''}`} style={{ background: rival?.color, boxShadow: `inset 0 -2px 0 ${rival?.color2}` }}>
                        {g.away && <i>@</i>}{g.rival}
                      </span>
                    )}
                    {coming && !g && <span className="mini" style={{ background: '#334155' }}>?</span>}
                    <span className="marks">
                      {r && <b className={r[0] > r[1] ? 'w' : 'l'}>{r[0] > r[1] ? t('G') : t('P')}</b>}
                      {games.length > 1 && <small>×2</small>}
                      {k && <i className="dot" />}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="legend">
              <span><i className="dot" /> {t('hito')}</span>
              <span><i className="ring" /> {t('día de tu partida')}</span>
              <span>@ = {t('fuera')}</span>
              <span><b className="w">{t('G')}</b>/<b className="l">{t('P')}</b> {t('tus resultados')}</span>
            </div>
          </>
        )}
        </div>

        <div>
        {(dayGames.length > 0 || dayKey || dayPlayoff || dayComing || own) && (
          <div className="daypanel">
            <div className="dp-date">{longDate(sel)}</div>
            {dayKey && <p className="keyinfo"><i className="dot" /> <b>{keyText(dayKey).long}.</b> {keyText(dayKey).tip}</p>}
            {dayPlayoff && (() => {
              const g = dayPlayoff, rival = teamByAbbr(franchise, g.rival), won = g.runs > g.rivalRuns;
              return (
                <>
                {poster && <MonthMatch me={teamLook(me.abbr)} rival={teamLook(g.rival)} away={g.away} score={`${g.runs}-${g.rivalRuns}`} />}
                <div className="dp-game">
                  {!poster && <span className="mini" style={{ background: rival?.color, boxShadow: `inset 0 -2px 0 ${rival?.color2}` }}>{g.away && <i>@</i>}{g.rival}</span>}
                  <span className="dp-text">
                    {g.away ? t('Fuera, en') : t('En casa contra')} <b>{rival ? nickname(rival) : g.rival}</b> · {t('Playoffs')}
                    <small>{t('Tu partida')}: <b className={won ? 'w' : 'l'}>{won ? t('G') : t('P')} {g.runs}-{g.rivalRuns}</b></small>
                  </span>
                </div>
                </>
              );
            })()}
            {dayComing && (() => {
              const { n, sure, game: g } = dayComing, rival = g && teamByAbbr(franchise, g.rival);
              return (
                <>
                {poster && g && <MonthMatch me={teamLook(me.abbr)} rival={teamLook(g.rival)} away={g.away} />}
                <div className="dp-game">
                  {!poster && g && <span className="mini" style={{ background: rival?.color, boxShadow: `inset 0 -2px 0 ${rival?.color2}` }}>{g.away && <i>@</i>}{g.rival}</span>}
                  <span className="dp-text">
                    {g ? <>{g.away ? t('Fuera, en') : t('En casa contra')} <b>{rival ? nickname(rival) : g.rival}</b></> : <b>{t('Por decidir')}</b>} · {t('Playoffs')}
                    <small>{t('Partido {n}', { n })}{!sure && ` · ${t('Si hace falta')}`}</small>
                  </span>
                </div>
                </>
              );
            })()}
            {dayGames.map((g) => {
              const rival = teamByAbbr(franchise, g.rival);
              const r = savedResult(franchise, g);
              const real = realResult(g);
              return (
                <Fragment key={gameKey(g)}>
                {poster && <MonthMatch me={teamLook(me.abbr)} rival={teamLook(g.rival)} away={g.away} score={r ? `${r[0]}-${r[1]}` : undefined} />}
                <div className="dp-game">
                  {!poster && <span className="mini" style={{ background: rival?.color, boxShadow: `inset 0 -2px 0 ${rival?.color2}` }}>{g.away && <i>@</i>}{g.rival}</span>}
                  <span className="dp-text">
                    {g.away ? t('Fuera, en') : t('En casa contra')} <b>{rival ? nickname(rival) : g.rival}</b>{g.n > 1 ? ` · ${t('2º partido')}` : ''}
                    <small>
                      {r ? <>{t('Tu partida')}: <b className={r[0] > r[1] ? 'w' : 'l'}>{r[0] > r[1] ? t('G') : t('P')} {r[0]}-{r[1]}</b>{!own && ' · '}</> : null}
                      {own ? !r && t('Por jugar') : <>{t('Realidad')}: {real ? <b className={real[0] > real[1] ? 'w' : 'l'}>{real[0] > real[1] ? t('G') : t('P')} {real[0]}-{real[1]}</b> : '—'}</>}
                    </small>
                  </span>
                  <button className="dp-edit" onClick={() => setScoring(g)}><Ic as={PenLine} />{r ? t('Editar') : t('Apuntar resultado')}</button>
                </div>
                </Fragment>
              );
            })}
            {own && !dayPlayoff && !dayComing && <DayGame key={sel} franchise={franchise} date={sel} games={dayGames} onChange={onChange} />}
          </div>
        )}

        {onShow && sel !== saved && <button className="calshow" onClick={() => { onShow(sel); onClose(); }}>{t('Solo ver ese día')}</button>}
        <button className="iamon" onClick={() => { onChange({ ...franchise, currentDate: sel }); onClose(); }}>
          <Ic as={MapPin} />{t('Mi partida está en el {d}', { d: shortDate(sel) })}
        </button>

        <div className="caltools">
          {all.length > 0 && <span className="tool">{t('Tu balance')} <b>{mine.w}-{mine.l}</b></span>}
          <SyncPhotos franchise={franchise} schedule={schedule} onChange={onChange} compact />
          {mine.w + mine.l > 0 && <button className="tool" onClick={share}>{copied ? `✓ ${t('Copiado')}` : `↗ ${t('Enviar resultados')}`}</button>}
          {all.length > 0 && <span className="muted small">{t('{n} partidos', { n: all.length })}</span>}
        </div>
        </div>
        </div>
      </div>
    </div>
    {scoring && <ScoreSheet franchise={franchise} games={all} game={scoring} onChange={onChange} onClose={() => setScoring(null)} />}
    </>,
    document.body,
  );
}
