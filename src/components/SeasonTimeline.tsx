import { ArrowLeftRight, Check, History, UserMinus } from 'lucide-react';
import { myTeam, nickname, teamsOf } from '../league';
import { headliner, isKeyMove, sectionOf, type Move, type MoveIndex, type MovesSection } from '../moves';
import type { Franchise } from '../types';
import { t } from '../i18n';
import PageHead from './PageHead';
import TeamBadge from './TeamBadge';

/** W-L of the games you have noted down, or of the standings read from a photo */
function winLoss(results: Franchise['results'], standings: Franchise['saveStandings'], abbr?: string): [number, number] | null {
  const row = abbr && standings?.rows[abbr];
  const games = Object.values(results ?? {});
  const w = games.filter(([a, b]) => a > b).length;
  if (row && row[0] + row[1] >= games.length) return row;
  return games.length ? [w, games.length - w] : null;
}

/** Agenda → Por temporadas: the seasons of your save, with what happened in the real one and how far you are with it. */
export default function SeasonTimeline({ franchise: f, moves, index, onOpenMoves }: { franchise: Franchise; moves: Move[]; index: MoveIndex; onOpenMoves: (section: MovesSection) => void }) {
  const me = myTeam(f);
  const key = moves.filter((m) => m.k !== 'f' && isKeyMove(m, index, me?.abbr));
  const decided = (m: Move) => index.status(m) !== 'pending';
  const count = (s: MovesSection) => { const l = key.filter((m) => sectionOf(m) === s); return { a: l.filter(decided).length, b: l.length }; };
  const total = key.length, done = key.filter(decided).length;
  const pct = total ? Math.floor((done / total) * 100) : 0;
  const best = (s: MovesSection) => key.filter((m) => sectionOf(m) === s && index.level(m) === 2).slice(0, 8);
  const seasons = [
    ...(f.past ?? []).map((p) => ({ season: p.season, team: teamsOf(f).find((x) => x.abbr === p.team) ?? me, wl: winLoss(p.results, p.saveStandings, p.team), now: false })),
    { season: f.season, team: me, wl: winLoss(f.results, f.saveStandings, me?.abbr), now: true },
  ];
  return (
    <>
      <PageHead icon={History} eyebrow={me?.name ?? f.team} title={t('Cronología de tu partida')} text={t('Tus temporadas, con lo que pasó de verdad en la primera y por dónde vas.')} />
      <ol className="tl">
        {seasons.map(({ season, team, wl, now }) => (
          <li key={season} className={now ? 'now' : 'over'}>
            <i aria-hidden>{!now && <Check size={14} strokeWidth={3} />}</i>
            <section className="card">
              <div className="tl-top"><b>{t('Temporada')} {season}</b>{now && <em>{t('Ahora')}</em>}{now && total > 0 && <span>{pct}%</span>}</div>
              {now && total > 0 && <span className="rl-bar"><i style={{ width: `${pct}%` }} /></span>}
              <p><TeamBadge team={team} size="sm" /> {team ? nickname(team) : f.team}{wl ? ` · ${wl[0]}–${wl[1]}` : ` · ${t('sin resultados apuntados')}`}</p>
              {now && total > 0 && (
                <>
                  {best('trades').length > 0 && <ul className="tl-chips">{best('trades').map((m) => { const [n, , to] = headliner(m, index); return <li key={m.id}><ArrowLeftRight size={12} aria-hidden />{n} → {to}</li>; })}</ul>}
                  {best('retirements').length > 0 && <ul className="tl-chips ret">{best('retirements').map((m) => m.k === 'x' && <li key={m.id}><UserMinus size={12} aria-hidden />{m.n}</li>)}</ul>}
                  <p className="tl-count">{t('{a}/{b} traspasos', count('trades'))} · {t('{a}/{b} fichajes', count('signings'))} · {t('{a}/{b} retiradas', count('retirements'))}</p>
                  <button className="linkish" onClick={() => onOpenMoves('trades')}>{t('Ver traspasos')} ›</button>
                </>
              )}
            </section>
          </li>
        ))}
      </ol>
    </>
  );
}
