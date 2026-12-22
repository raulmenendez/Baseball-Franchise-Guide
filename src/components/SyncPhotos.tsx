import { Ic, Baseball } from './Icon';
import { Camera, Images, ListOrdered, TriangleAlert, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Franchise, Player, Position } from '../types';
import { myTeam, nickname, rivalTeams, teamByAbbr } from '../league';
import { shortDate, type Schedule } from '../schedule';
import { readSyncPhoto, type PhotoRead, type ResultRow, type StandRow } from '../photoSync';
import { mergeByName } from '../players';
import { newId } from '../storage';
import TeamSelect from './TeamSelect';
import { t } from '../i18n';

const isTouch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

/**
 * «Sincroniza con fotos», as in the basketball app: one button for every screen of your save.
 * On a phone or tablet the camera opens straight away (with «Galería» beside it); on a PC, the files.
 * Several photos at once; the app tells which screen each one is and shows one review.
 */
export default function SyncPhotos({ franchise, schedule, onChange, compact = false }: {
  franchise: Franchise; schedule: Schedule; onChange: (f: Franchise) => void; compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[] | null>(null);
  const touch = isTouch();
  const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (list.length) setFiles(list);
  };
  return (
    <>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={onFiles} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={onFiles} />
      {compact ? (
        <button className="tool" onClick={() => (touch ? camera : input).current?.click()}><Ic as={Camera} />{t('Leer foto')}</button>
      ) : (
        <div className="syncbtn">
          <button className="sb-main" onClick={() => (touch ? camera : input).current?.click()}>
            <span className="sb-icon" aria-hidden><Camera size={22} strokeWidth={2} /></span>
            <span className="sb-text">
              <b>{t('Sincroniza con fotos')}</b>
              <small>{touch ? t('Haz una foto a la tele: clasificación, resultados o plantillas') : t('Clasificación, resultados y plantillas de tu partida, todo a la vez')}</small>
            </span>
          </button>
          {touch && <button className="sb-gallery" onClick={() => input.current?.click()}><Images size={20} strokeWidth={2} aria-hidden /><small>{t('Galería')}</small></button>}
        </div>
      )}
      {files && <SyncSheet franchise={franchise} schedule={schedule} onChange={onChange} files={files} onClose={() => setFiles(null)} />}
    </>
  );
}

interface Photo { url: string; status: 'waiting' | 'reading' | 'done' | 'error'; progress: number; read?: PhotoRead }

