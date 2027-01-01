import { Gem as GemIcon, Radar } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { findGems, gemPlace, isShining, markGemsSeen, nextReport, readGemsSeen, useGems, type Gem } from '../gems';
import { OPENING_DAY, shortDate } from '../schedule';
import { teamLabel, type Franchise, type Player } from '../types';
import { notify } from '../notices';
import { useClubOf } from '../tableTeam';
import { t } from '../i18n';
import { RosterBox, RosterMore, RosterNums, RosterRow } from './RosterArt';
import type { TableTeam } from './TableArt';

/** The whole real season, for whoever does not mind knowing it beforehand. */
const ALL = '9999';

/** Small chip next to a gem's name in the other lists. */
export function GemBadge() {
  return <span className="gem-badge" title={t('Gema oculta')}><GemIcon aria-hidden />{t('Gema')}</span>;
}

/** Scout mode: with it on, the app tells you when the real season shows a new gem. Kept in the save. */
export function ScoutCard({ franchise, onChange, next }: { franchise: Franchise; onChange: (f: Franchise) => void; next: string | null }) {
  const on = !!franchise.scout;
  const toggle = () => {
    // Only what appears from now on is news: the ones already found are in the list.
    if (!on) markGemsSeen(franchise.id, franchise.currentDate ?? OPENING_DAY);
    onChange({ ...franchise, scout: !on });
    notify(on ? t('Modo scout apagado.') : t('Modo scout activado: te avisaré de las gemas nuevas.'));
  };
  return (
    <section className={`card scout ${on ? 'on' : ''}`}>
      <Radar size={26} aria-hidden />
      <div>
        <b>{t('Modo scout')}</b>
        <p className="muted">{on
          ? next ? t('Activado. Próximo informe: {d}.', { d: shortDate(next) }) : t('Activado. La temporada real ya ha terminado: no habrá más informes.')
          : t('Actívalo y te aviso cuando aparezca una gema nueva al avanzar el día de tu partida.')}</p>
      </div>
      <button className="switch" role="switch" aria-checked={on} aria-label={t('Modo scout')} onClick={toggle}><i aria-hidden /></button>
    </section>
  );
}

type Where = 'others' | 'free' | 'mine';

/** Traspasos → Asesor → Gemas y modo scout: who is worth more than he looks, by the day of the save, and what to do about it. */
export default function Gems({ franchise, onChange, onSelect, onTrade, onSign }: {
  franchise: Franchise; onChange: (f: Franchise) => void; onSelect: (p: Player) => void; onTrade: (p: Player) => void; onSign: (p: Player) => void;
}) {
  const file = useGems();
  const day = franchise.currentDate ?? OPENING_DAY;
  const [ahead, setAhead] = useState(false);
  const [where, setWhere] = useState<Where>('others');
  const [open, setOpen] = useState('');
  const club = useClubOf(franchise);
  const gems = useMemo(() => findGems(franchise, file, ahead ? ALL : day), [franchise, file, ahead, day]);
  // Being here is seeing them; the ones found since the last visit keep their mark until you leave.
  const since = useRef(readGemsSeen(franchise.id));
  useEffect(() => { if (file) markGemsSeen(franchise.id, day); }, [file, franchise.id, day]);

  if (!file) return <p className="muted">{t('No se han podido cargar las gemas. Prueba otra vez con conexión.')}</p>;
  const next = nextReport(file, day);
  const count = (w: Where) => gems.filter((g) => gemPlace(g.player) === w).length;
  const shown = gems.filter((g) => gemPlace(g.player) === where);
  const tabs: [Where, string][] = [['others', t('Otros equipos')], ['free', t('Libres')], ['mine', t('Mi equipo')]];
  return (
    <>
      <ScoutCard franchise={franchise} onChange={onChange} next={next} />
      <p className="muted">{t('Jugadores con {n} o menos de media al salir el juego que en la temporada real rinden como los buenos. Primero, los que más ayudan a tu equipo.', { n: 75 })}</p>
      <details className="gem-how">
        <summary>{t('¿Siguen siendo gemas si juego con el roster Live?')}</summary>
        <p>{t('El roster Live más reciente ya recoge la subida de media de muchos. Lo que buscamos es lo que queda por aprovechar: que su temporada real valga más que la media que tiene en tu partida, que sea joven y que mejore a tus titulares. Si empezaste con el roster de salida, tendrá la media de entonces: corrígela en su ficha y la lista se ajusta.')}</p>
        <p>{t('«Rinde como» es una estimación de la app: ordena a los jugadores por sus números reales y les da la media del que ocupa ese puesto. En el juego no suben solos por lo que hicieron en la realidad, y el potencial y el contrato conviene mirarlos allí antes de fichar.')}</p>
      </details>
      <nav className="subtabs tight" aria-label={t('Gemas')}>
        {tabs.map(([id, label]) => <button key={id} className={where === id ? 'active' : ''} aria-pressed={where === id} onClick={() => setWhere(id)}>{label} ({count(id)})</button>)}
      </nav>
      {(next || ahead) && (
        <label className="gem-ahead"><input type="checkbox" checked={ahead} onChange={(e) => setAhead(e.target.checked)} /> {t('Adelantarme: ver las de toda la temporada')}</label>
      )}
      {!shown.length && (
        <p className="muted">{!gems.length && next ? t('Aún no hay gemas en el día de tu partida: hacen falta unas semanas de números reales. Próximo informe: {d}.', { d: shortDate(next) })
          : where === 'free' ? t('Ninguna gema está libre ahora mismo.') : where === 'mine' ? t('Ninguna gema juega en tu equipo.') : t('Ninguna gema en otros equipos.')}</p>
      )}
      {shown.length > 0 && (
        <RosterBox>
          {shown.map((g) => (
            <GemRow key={g.player.id} gem={g} team={{ ...club(g.player), name: g.player.name, ...(where === 'free' && { abbr: g.player.primaryPosition }) }} fresh={!ahead && !!franchise.scout && g.found > since.current && isShining(g)} onSelect={onSelect}
              open={open === g.player.id} onToggle={() => setOpen(open === g.player.id ? '' : g.player.id)}
              action={where === 'others' ? <button onClick={() => onTrade(g.player)}>{t('Preparar este traspaso')}</button>
                : where === 'free' ? <button onClick={() => onSign(g.player)}>{t('Fichar')}</button> : null} />
          ))}
        </RosterBox>
      )}
    </>
  );
}

