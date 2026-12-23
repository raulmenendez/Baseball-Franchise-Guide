import { ArrowLeftRight, Camera, ChevronDown, FileSignature, PenLine, Target, TrendingDown } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { advise, type Advice, type Need, type Option } from '../advisor';
import { nickname, type LeagueTeam } from '../league';
import { loadSchedule, type Schedule } from '../schedule';
import { isFirstSeason } from '../season';
import type { Franchise, Player } from '../types';
import { t } from '../i18n';
import { Ic } from './Icon';
import SyncPhotos from './SyncPhotos';
import TeamBadge from './TeamBadge';

export const useAdvice = (franchise: Franchise): Advice => useMemo(() => advise(franchise), [franchise]);

interface Props {
  franchise: Franchise;
  onChange: (f: Franchise) => void;
  onSelect: (p: Player) => void;
  onSign: (p: Player) => void;
  /** Takes a trade to the evaluator */
  onTrade: (give: Player[], get: Player[]) => void;
}

const years = (p: Player) => (p.age ? t('{n} años', { n: p.age }) : '');
const line = (p: Player) => [[p.primaryPosition, ...p.secondaryPositions.slice(0, 2)].join('/'), years(p), p.potential ? `pot ${p.potential}` : ''].filter(Boolean).join(' · ');

/** Traspasos → Evaluar → Asesor: what to improve, whom to go after and what to offer. */
export default function Advisor({ franchise, onChange, onSelect, onSign, onTrade }: Props) {
  const a = useAdvice(franchise);
  if (!a.needs.length && !a.sales.length && !franchise.players.some((p) => !p.team)) {
    return <p className="muted">{t('Añade jugadores o impórtalos desde el menú, en Datos y liga, para ver el análisis del equipo.')}</p>;
  }
  return (
    <div className="advisor">
      <Freshness franchise={franchise} onChange={onChange} a={a} />
      <h2><Ic as={Target} />{t('Qué reforzar primero')}</h2>
      {!a.needs.length && <p className="muted">{t('Ninguna posición por debajo de la liga y nadie al alcance que te mejore. Prueba otra estrategia.')}</p>}
      {a.needs.map((n, i) => <NeedCard key={n.position} n={n} place={i + 1} open={i < 2} onSelect={onSelect} onSign={onSign} onTrade={onTrade} />)}

      {a.sales.length > 0 && (
        <>
          <h2><Ic as={TrendingDown} />{t('A quién puedes vender')}</h2>
          <ul className="fits">
            {a.sales.map(({ player: p, reason, teams }) => (
              <li key={p.id} className="card adv-opt">
                <PlayerLine p={p} onSelect={onSelect} />
                <p>{reason}</p>
                <p className="muted">{t('Mejoraría a')} <Teams teams={teams} /></p>
                <div className="row"><button onClick={() => onTrade([p], [])}>{t('Preparar traspaso')}</button></div>
              </li>
            ))}
          </ul>
        </>
      )}

      {a.renewals.length > 0 && (
        <>
          <h2><Ic as={FileSignature} />{t('Contratos que acaban')}</h2>
          <ul className="fits card">
            {a.renewals.map(({ player: p, keep, reason }) => (
              <li key={p.id} className="adv-renew">
                <PlayerLine p={p} onSelect={onSelect} />
                <p className={keep ? 'pro' : 'con'}>{reason}</p>
              </li>
            ))}
          </ul>
        </>
      )}

      <details className="gem-how">
        <summary>{t('¿Cómo lo calcula?')}</summary>
        <p>{t('Compara tus titulares con la media de los 30 equipos en cada posición y busca quién te mejora sin dejarte otro hueco. Para la oferta tiene en cuenta lo que quiere el otro equipo: los que reconstruyen prefieren jóvenes, los que compiten quieren ayuda ya, los rivales de división piden más y no se venden las estrellas.')}</p>
        <p>{t('El precio es una estimación de la app, no el del juego: si te dicen que no, prueba «Evaluar traspaso» para añadir una pieza. Tus jugadores franquicia nunca se ofrecen.')}</p>
      </details>
    </div>
  );
}

