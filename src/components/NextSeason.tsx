import { CalendarPlus, X } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { fairSalary } from '../market';
import { notify } from '../notices';
import { endingContracts, isFirstSeason, startNextSeason, type Renewal } from '../season';
import type { Franchise } from '../types';
import { t } from '../i18n';
import { Ic } from './Icon';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void }

/** Agenda card once the regular season is over. */
export function NextSeasonCard(props: Props) {
  const next = props.franchise.season + 1;
  return (
    <section className="card">
      <h3 className="sectiontitle"><Ic as={CalendarPlus} />{t('¿Ya has terminado la temporada?')}</h3>
      <p className="muted" style={{ margin: '0 0 0.6rem' }}>{t('Cuando acaben los playoffs en tu partida, pasa a {n}: la app suma un año a cada jugador, descuenta los contratos y el asesor te ayuda a preparar el equipo.', { n: next })}</p>
      <NextSeasonButton {...props} />
    </section>
  );
}

export function NextSeasonButton({ franchise, onChange }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="primary" onClick={() => setOpen(true)}>{t('Empezar la temporada {n}', { n: franchise.season + 1 })}</button>
      {open && <NextSeasonSheet franchise={franchise} onChange={onChange} onClose={() => setOpen(false)} />}
    </>
  );
}

const YEARS = [1, 2, 3, 4, 5, 6, 7, 8];

/** What changes with the new season, and what you did with the contracts that end. */
function NextSeasonSheet({ franchise, onChange, onClose }: Props & { onClose: () => void }) {
  const next = franchise.season + 1;
  const ending = endingContracts(franchise);
  const [renewals, setRenewals] = useState<Record<string, Renewal>>(() => Object.fromEntries(ending.map((p) => [p.id, 'out' as const])));
  const start = () => {
    const before = franchise;
    onChange(startNextSeason(franchise, renewals));
    onClose();
    window.scrollTo(0, 0);
    notify({ text: t('Empieza la temporada {n}.', { n: next }), undo: () => before });
  };
  return createPortal(
    <div className="modal hw" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={t('Empezar la temporada {n}', { n: next })} onClick={(e) => e.stopPropagation()}>
        <div className="mn-head"><h2>{t('Empezar la temporada {n}', { n: next })}</h2><button className="mn-close" onClick={onClose} aria-label={t('Cerrar')}><X size={20} aria-hidden /></button></div>
        <ul className="reasons">
          <li>{t('Todos los jugadores cumplen un año y gastan uno de contrato.')}</li>
          <li>{t('Los resultados y la clasificación empiezan de cero. Los de {n} se guardan en la partida.', { n: franchise.season })}</li>
          {isFirstSeason(franchise) && <li>{t('Los movimientos, rumores y gemas de la liga real dejan de salir: desde aquí tu liga es solo tuya.')}</li>}
          <li>{t('Las medias no cambian solas: haz fotos a las plantillas en tu partida y la app las pone al día.')}</li>
        </ul>
        {ending.length > 0 && (
          <>
            <h3 className="sectiontitle" style={{ marginTop: '1rem' }}>{t('Contratos tuyos que acaban')}</h3>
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
        <div className="row">
          <button className="primary" onClick={start}>{t('Empezar la temporada {n}', { n: next })}</button>
          <button onClick={onClose}>{t('Cancelar')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
