import { GraduationCap } from 'lucide-react';
import { useMemo, useState } from 'react';
import { thinPositions } from '../advisor';
import { myTeam, nickname, teamByAbbr } from '../league';
import { shortDate } from '../schedule';
import { FREE_AGENT, RETIRED, type Franchise, type LogEntry, type Player } from '../types';
import { t, tx } from '../i18n';
import { AdvisorTab } from './Market';
import PageHead from './PageHead';
import { TradesTabs } from './RealMoves';
import { crestOf, RosterBox, RosterHead, RosterHero, RosterMore, RosterPlayer } from './RosterArt';
import { nobody, useTableTeam } from '../tableTeam';

/**
 * Traspasos, Fichajes, Retiradas and Draft from the second season on. The real league has nothing
 * more to copy, so each section is about your own: the advisor and what you have done this season.
 */
interface Props { franchise: Franchise; onChange: (f: Franchise) => void }

export function SeasonTrades({ franchise, onChange, onSelect, onAdd, open }: Props & { onSelect: (p: Player) => void; onAdd: (team: string) => void; open?: 'trade' }) {
  const [view, setView] = useState<'done' | 'rumors' | 'advisor'>('advisor');
  const mine = (x: LogEntry) => x.kind === 'trade';
  return (
    <>
      <PageHead title={tx('Traspasos', 'Trades')} brief text={view === 'advisor' ? t('Qué reforzar en tu equipo, a quién fichar y qué ofrecer a cambio.') : t('Los traspasos que has hecho esta temporada en tu partida.')} />
      <TradesTabs view={view} setView={setView} done={logOf(franchise, mine).length} />
      {view === 'advisor' ? <AdvisorTab franchise={franchise} onChange={onChange} onSelect={onSelect} onAdd={onAdd} open={open} />
        : <Moves franchise={franchise} only={mine} title={t('Tus traspasos de esta temporada')} empty={t('Todavía no has hecho ningún traspaso esta temporada.')} />}
    </>
  );
}

export function SeasonSignings({ franchise, onOpenFree }: { franchise: Franchise; onOpenFree: () => void }) {
  return (
    <>
      <PageHead title={t('Fichajes de agentes libres')} text={t('Los jugadores que has fichado o dejado libres esta temporada en tu partida.')} />
      <button className="primary" onClick={onOpenFree}>{t('Ver los agentes libres que te convienen')}</button>
      <Moves franchise={franchise} title={t('Tus fichajes de esta temporada')} empty={t('Todavía no has fichado a nadie esta temporada.')}
        only={(x) => x.kind !== 'trade' && x.players.some((p) => p.from === FREE_AGENT || p.to === FREE_AGENT)} />
    </>
  );
}

export function SeasonRetirements({ franchise }: { franchise: Franchise }) {
  return (
    <>
      <PageHead title={t('Retiradas')} text={t('Los jugadores que se retiran en tu partida. Para retirar a uno, ábrelo en Plantillas y elige «Retirado» en su equipo.')} />
      <Moves franchise={franchise} only={(x) => x.players.some((p) => p.to === RETIRED)} title={t('Retirados esta temporada')} empty={t('Todavía no has apuntado ninguna retirada esta temporada.')} />
    </>
  );
}

export function SeasonDraft({ franchise, onSelect }: { franchise: Franchise; onSelect: (p: Player) => void }) {
  const club = useTableTeam(franchise);
  const me = myTeam(franchise);
  const thin = useMemo(() => thinPositions(franchise).slice(0, 5), [franchise]);
  return (
    <>
      <PageHead icon={GraduationCap} eyebrow={`${t('Temporada')} ${franchise.season} · ${t('Tu liga')}`} title={t('Draft de {n}', { n: franchise.season })} text={t('Desde la segunda temporada los jugadores del draft los crea el juego. Esto es lo que más le falta a tu cantera: a igualdad de nivel, elige estas posiciones.')} />
      {thin[0] && (
        <RosterHero team={me ? club(me.abbr) : nobody()} big={thin[0].position} kicker={t('Lo que más te falta')} name={thin[0].best?.name ?? t('Nadie de 25 años o menos')}
          line={thin[0].best ? t('Tu mejor joven: {ovr}, {age} años', { ovr: thin[0].best.overall, age: thin[0].best.age }) : undefined}>
          {thin[0].best && <RosterMore label={t('Ver y editar su ficha')} onClick={() => onSelect(thin[0].best!)} />}
        </RosterHero>
      )}
      {thin.length > 1 && (
        <section className="rt-group">
          <RosterHead title={t('Después')} />
          <RosterBox>
            <ul>
              {thin.slice(1).map(({ position, best }) => (
                <RosterPlayer key={position} team={me && club(me.abbr)} num={position} name={best?.name ?? t('Nadie de 25 años o menos')} value={best?.overall} onClick={best && (() => onSelect(best))}
                  sub={best ? `${t('Tu mejor joven')} · ${t('{n} años', { n: best.age })}` : t('Elige a alguien de esta posición')} />
              ))}
            </ul>
          </RosterBox>
        </section>
      )}
    </>
  );
}

const logOf = (f: Franchise, only: (x: LogEntry) => boolean) => (f.log ?? []).filter((x) => x.d.startsWith(String(f.season)) && only(x));

function Moves({ franchise: f, only, title, empty }: { franchise: Franchise; only: (x: LogEntry) => boolean; title: string; empty?: string }) {
  const club = useTableTeam(f);
  const list = logOf(f, only).reverse();
  const name = (abbr: string) => { const tm = teamByAbbr(f, abbr); return abbr === FREE_AGENT ? t('Agente libre') : abbr === RETIRED ? t('Retirado') : tm ? nickname(tm) : abbr; };
  if (!list.length) return empty ? <p className="muted">{empty}</p> : null;
  return (
    <section className="rt-group">
      <RosterHead title={title} />
      <RosterBox>
        <ul>
          {list.flatMap((x) => x.players.map((p) => {
            const left = p.to === FREE_AGENT || p.to === RETIRED;
            const team = club(left && p.from !== FREE_AGENT ? p.from : p.to);
            return <RosterPlayer key={x.id + p.id} team={left && p.from === FREE_AGENT ? nobody() : team} num={crestOf(team)} name={p.name} sub={[p.pos, shortDate(x.d), `${name(p.from)} → ${name(p.to)}`].filter(Boolean).join(' · ')} />;
          }))}
        </ul>
      </RosterBox>
    </section>
  );
}
