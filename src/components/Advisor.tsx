import { ArrowLeftRight, Camera, ChevronDown, Pencil, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { advise, type Advice, type Option } from '../advisor';
import { myTeam, nickname, type LeagueTeam } from '../league';
import { nobody, useTableTeam } from '../tableTeam';
import { useSchedule } from '../mySchedule';
import { isFirstSeason, knowsContract } from '../season';
import { isMine, type Franchise, type Player } from '../types';
import { getLang, t } from '../i18n';
import { Ic } from './Icon';
import { actStyle, crestOf, longestWord, RosterBox, RosterHead, RosterHero, RosterList, RosterMore, RosterPlayer, RosterRow } from './RosterArt';
import SyncPhotos from './SyncPhotos';
import type { TableTeam } from './TableArt';
import TeamBadge from './TeamBadge';

export const useAdvice = (franchise: Franchise): Advice => useMemo(() => advise(franchise), [franchise]);

interface Props {
  franchise: Franchise;
  onChange: (f: Franchise) => void;
  onSelect: (p: Player) => void;
  onSign: (p: Player) => void;
  /** Opens the trade to prepare it, with the other team if it is known */
  onTrade: (give: Player[], get: Player[], team?: LeagueTeam) => void;
}

const money = (n: number) => n.toLocaleString(getLang() === 'es' ? 'es-ES' : 'en-US', { maximumFractionDigits: n >= 10 ? 0 : 1 });
const payroll = (l: Player[]) => l.reduce((n, p) => n + p.contract.salary, 0);

const years = (p: Player) => (p.age ? t('{n} años', { n: p.age }) : '');
const line = (p: Player) => [[p.primaryPosition, ...p.secondaryPositions.slice(0, 2)].join('/'), years(p), p.potential ? `pot ${p.potential}` : '',
  p.contract.salary > 0 ? `${money(p.contract.salary)} M$` : '', p.contract.yearsLeft === 1 ? t('último año') : p.contract.yearsLeft > 1 ? t('{n} años de contrato', { n: p.contract.yearsLeft }) : ''].filter(Boolean).join(' · ');

/** A card that opens, like the ones at the end of the advisor of the basketball app. `start`: open and in view from the beginning. */
export function Fold({ icon: Icon, title, badge, start = false, onOpen, children }: { icon: LucideIcon; title: string; badge?: ReactNode; start?: boolean; onOpen?: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(start);
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (start) ref.current?.scrollIntoView({ block: 'start' }); }, [start]);
  return (
    <details ref={ref} className="fold" open={open} onToggle={(e) => { const now = e.currentTarget.open; if (now && !open) onOpen?.(); setOpen(now); }}>
      <summary><Icon size={16} aria-hidden /><span>{title}</span>{badge}<ChevronDown size={16} aria-hidden /></summary>
      {open && <div className="fold-body">{children}</div>}
    </details>
  );
}