const line = ({ row: r }: Gem) => (r[3] === 'H'
  ? `${r[5]} · OPS ${r[6]} · ${r[7]} HR${r[8] >= 5 ? ` · ${r[8]} SB` : ''} · ${r[4]} PA`
  : `ERA ${r[5]} · WHIP ${r[6]} · ${r[7]} K${r[8] >= 3 ? ` · ${r[8]} SV` : ''} · ${r[4]} IP`);

function GemRow({ gem: g, team, fresh, action, open, onToggle, onSelect }: { gem: Gem; /** In the colours of his team, with his name */ team: TableTeam; fresh: boolean; action: JSX.Element | null; open: boolean; onToggle: () => void; onSelect: (p: Player) => void }) {
  const p = g.player;
  const mine = gemPlace(p) === 'mine';
  const facts = `${p.primaryPosition}${p.secondaryPositions.length ? `/${p.secondaryPositions.slice(0, 2).join('/')}` : ''}${p.age ? ` · ${t('{n} años', { n: p.age })}` : ''} · ${teamLabel(p)}`;
  return (
    <RosterRow team={team} line={facts} openLine={facts} mark={fresh && <em className="gem-new">{t('Nueva')}</em>} value={p.overall} valueTitle={t('En tu partida')}
      gain={isShining(g) && g.edge > 0 ? `+${g.edge}` : undefined} gainTitle={t('Su temporada real está {n} puntos por encima de su media', { n: g.edge })} open={open} onToggle={onToggle}>
      <RosterNums items={[[g.start ?? '—', t('Al salir')], [p.overall, t('En tu partida')], [g.merit, t('Rinde como')]]} />
      <p className="rt-tip">{line(g)}</p>
      <ul className="rt-hints">
        {g.cooled ? <li className="bad">{t('Se ha enfriado: ya no rinde por encima de lo que era.')}</li>
          : g.star ? <li>{mine ? t('Ya es una estrella en tu partida: no lo vendas barato.') : t('Ya es una estrella en tu partida: te pedirán mucho por él.')}</li>
          : mine ? <li className="good">{g.edge > 0 ? t('Consérvalo: vale más de lo que dice su media.') : t('Consérvalo: ya tiene la media que merece.')}</li>
            : g.edge >= 3 ? <li className="good">{t('Su temporada real está {n} puntos por encima de su media', { n: g.edge })}</li>
              : <li>{t('Su media ya recoge lo que ha hecho: pide un precio acorde')}</li>}
        {g.start === null && <li>{t('No estaba en el juego al salir')}</li>}
        {!!p.age && p.age <= 25 && <li className="good">{t('Joven: le quedan años de progresión')}</li>}
        {!mine && g.fit.reasons.slice(0, 1).map((r) => <li key={r} className={g.fit.tones[0] === 'pro' ? 'good' : g.fit.tones[0] === 'con' ? 'bad' : ''}>{r}</li>)}
      </ul>
      {action && <div className="rt-sign">{action}</div>}
      <p className="rt-note">{t('Descubierta el {d}', { d: shortDate(g.found) })}</p>
      <RosterMore label={t('Ver y editar su ficha')} onClick={() => onSelect(p)} />
    </RosterRow>
  );
}
