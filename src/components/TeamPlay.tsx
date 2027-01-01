import { Check, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import type { Game } from '../schedule';
import { myTeam } from '../league';
import { useTableTeam } from '../tableTeam';
import { playAdvice, playedGames, recordOf, type PlayAdvice, type WL } from '../teamPlay';
import type { Franchise } from '../types';
import { t, tx } from '../i18n';
import { RosterBox, RosterHead, RosterHero, RosterNums, actStyle } from './RosterArt';

interface Text { good?: true; title: string; groups: [string, string]; todo: string }

/** What each piece of advice says. */
function adviceText({ id, reversed }: PlayAdvice): Text {
  switch (id) {
    case 'venue': return reversed
      ? { title: t('Fuera te va mejor que en casa'), groups: [t('En casa'), t('Fuera')], todo: t('en casa bateas el último: guarda a tu cerrador si vas empatado en la novena.') }
      : { good: true, title: t('En casa ganas mucho más'), groups: [t('En casa'), t('Fuera')], todo: t('fuera, busca marcar pronto y no guardes a tus mejores relevistas para el final.') };
    case 'close': return { title: t('Se te escapan los partidos ajustados'), groups: [t('Con más de una carrera de diferencia'), t('Por una carrera')], todo: t('refuerza el final del bullpen y usa corredores rápidos en las últimas entradas.') };
    case 'opener': return reversed
      ? { good: true, title: t('Empiezas bien las series'), groups: [t('El resto de la serie'), t('El primer partido')], todo: t('no gastes el bullpen el primer día: te hace falta para rematar la serie.') }
      : { title: t('Te cuesta el primer partido de la serie'), groups: [t('El resto de la serie'), t('El primer partido')], todo: t('ordena la rotación para que tu mejor abridor abra las series importantes.') };
    case 'rest': return { title: t('Te pesan las semanas sin descanso'), groups: [t('Con algún descanso'), t('Siete días seguidos o más')], todo: t('da descanso a un par de titulares y no uses al mismo relevista dos días seguidos.') };
    case 'division': return { title: t('Tu división se te atraganta'), groups: [t('Contra el resto'), t('Contra tu división')], todo: t('son los partidos que más cuentan en la tabla: guarda para ellos a tus mejores abridores.') };
    case 'hand': return reversed
      ? { title: t('Te cuesta batear a los diestros'), groups: [t('Contra abridores diestros'), t('Contra abridores zurdos')], todo: t('sube en el orden a tus bateadores zurdos y ambidiestros contra diestros.') }
      : { title: t('Te cuesta batear a los zurdos'), groups: [t('Contra abridores diestros'), t('Contra abridores zurdos')], todo: t('prepara una alineación contra zurdos con más bateadores diestros.') };
  }
}

const PARTS = ['w', 'l'] as const;
const wl = (r: WL) => `${r.w}-${r.l}`;
const Split = ({ label, rec }: { label: string; rec: WL }) => (
  <div className="tp-split">
    <span>{label}</span><b>{wl(rec)}</b>
    <div aria-hidden>{PARTS.map((k) => rec[k] > 0 && <i key={k} className={k} style={{ flexGrow: rec[k] }} />)}</div>
  </div>
);

const useGames = (f: Franchise, games: Game[]) => useMemo(() => playedGames(f, games), [f, games]);

/** Your record: whole, at home, away and lately; nothing without games. `row`: your team in your standings. */
export function usePlayNums(franchise: Franchise, games: Game[], row?: [number, number]): [value: string, label: string][] {
  const list = useGames(franchise, games);
  if (!list.length) return [];
  const home = list.filter((g) => g.away === false), away = list.filter((g) => g.away);
  return [
    [row?.some((n) => n > 0) ? row.join('-') : wl(recordOf(list)), t('Balance')],
    ...(home.length + away.length ? [[wl(recordOf(home)), t('En casa')], [wl(recordOf(away)), t('Fuera')]] as [string, string][] : []),
    [wl(recordOf(list.slice(-10))), t('Últimos 10')],
  ];
}

const kind = (x: Text) => (x.good ? t('Lo que te funciona') : t('A mejorar'));

const Advice = ({ text, groups }: { text: Text; groups: [WL, WL] }) => (
  <div className="tp">
    {text.groups.map((label, i) => <Split key={label} label={label} rec={groups[i]} />)}
    <p><b>{t('Prueba esto:')}</b> {text.todo}</p>
  </div>
);

/** Agenda → Tu equipo → Tu juego: what repeats itself in the games of your save, and what to try. `nums`: your record, under the band. */
export default function TeamPlay({ franchise, games, nums, onAdd }: { franchise: Franchise; games: Game[]; nums: [string, string][]; onAdd: () => void }) {
  const team = useTableTeam(franchise)(myTeam(franchise)?.abbr ?? '');
  const list = useGames(franchise, games);
  const advice = useMemo(() => playAdvice(list).map((a) => ({ id: a.id, groups: a.groups, text: adviceText(a) })), [list]);
  const n = list.length;
  const [first, ...rest] = advice;
  return (
    <>
      {first ? (
        <RosterHero team={team} kicker={kind(first.text)} name={first.text.title}>
          <RosterNums items={nums} />
          <div className="tp-legend" aria-hidden><span><i className="w" />{t('Victorias')}</span><span><i className="l" />{t('Derrotas')}</span></div>
          <Advice {...first} />
        </RosterHero>
      ) : n > 0 && <RosterBox><RosterNums items={nums} /></RosterBox>}
      {rest.length > 0 && <RosterHead title={t('También se repite')} />}
      {rest.map((a) => {
        const Icon = a.text.good ? Check : TriangleAlert;
        return (
          <RosterBox key={a.id}>
            <div className="rt-top tp-top"><Icon size={18} className={a.text.good ? 'rt-ok' : 'rt-warn'} aria-label={kind(a.text)} /><h3>{a.text.title}</h3></div>
            <div className="rt-body"><Advice {...a} /></div>
          </RosterBox>
        );
      })}
      {!first && (
        <RosterBox>
          <div className="rt-body">
            <p className="rt-text">{!n ? t('Apunta los resultados de tus partidos y aquí verás qué se repite cuando ganas y cuando pierdes.')
              : t('Todavía no hay nada que se repita con claridad en tus partidos. Los consejos salen a medida que apuntas más.')}</p>
            <div className="rt-sign rt-next" style={actStyle(team.color)}><button type="button" onClick={onAdd}>{t('Añadir partidos')}</button></div>
          </div>
        </RosterBox>
      )}
      {n > 0 && <p className="st-note">{n === 1 ? t('Con 1 partido apuntado') : t('Con {n} partidos apuntados', { n })}. {tx('Que dos cosas pasen a la vez no siempre significa que una cause la otra.', 'Two things happening together does not always mean that one causes the other.')}</p>}
    </>
  );
}