/** Traspasos → Asesor: what to improve, whom to go after and what to offer. `children`: the baseball tools, before your players. */
export default function Advisor({ franchise, onChange, onSelect, onSign, onTrade, children }: Props & { children?: ReactNode }) {
  const a = useAdvice(franchise);
  const first = isFirstSeason(franchise);
  const art = useTableTeam(franchise);
  const my = myTeam(franchise);
  const me = my ? art(my.abbr) : nobody();
  const [open, setOpen] = useState('');
  const toggle = (id: string) => setOpen((v) => (v === id ? '' : id));
  const mine = useMemo(() => franchise.players.filter(isMine).sort((x, y) => Number(y.level === 'MLB') - Number(x.level === 'MLB') || y.overall - x.overall), [franchise.players]);
  if (!a.needs.length && !a.sales.length && !franchise.players.some((p) => !p.team)) {
    return <p className="muted">{t('Añade jugadores o impórtalos desde el menú, en Datos y liga, para ver el análisis del equipo.')}</p>;
  }
  // In large, the best option for the first position to improve
  const leadNeed = a.needs.find((n) => n.options.length);
  const lead = leadNeed?.options[0];
  const actions = { mine: me, onSelect, onSign, onTrade };
  return (
    <div className="advisor">
      {!first && <Freshness franchise={franchise} onChange={onChange} a={a} />}
      {!a.needs.length && <p className="muted">{t('Ninguna posición por debajo de la liga y nadie al alcance que te mejore. Prueba otra estrategia.')}</p>}
      {lead && leadNeed && (
        <RosterHero team={lead.kind === 'free' ? nobody() : art(lead.team.abbr)} big={lead.player.overall} kicker={`${t('Tu mejor fichaje')} · ${leadNeed.position}`}
          name={lead.player.name} longest={longestWord(lead.player.name)} line={`${who(lead)} · ${gainText(lead)} OVR`}>
          <p className="rt-tip">{line(lead.player)}</p>
          <OptionBody o={lead} {...actions} />
        </RosterHero>
      )}
      {a.needs.map((n) => (
        <section key={n.position} className="rt-group">
          <RosterHead title={n.position} note={n.urgent ? (n === leadNeed ? t('Lo primero') : t('A reforzar')) : t('Mejorable')} />
          <RosterBox>
            <div className="rt-why">
              <strong>{n.starters.length === 0 ? t('Sin titular') : n.starters.length > 1 ? t('{n} titulares, media {x}', { n: n.starters.length, x: n.level.toFixed(0) }) : `${n.starters[0].name} · ${n.level.toFixed(0)}`}</strong>
              <small>{t('{r}.º de {of} en la liga · media {x}', { r: n.rank, of: n.of, x: n.league.toFixed(0) })}</small>
              {n.reasons.length > 0 && <ul className="rt-hints">{n.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
              {!n.options.length && <p>{t('No veo a nadie a tu alcance que mejore esta posición con lo que tienes para ofrecer.')}</p>}
            </div>
            {n.options.filter((o) => o !== lead).map((o) => {
              const id = `${n.position}-${o.player.id}`;
              return (
                <RosterRow key={id} team={{ ...(o.kind === 'free' ? nobody(t('LIBRE')) : art(o.team.abbr)), name: o.player.name }} line={`${who(o)} · ${line(o.player)}`} openLine={who(o)}
                  gain={gainText(o)} gainTitle={t('Lo que gana tu equipo')} value={o.player.overall} open={open === id} onToggle={() => toggle(id)}>
                  <p className="rt-tip">{line(o.player)}</p>
                  <OptionBody o={o} {...actions} />
                </RosterRow>
              );
            })}
          </RosterBox>
        </section>
      ))}

      {a.sales.length > 0 && (
        <section className="rt-group">
          <RosterHead title={t('A quién puedes vender')} />
          <RosterBox>
            {a.sales.map(({ player: p, reason, teams }) => {
              const id = `sale-${p.id}`;
              return (
                <RosterRow key={id} team={{ ...me, logo: undefined, abbr: p.primaryPosition, name: p.name }} line={reason} openLine={line(p)} value={p.overall} open={open === id} onToggle={() => toggle(id)}>
                  <p className="rt-tip">{reason}</p>
                  <div className="adv-chips">
                    <span className="muted">{t('Mejoraría a:')}</span>
                    {teams.map((x) => (
                      <button key={x.id} onClick={() => onTrade([p], [], x)} aria-label={t('Preparar traspaso con {team}', { team: x.name })}>
                        <TeamBadge team={x} size="sm" />{x.abbr}<ArrowLeftRight size={14} aria-hidden />
                      </button>
                    ))}
                  </div>
                  <RosterMore label={t('Ver y editar su ficha')} onClick={() => onSelect(p)} />
                </RosterRow>
              );
            })}
          </RosterBox>
        </section>
      )}

      {a.renewals.length > 0 && (
        <section className="rt-group">
          <RosterHead title={t('Contratos que acaban')} />
          <RosterBox>
            <ul>{a.renewals.map(({ player: p, keep, reason }) => <PlayerLine key={p.id} p={p} team={me} onSelect={onSelect}><span className={`rt-say ${keep ? 'good' : 'bad'}`}>{reason}</span></PlayerLine>)}</ul>
          </RosterBox>
        </section>
      )}

      {children}

      <Fold icon={Users} title={t('Afina los datos de tu plantilla')}>
        <p className="muted">{t('Toca un jugador para poner su OVR, salario y años según tu juego. Cuantos más pongas, mejores consejos.')}</p>
        {first && <Freshness franchise={franchise} onChange={onChange} a={a} />}
        <RosterBox><ul>{mine.map((p) => <PlayerLine key={p.id} p={p} team={me} onSelect={onSelect} />)}</ul></RosterBox>
      </Fold>

      <details className="gem-how">
        <summary>{t('¿Cómo lo calcula?')}</summary>
        <p>{t('Compara tus titulares con la media de los 30 equipos en cada posición y busca quién te mejora sin dejarte otro hueco. Para la oferta tiene en cuenta lo que quiere el otro equipo: los que reconstruyen prefieren jóvenes, los que compiten quieren ayuda ya, los rivales de división piden más y no se venden las estrellas.')}</p>
        <p>{t('El precio es una estimación de la app, no el del juego: si te dicen que no, añade una pieza. Tus jugadores franquicia nunca se ofrecen.')}</p>
        {first && <p>{t('Estos movimientos no son los reales: si los haces, tu liga se parecerá menos a la realidad.')}</p>}
      </details>
    </div>
  );
}

const who = (o: Option) => (o.kind === 'free' ? t('Agente libre') : nickname(o.team));
const gainText = (o: Option) => `+${Math.max(1, Math.round(o.gain))}`;

/** What to offer for him, what to bear in mind and the button to do it. */
function OptionBody({ o, mine, onSelect, onSign, onTrade }: { o: Option; /** Your team, for the colours */ mine: TableTeam } & Pick<Props, 'onSelect' | 'onSign' | 'onTrade'>) {
  return (
    <>
      {o.kind === 'trade' && (
        <>
          <div className="rt-cap">{t('Ofrece')}</div>
          <RosterList team={mine} players={o.offer.map((p) => ({ id: p.id, pos: p.primaryPosition, name: p.name, extra: [years(p), p.level !== 'MLB' && p.level].filter(Boolean).join(' · ') || undefined, value: p.overall, onClick: () => onSelect(p) }))} />
          {[...o.offer, o.player].every(knowsContract) && <p className="rt-note">{t('Salarios: das {a} M$, recibes {b} M$', { a: money(payroll(o.offer)), b: money(o.player.contract.salary) })}</p>}
        </>
      )}
      {(o.notes.length > 0 || o.stale) && (
        <ul className="rt-hints">
          {o.notes.map((x) => <li key={x}>{x}</li>)}
          {o.stale && <li className="bad">{t('Sin confirmar esta temporada: comprueba en el juego su media y su equipo.')}</li>}
        </ul>
      )}
      <div className="rt-sign" style={actStyle(mine.color)}>
        {o.kind === 'free'
          ? <button onClick={() => onSign(o.player)}>{t('Fichar para los {team}', { team: mine.name })}</button>
          : <button onClick={() => onTrade(o.offer, [o.player], o.team)}>{t('Preparar este traspaso')}</button>}
        <button className="second" onClick={() => onSelect(o.player)}><Pencil size={14} aria-hidden />{t('Ver ficha')}</button>
      </div>
    </>
  );
}

/** One of your players; the whole row opens his card. */
const PlayerLine = ({ p, team, onSelect, children }: { p: Player; team: TableTeam; onSelect: (p: Player) => void; children?: ReactNode }) => (
  <RosterPlayer team={team} num={p.primaryPosition} name={p.name} sub={<>{line(p)}{children}</>} value={p.overall || '—'} onClick={() => onSelect(p)}><Pencil size={14} aria-hidden /></RosterPlayer>
);

const Teams = ({ teams }: { teams: LeagueTeam[] }) => <span className="adv-teams">{teams.map((x) => <span key={x.id}><TeamBadge team={x} size="sm" />{nickname(x)}</span>)}</span>;

/** What the advice is based on, and which photos would make it better. */
function Freshness({ franchise, onChange, a }: { franchise: Franchise; onChange: (f: Franchise) => void; a: Advice }) {
  const schedule = useSchedule(franchise);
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

/** Agenda: the first positions to improve and the best option for each, one tap from the advisor. */
export function AdvisorCard({ franchise, onOpen }: { franchise: Franchise; onOpen: () => void }) {
  const a = useAdvice(franchise);
  const art = useTableTeam(franchise);
  const top = a.needs.filter((n) => n.options.length).slice(0, 3);
  if (!top.length) return null;
  return (
    <section className="rt-group">
      <RosterHead title={t('Qué reforzar primero')} />
      <RosterBox>
        <ul>
          {top.map((n) => {
            const o = n.options[0];
            const from = o.kind === 'free' ? undefined : art(o.team.abbr);
            return (
              <RosterPlayer key={n.position} team={from ?? nobody()} num={from ? crestOf(from) : <small>{t('LIBRE')}</small>} name={o.player.name} value={o.player.overall}
                sub={`${n.position} · ${from ? t('Traspaso con {team}', { team: from.name }) : t('Agente libre')}`}>
                <span className="rt-gain" title={t('Lo que gana tu equipo')}>{gainText(o)}</span>
              </RosterPlayer>
            );
          })}
        </ul>
        <RosterMore label={t('Abrir el asesor de fichajes')} onClick={onOpen} />
      </RosterBox>
    </section>
  );
}