function NeedCard({ n, place, open: startOpen, onSelect, onSign, onTrade }: { n: Need; place: number; open: boolean } & Pick<Props, 'onSelect' | 'onSign' | 'onTrade'>) {
  const [open, setOpen] = useState(startOpen);
  const many = n.starters.length > 1;
  return (
    <section className={`card adv-need ${n.urgent ? 'urgent' : ''}`}>
      <button className="adv-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="pos">{n.position}</span>
        <span className="adv-title">
          <b>{n.starters.length === 0 ? t('Sin titular') : many ? t('{n} titulares, media {x}', { n: n.starters.length, x: n.level.toFixed(0) }) : `${n.starters[0].name} · ${n.level.toFixed(0)}`}</b>
          <small>{t('{r}º de {of} en la liga', { r: n.rank, of: n.of })} · {t('media de la liga')} {n.league.toFixed(0)}</small>
        </span>
        <span className={`adv-tag ${n.urgent ? 'urgent' : ''}`}>{n.urgent ? (place === 1 ? t('Lo primero') : t('A reforzar')) : t('Se puede mejorar')}</span>
        <ChevronDown size={18} className={open ? 'flip' : ''} aria-hidden />
      </button>
      {open && (
        <>
          {n.reasons.length > 0 && <ul className="reasons">{n.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
          {!n.options.length && <p className="muted">{t('No veo a nadie a tu alcance que mejore esta posición con lo que tienes para ofrecer.')}</p>}
          {n.options.map((o) => <OptionRow key={o.player.id} o={o} onSelect={onSelect} onSign={onSign} onTrade={onTrade} />)}
        </>
      )}
    </section>
  );
}

function OptionRow({ o, onSelect, onSign, onTrade }: { o: Option } & Pick<Props, 'onSelect' | 'onSign' | 'onTrade'>) {
  return (
    <div className="adv-opt">
      <div className="adv-kind">
        {o.kind === 'free' ? <><Ic as={PenLine} />{t('Agente libre')}</> : <><Ic as={ArrowLeftRight} />{t('Traspaso con')} <TeamBadge team={o.team} size="sm" /> {nickname(o.team)}</>}
        <em>+{o.gain.toFixed(0)} OVR</em>
      </div>
      <PlayerLine p={o.player} onSelect={onSelect} />
      {o.kind === 'trade' && (
        <div className="adv-offer">
          <small>{t('Ofrece')}</small>
          {o.offer.map((p) => <button key={p.id} onClick={() => onSelect(p)}><b>{p.overall}</b> {p.name} <span>{p.primaryPosition}{p.age ? ` · ${p.age}${t('a')}` : ''}{p.level !== 'MLB' ? ` · ${p.level}` : ''}</span></button>)}
        </div>
      )}
      {(o.notes.length > 0 || o.stale) && (
        <ul className="reasons">
          {o.notes.map((x) => <li key={x}>{x}</li>)}
          {o.stale && <li className="con">{t('Sin confirmar esta temporada: comprueba en el juego su media y su equipo.')}</li>}
        </ul>
      )}
      <div className="row">
        {o.kind === 'free'
          ? <button className="primary" onClick={() => onSign(o.player)}>{t('Fichar')}</button>
          : <button className="primary" onClick={() => onTrade(o.offer, [o.player])}>{t('Evaluar esta oferta')}</button>}
      </div>
    </div>
  );
}

const PlayerLine = ({ p, onSelect }: { p: Player; onSelect: (p: Player) => void }) => (
  <button className="adv-player" onClick={() => onSelect(p)}><span className="ovr">{p.overall}</span><span><b>{p.name}</b><small>{line(p)}</small></span></button>
);

const Teams = ({ teams }: { teams: LeagueTeam[] }) => <span className="adv-teams">{teams.map((x) => <span key={x.id}><TeamBadge team={x} size="sm" />{nickname(x)}</span>)}</span>;

/** What the advice is based on, and which photos would make it better. */
function Freshness({ franchise, onChange, a }: { franchise: Franchise; onChange: (f: Franchise) => void; a: Advice }) {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  useEffect(() => { loadSchedule(franchise.season).then(setSchedule); }, [franchise.season]);
  const first = isFirstSeason(franchise);
  const missing = [!a.contracts && t('los contratos'), !a.potentials && t('el potencial')].filter(Boolean).join(t(' y '));
  if (first && !missing) return null;
  return (
    <section className="card adv-data">
      <h3 className="sectiontitle"><Ic as={Camera} />{first ? t('Afina los consejos con una foto') : t('Plantillas de {n}', { n: franchise.season })}</h3>
      {!first && (
        <ul className="adv-read">
          <li className={a.mineRead ? 'ok' : ''}><b>{a.mineRead ? '✓' : '—'}</b>{t('Tu equipo')}</li>
          <li className={a.read ? 'ok' : ''}><b>{a.read}/29</b>{t('Rivales')}</li>
          <li className={a.freeRead ? 'ok' : ''}><b>{a.freeRead ? '✓' : '—'}</b>{t('Libres')}</li>
        </ul>
      )}
      <p className="muted">
        {first ? t('Faltan {x} de tu equipo: el juego no los publica. Con una foto a tu plantilla, el asesor cuenta con ellos.', { x: missing })
          : !a.mineRead ? t('Empieza por tu plantilla: las medias, la edad y los contratos han cambiado desde la temporada pasada.')
            : a.toRead.length ? <>{t('Lo más útil ahora es una foto a estos equipos, con los que tienes opciones:')} <Teams teams={a.toRead} /></>
              : !a.freeRead ? t('Haz una foto a los agentes libres para que te proponga a los de ahora.')
                : t('Los consejos usan lo que has leído esta temporada.')}
      </p>
      {schedule && <SyncPhotos franchise={franchise} schedule={schedule} onChange={onChange} />}
    </section>
  );
}

/** Agenda, from the second season on: where the real moves to copy used to be, the next thing to improve. */
export function AdvisorCard({ franchise, onOpen }: { franchise: Franchise; onOpen: () => void }) {
  const a = useAdvice(franchise);
  const top = a.needs.filter((n) => n.options.length).slice(0, 3);
  if (!top.length) return null;
  return (
    <section className="card adv-card">
      <h3 className="sectiontitle"><Ic as={Target} />{t('Qué reforzar primero')}</h3>
      <ul>
        {top.map((n) => {
          const o = n.options[0];
          return (
            <li key={n.position}>
              <span className="pos">{n.position}</span>
              <span><b>{o.player.name}</b> <small>{o.player.overall} · {o.kind === 'free' ? t('Agente libre') : nickname(o.team)}</small></span>
              <em>+{o.gain.toFixed(0)}</em>
            </li>
          );
        })}
      </ul>
      <button className="st-more" onClick={onOpen}>{t('Abrir el asesor de fichajes')} ›</button>
    </section>
  );
}
