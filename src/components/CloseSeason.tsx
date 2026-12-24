import { CalendarPlus } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { RESULTS, inPlayoffs, movesOf, rostersOf, seasonRows, withClosed } from '../history';
import { nickname, teamByAbbr, teamsOf } from '../league';
import { fairSalary } from '../market';
import { inRealSeason, indexMoves, loadMoves, type Move } from '../moves';
import { notify } from '../notices';
import { norm } from '../realLineups';
import { SEASON, loadSchedule, type Schedule } from '../schedule';
import { endingContracts, isFirstSeason, startNextSeason, type Renewal } from '../season';
import type { Award, ClosedSeason, Franchise, SeasonResult } from '../types';
import { t } from '../i18n';
import { Ic } from './Icon';
import Overlay, { CloseButton } from './Overlay';
import { outcomeText } from './Seasons';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void }

/** Agenda card once the regular season is over. */
export function CloseSeasonCard(props: Props) {
  return (
    <section className="card">
      <h3 className="sectiontitle"><Ic as={CalendarPlus} />{t('¿Ya has terminado la temporada?')}</h3>
      <p className="muted" style={{ margin: '0 0 0.6rem' }}>{t('Cuando acaben los playoffs en tu partida, ciérrala: la app guarda cómo acabó, suma un año a cada jugador, descuenta los contratos y empieza {n}.', { n: props.franchise.season + 1 })}</p>
      <CloseSeasonButton {...props} />
    </section>
  );
}