function SyncSheet({ franchise, schedule, onChange, files, onClose }: {
  franchise: Franchise; schedule: Schedule; onChange: (f: Franchise) => void; files: File[]; onClose: () => void;
}) {
  const me = myTeam(franchise);
  const games = useMemo(() => (me ? schedule[me.abbr] ?? [] : []), [schedule, me]);
  const [photos, setPhotos] = useState<Photo[]>(() => files.map((f) => ({ url: URL.createObjectURL(f), status: 'waiting', progress: 0 })));
  const [stand, setStand] = useState<StandRow[]>([]);
  const [results, setResults] = useState<ResultRow[]>([]);
  const [rosters, setRosters] = useState<{ team: string; rows: PhotoRead['roster'] }[]>([]);
  const [done, setDone] = useState('');

  // Read the photos one after another (one OCR worker)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (let i = 0; i < files.length; i++) {
        if (cancelled) return;
        setPhotos((ps) => ps.map((p, k) => (k === i ? { ...p, status: 'reading' } : p)));
        try {
          const read = await readSyncPhoto(files[i], franchise, games, (pr) => setPhotos((ps) => ps.map((p, k) => (k === i ? { ...p, progress: pr } : p))));
          if (cancelled) return;
          setPhotos((ps) => ps.map((p, k) => (k === i ? { ...p, status: 'done', read } : p)));
          if (read.kind === 'standings') setStand((prev) => [...prev, ...read.standings.filter((r) => !prev.some((x) => x.abbr === r.abbr))]);
          if (read.kind === 'results') setResults((prev) => [...prev, ...read.results.filter((r) => !prev.some((x) => x.key === r.key))]);
          if (read.kind === 'roster') {
            const next = games.find((g) => g.date >= (franchise.currentDate ?? ''));
            const team = read.rosterTeam ?? (next ? teamByAbbr(franchise, next.rival)?.name : undefined) ?? '';
            setRosters((prev) => [...prev, { team, rows: read.roster }]);
          }
        } catch {
          setPhotos((ps) => ps.map((p, k) => (k === i ? { ...p, status: 'error' } : p)));
        }
      }
    })();
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const reading = photos.some((p) => p.status === 'waiting' || p.status === 'reading');
  const count = stand.filter((r) => r.include).length + results.filter((r) => r.include && r.game).length + rosters.reduce((n, r) => n + r.rows.filter((x) => x.include).length, 0);

  const apply = () => {
    let f = { ...franchise };
    const st = stand.filter((r) => r.include);
    if (st.length) f.saveStandings = { date: franchise.currentDate ?? '', rows: { ...(franchise.saveStandings?.rows ?? {}), ...Object.fromEntries(st.map((r) => [r.abbr, [r.w, r.l] as [number, number]])) } };
    const rs = results.filter((r) => r.include && r.game);
    if (rs.length) f.results = { ...(f.results ?? {}), ...Object.fromEntries(rs.map((r) => [r.key, [r.mine, r.theirs] as [number, number]])) };
    for (const r of rosters) {
      const mine = r.team === '' || r.team === me?.name;
      const players: Player[] = r.rows.filter((x) => x.include).map((x) => ({
        id: newId(), name: x.name, primaryPosition: x.pos as Position, secondaryPositions: [], age: x.age ?? 27, overall: x.ovr ?? 60,
        potential: x.potential, bats: x.bats ?? 'R', throws: x.throws ?? 'R', level: 'MLB', ratings: {},
        contract: { salary: x.salary ?? 0, yearsLeft: x.years ?? 1, status: 'Firmado' }, team: mine ? undefined : r.team,
      }));
      // keep what you already had for known players (contract, ratings) and update OVR/age
      const known = new Map(f.players.map((p) => [p.name.trim().toLowerCase(), p]));
      const merged = players.map((p) => { const old = known.get(p.name.trim().toLowerCase()); return old ? { ...old, overall: p.overall, age: p.age, team: p.team } : p; });
      f = { ...f, players: mergeByName(f.players, merged) };
    }
    onChange(f);
    setDone(t('Listo: {n} datos actualizados.', { n: count }));
  };

  return createPortal(
    <div className="modal top hw" onClick={onClose}>
      <div className="sheet syncsheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t('Sincroniza con fotos')}>
        <div className="calhead">
          <h2>{t('Sincroniza con fotos')}</h2>
          <button className="ghost-dark close" onClick={onClose} aria-label={t('Cerrar')}>✕</button>
        </div>
        <p className="calsub">{t('Se leen en tu dispositivo, gratis y sin subir nada. Revisa los datos antes de aplicarlos.')}</p>

        <div className="syncphotos">
          {photos.map((p, i) => (
            <figure key={i} className={p.status}>
              <img src={p.url} alt="" />
              <figcaption>
                {p.status === 'waiting' && t('En cola')}
                {p.status === 'reading' && `${t('Leyendo…')} ${Math.round(p.progress * 100)}%`}
                {p.status === 'error' && <><Ic as={TriangleAlert} />{t('No se pudo leer')}</>}
                {p.status === 'done' && (p.read?.kind ? <><Ic as={KIND_ICON[p.read.kind]} />{KIND_LABEL[p.read.kind]()}</> : <><Ic as={TriangleAlert} />{t('No reconocida')}</>)}
              </figcaption>
            </figure>
          ))}
        </div>

        {stand.length > 0 && (
          <section className="syncsec">
            <h3><Ic as={ListOrdered} />{t('Clasificación de tu partida')}</h3>
            <table className="standings compact">
              <tbody>
                {stand.map((r, i) => {
                  const tm = teamByAbbr(franchise, r.abbr);
                  return (
                    <tr key={r.abbr} className={r.include ? '' : 'off'}>
                      <td><input type="checkbox" checked={r.include} onChange={(e) => setStand(stand.map((x, k) => (k === i ? { ...x, include: e.target.checked } : x)))} /></td>
                      <td>{tm ? nickname(tm) : r.abbr}</td>
                      <td><input type="number" value={r.w} onChange={(e) => setStand(stand.map((x, k) => (k === i ? { ...x, w: Number(e.target.value) } : x)))} /></td>
                      <td><input type="number" value={r.l} onChange={(e) => setStand(stand.map((x, k) => (k === i ? { ...x, l: Number(e.target.value) } : x)))} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}

        {results.length > 0 && (
          <section className="syncsec">
            <h3><Ic as={Baseball} />{t('Resultados de tus partidos')}</h3>
            <ul className="syncresults">
              {results.map((r, i) => (
                <li key={r.key} className={r.include ? '' : 'off'}>
                  <input type="checkbox" disabled={!r.game} checked={r.include} onChange={(e) => setResults(results.map((x, k) => (k === i ? { ...x, include: e.target.checked } : x)))} />
                  <span>{r.game ? `${shortDate(r.date)} · ${r.game.away ? '@' : 'vs'} ${r.rival}` : <span className="muted">{t('Sin partido que encaje')} · “{r.raw.trim()}”</span>}</span>
                  <b className={r.mine > r.theirs ? 'w' : 'l'}>{r.mine > r.theirs ? t('G') : t('P')} {r.mine}-{r.theirs}</b>
                </li>
              ))}
            </ul>
          </section>
        )}

        {rosters.map((r, i) => (
          <section key={i} className="syncsec">
            <h3><Ic as={Users} />{t('Plantilla')} ({r.rows.length})</h3>
            <label className="row" style={{ margin: '0.2rem 0 0.4rem' }}>{t('Equipo')}{' '}
              <TeamSelect teams={rivalTeams(franchise)} value={r.team === me?.name ? '' : r.team} placeholder={t('Mi equipo')}
                onChange={(v) => setRosters(rosters.map((x, k) => (k === i ? { ...x, team: v } : x)))} />
            </label>
            <ul className="chiplist">
              {r.rows.map((x, j) => (
                <li key={j}>
                  <input type="checkbox" checked={x.include} onChange={(e) => setRosters(rosters.map((y, k) => (k === i ? { ...y, rows: y.rows.map((z, m) => (m === j ? { ...z, include: e.target.checked } : z)) } : y)))} />
                  <span className="ovr">{x.ovr ?? '?'}</span> {x.name} <span className="muted">{x.pos}{x.age ? ` · ${x.age}${t('a')}` : ''}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {!reading && !stand.length && !results.length && !rosters.length && (
          <p className="error">{t('No he reconocido ninguna pantalla. Prueba con una foto más recta y cercana, sin reflejos.')}</p>
        )}

        {done ? (
          <>
            <p className="toast-inline">✓ {done}</p>
            <button className="iamon" onClick={onClose}>{t('Cerrar')}</button>
          </>
        ) : (
          <button className="iamon" disabled={reading || count === 0} onClick={apply}>
            {reading ? t('Leyendo fotos…') : t('Aplicar {n} datos', { n: count })}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

const KIND_LABEL: Record<NonNullable<PhotoRead['kind']>, () => string> = {
  standings: () => t('Clasificación'),
  results: () => t('Resultados'),
  roster: () => t('Plantilla'),
};
const KIND_ICON = { standings: ListOrdered, results: Baseball, roster: Users } as const;
