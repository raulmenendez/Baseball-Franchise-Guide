import { Activity, Check, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { myTeam } from '../league';
import type { Game } from '../schedule';
import { playAdvice, playedGames, recordOf, type PlayAdvice, type WL } from '../teamPlay';
import type { Franchise } from '../types';
import { t, tx } from '../i18n';
import PageHead from './PageHead';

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

/** Agenda → Tu juego: what repeats itself in the games of your save, and what to try. `row`: your team in your standings. */
export default function TeamPlay({ franchise, games, row, onAdd }: { franchise: Franchise; games: Game[]; row?: [number, number]; onAdd: () => void }) {
  const list = useMemo(() => playedGames(franchise, games), [franchise, games]);
  const advice = useMemo(() => playAdvice(list), [list]);
  const total = recordOf(list);
  const home = list.filter((g) => g.away === false), away = list.filter((g) => g.away);
  const tiles: [string, string][] = [
    [row?.some((n) => n > 0) ? row.join('-') : wl(total), t('Balance')],
    ...(home.length + away.length ? [[wl(recordOf(home)), t('En casa')], [wl(recordOf(away)), t('Fuera')]] as [string, string][] : []),
    [wl(recordOf(list.slice(-10))), t('Últimos 10')],
  ];
  const n = list.length;
  return (
    <div className="ag-full tp">
      <PageHead icon={Activity} eyebrow={myTeam(franchise)?.name ?? franchise.team} title={t('Cómo juega tu equipo')} text={t('Lo que se repite en tus partidos y qué cambiar.')} />
      {n > 0 && <div className="tp-tiles">{tiles.map(([value, label]) => <div key={label}><b>{value}</b><small>{label}</small></div>)}</div>}
      {advice.length > 0 && (
        <>
          <div className="tp-legend" aria-hidden><span><i className="w" />{t('Victorias')}</span><span><i className="l" />{t('Derrotas')}</span></div>
          <div className="tp-list">
            {advice.map((a) => {
              const x = adviceText(a);
              return (
                <section key={a.id} className="card tp-card">
                  <h2><em className={x.good ? 'good' : ''}>{x.good ? <Check size={15} strokeWidth={3} aria-hidden /> : <TriangleAlert size={14} strokeWidth={2.5} aria-hidden />}</em>{x.title}</h2>
                  {x.groups.map((label, i) => <Split key={label} label={label} rec={a.groups[i]} />)}
                  <p><b>{t('Prueba esto:')}</b> {x.todo}</p>
                </section>
              );
            })}
          </div>
        </>
      )}
      {!advice.length && (
        <section className="card tp-more">
          <p>{!n ? t('Apunta los resultados de tus partidos y aquí verás qué se repite cuando ganas y cuando pierdes.')
            : t('Todavía no hay nada que se repita con claridad en tus partidos. Los consejos salen a medida que apuntas más.')}</p>
          <button className="se-cta" onClick={onAdd}>{t('Añadir partidos')}</button>
        </section>
      )}
      {n > 0 && <p className="tp-note">{n === 1 ? t('Con 1 partido apuntado') : t('Con {n} partidos apuntados', { n })}. {tx('Que dos cosas pasen a la vez no siempre significa que una cause la otra.', 'Two things happening together does not always mean that one causes the other.')}</p>}
    </div>
  );
}