export function CloseSeasonButton({ franchise, onChange }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="primary" onClick={() => setOpen(true)}>{t('Cerrar temporada')}</button>
      {open && <CloseSeasonSheet franchise={franchise} season={franchise.season} onChange={onChange} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Loads what the sheet fills in by itself, and then opens it. */
export function CloseSeasonSheet(props: Props & { season: number; onClose: () => void }) {
  const [data, setData] = useState<{ schedule: Schedule; moves: Move[] } | null>(null);
  const follows = inRealSeason(props.franchise);
  useEffect(() => {
    let on = true;
    Promise.all([loadSchedule(SEASON), follows ? loadMoves() : null]).then(([schedule, file]) => on && setData({ schedule, moves: file?.moves ?? [] }));
    return () => { on = false; };
  }, [follows]);
  return data && createPortal(<Form {...props} {...data} />, document.body);
}

const YEARS = [1, 2, 3, 4, 5, 6, 7, 8];
const AWARDS = ['mvp', 'cy', 'ws'] as const;
type AwardKey = (typeof AWARDS)[number];

const Line = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <div className="cl-line"><div>{label}{hint && <small>{hint}</small>}</div>{children}</div>
);

/** Closes the season being played and starts the next one, or fills in (or corrects) one you already left. */
function Form({ franchise: f, season, onChange, onClose, schedule, moves }: Props & { season: number; onClose: () => void; schedule: Schedule; moves: Move[] }) {
  const active = season === f.season;
  const next = season + 1;
  const listId = useId();
  const text = outcomeText(f);
  const index = useMemo(() => indexMoves(f, moves), [f, moves]);
  // What the app knows on its own; a season already closed opens as you left it.
  const { closed, auto, team } = useMemo(() => {
    const find = (g: Franchise) => seasonRows(g, schedule, moves, index, () => null).find((r) => r.season === season)!;
    const row = find(f);
    return { closed: row.closed, auto: row.closed ? find(withClosed(f, season, undefined)).mine : row.mine, team: row.team ?? '' };
  }, [f, schedule, moves, index, season]);
  const from = closed ?? auto;
  const snap = useMemo(() => (active ? rostersOf(f) : { rosters: {}, starters: [] }), [f, active]);
  const rosters = closed?.rosters ?? snap.rosters;
  const names = useMemo(() => [...new Set(Object.values(rosters).flat())].sort((a, b) => a.localeCompare(b)), [rosters]);
  const teamOf = (name: string) => Object.keys(rosters).find((id) => rosters[id].some((n) => norm(n) === norm(name)));

  const [w, setW] = useState(from.w === undefined ? '' : String(from.w));
  const [l, setL] = useState(from.l === undefined ? '' : String(from.l));
  const [place, setPlace] = useState(from.place ? String(from.place) : '');
  const [result, setResult] = useState<SeasonResult | ''>(from.result ?? '');
  const [champion, setChampion] = useState(from.champion ?? '');
  const [awards, setAwards] = useState<Record<AwardKey, string>>({ mvp: from.mvp?.name ?? '', cy: from.cy?.name ?? '', ws: from.ws?.name ?? '' });
  // Whether each award is your team's; until you say so, the rosters do.
  const [own, setOwn] = useState<Partial<Record<AwardKey, boolean>>>(closed ? Object.fromEntries(AWARDS.filter((k) => closed[k]).map((k) => [k, closed[k]!.team === team])) : {});
  const [note, setNote] = useState(closed?.note ?? '');
  const ending = active ? endingContracts(f) : [];
  const [renewals, setRenewals] = useState<Record<string, Renewal>>(() => Object.fromEntries(ending.map((p) => [p.id, 'out' as const])));

  const isOwn = (k: AwardKey) => own[k] ?? teamOf(awards[k]) === team;
  const total = Number(w) + Number(l);
  const valid = (w === '' && l === '') || (w !== '' && l !== '' && total > 0 && total <= 163);

  const save = () => {
    if (!valid) return;
    const award = (k: AwardKey): Award | undefined => {
      const name = awards[k].trim();
      if (!name || (k === 'ws' && !showWs)) return undefined;
      const at = teamOf(name);
      // Written as in the rosters, so the same player always counts as one.
      return { name: names.find((n) => norm(n) === norm(name)) ?? name, team: isOwn(k) ? team : at === team ? undefined : at };
    };
    // The last series and the playoff W-L only hold with the result they came with.
    const kept = from.result === (result || undefined) ? from : auto.result === result ? auto : {};
    const record: ClosedSeason = {
      team, w: w === '' ? undefined : Number(w), l: l === '' ? undefined : Number(l), place: Number(place) || undefined, result: result || undefined,
      rival: kept.rival, score: kept.score, po: kept.po, champion: champion || undefined,
      mvp: award('mvp'), cy: award('cy'), ws: award('ws'), note: note.trim() || undefined,
      // Correcting a season keeps the picture taken when it was closed.
      moves: closed?.moves ?? movesOf(f, season, team, active ? moves : [], index),
      starters: closed?.starters ?? snap.starters, rosters,
    };
    onChange(active ? startNextSeason(f, renewals, record) : withClosed(f, season, record));
    onClose();
    if (active) window.scrollTo(0, 0);
    notify({ text: active ? t('Temporada {a} guardada. Empieza {b}.', { a: season, b: next }) : t('Temporada {n} guardada.', { n: season }), undo: () => f });
  };

  const showWs = !result || inPlayoffs(result) || !!champion;
  const digits = (set: (v: string) => void, max: number) => (e: { target: { value: string } }) => set(e.target.value.replace(/\D/g, '').slice(0, max));
  const prize = (k: AwardKey, label: string) => (
    <div className="cl-prize">
      <label className="cl-line"><div>{label}<small>{t('Opcional')}</small></div>
        <input value={awards[k]} list={listId} placeholder={t('Jugador')} autoComplete="off" onChange={(e) => { setAwards({ ...awards, [k]: e.target.value }); setOwn({ ...own, [k]: undefined }); }} />
      </label>
      {awards[k].trim() && <label className="cl-own"><input type="checkbox" checked={isOwn(k)} onChange={(e) => setOwn({ ...own, [k]: e.target.checked })} />{t('Juega en los {team}', { team: text.name(team) })}</label>}
    </div>
  );
  const title = closed ? t('Corregir la temporada {n}', { n: season }) : t('Cerrar la temporada {n}', { n: season });
  const table = t('De tu clasificación y tus partidos');
  return (
    <Overlay className="sheet se-sheet" label={title} onClose={onClose}>
      <div className="mn-head"><h2>{title}</h2><CloseButton onClick={onClose} /></div>
      <p className="muted cl-intro">{t('La app rellena lo que ya sabe. Corrige lo que no cuadre.')}</p>
      <Line label={t('Balance')} hint={auto.w === undefined ? t('Victorias y derrotas') : table}>
        <span className="cl-wl"><input inputMode="numeric" value={w} onChange={digits(setW, 3)} aria-label={t('Victorias')} />-<input inputMode="numeric" value={l} onChange={digits(setL, 3)} aria-label={t('Derrotas')} /></span>
      </Line>
      <Line label={t('Puesto en la división')} hint={auto.place ? table : t('Opcional')}>
        <select className="short" value={place} onChange={(e) => setPlace(e.target.value)} aria-label={t('Puesto en la división')}>
          <option value="">–</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{t('{n}.º', { n })}</option>)}
        </select>
      </Line>
      <Line label={t('Playoffs')} hint={auto.result && t('De tu cuadro')}>
        <select value={result} aria-label={t('Playoffs')} onChange={(e) => {
          const r = e.target.value as SeasonResult | '';
          setResult(r);
          if (r === 'champion') setChampion(team); else if (champion === team) setChampion('');
        }}>
          <option value="">{t('Elegir')}</option>{RESULTS.map((r) => <option key={r} value={r}>{text.result(r, team)}</option>)}
        </select>
      </Line>
      <Line label={t('Campeón')} hint={auto.champion && t('De tu cuadro')}>
        <select value={champion} disabled={result === 'champion'} aria-label={t('Campeón')} onChange={(e) => setChampion(e.target.value)}>
          <option value="">{t('Elegir')}</option>
          {teamsOf(f).filter((x) => x.abbr !== team || result === 'champion').sort((a, b) => nickname(a).localeCompare(nickname(b))).map((x) => <option key={x.abbr} value={x.abbr}>{nickname(x)}</option>)}
        </select>
      </Line>
      {prize('mvp', teamByAbbr(f, team)?.league === 'Liga Americana' ? t('MVP de la Americana') : t('MVP de la Nacional'))}
      {prize('cy', teamByAbbr(f, team)?.league === 'Liga Americana' ? t('Cy Young de la Americana') : t('Cy Young de la Nacional'))}
      {showWs && prize('ws', t('MVP de las Series Mundiales'))}
      <datalist id={listId}>{names.map((n) => <option key={n} value={n} />)}</datalist>
      {active && <Line label={t('Movimientos y plantillas')} hint={t('Todos los equipos, tal como están')}><b>{t('Se guardan')}</b></Line>}
      <label className="cl-note">{t('Nota (opcional)')}<textarea rows={2} value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} placeholder={t('Lo que quieras recordar de esta temporada')} /></label>
      {active && (
        <>
          <h3 className="sectiontitle cl-next">{t('Qué cambia en {n}', { n: next })}</h3>
          <ul className="reasons">
            <li>{t('Todos los jugadores cumplen un año y gastan uno de contrato.')}</li>
            <li>{t('Los resultados y la clasificación empiezan de cero. Los de {n} se guardan en la partida.', { n: season })}</li>
            {isFirstSeason(f) && <li>{t('Los movimientos, rumores y gemas de la liga real dejan de salir: desde aquí tu liga es solo tuya.')}</li>}
            <li>{t('Las medias no cambian solas: haz fotos a las plantillas en tu partida y la app las pone al día.')}</li>
          </ul>
        </>
      )}
      {ending.length > 0 && (
        <>
          <h3 className="sectiontitle cl-next">{t('Contratos tuyos que acaban')}</h3>
          <p className="muted" style={{ margin: 0 }}>{t('Di a quién has renovado en el juego y por cuántos años. Los demás quedan como agentes libres.')}</p>
          <ul className="chiplist">
            {ending.map((p) => (
              <li key={p.id}>
                <span className="ovr">{p.overall}</span>
                <span className="muted"><b className="ns-name">{p.name}</b>{p.primaryPosition} · {p.age}{t('a')} · {t('vale unos {n} M$', { n: fairSalary(p.overall).toFixed(0) })}</span>
                <select style={{ width: 'auto' }} aria-label={p.name} value={String(renewals[p.id])} onChange={(e) => setRenewals({ ...renewals, [p.id]: e.target.value === 'out' ? 'out' : Number(e.target.value) })}>
                  <option value="out">{t('Se va')}</option>
                  {YEARS.map((n) => <option key={n} value={n}>{n === 1 ? t('Renueva 1 año') : t('Renueva {n} años', { n })}</option>)}
                </select>
              </li>
            ))}
          </ul>
        </>
      )}
      {closed && <button className="se-link cl-reopen" onClick={() => { onChange(withClosed(f, season, undefined)); onClose(); notify({ text: t('Temporada {n} sin cerrar.', { n: season }), undo: () => f }); }}>{t('Volver a abrirla (borra lo guardado)')}</button>}
      <div className="se-end"><button className="se-cta" disabled={!valid} onClick={save}>{active ? t('Guardar y empezar {n}', { n: next }) : t('Guardar')}</button></div>
    </Overlay>
  );
}
