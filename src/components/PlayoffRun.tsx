import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { MyPlayoffs, PlayoffRun } from '../myPlayoffs';
import type { Bracket, Series } from '../playoffs';
import { gameKey, type Game } from '../schedule';
import type { Franchise } from '../types';
import { t, tx } from '../i18n';
import { CloseSeasonButton } from './CloseSeason';
import { BracketPanel, Crest, lineOf, nameOf, titleOf } from './Playoffs';

/** Pieces of the Agenda during the playoffs, as in the basketball app: your way through the rounds, your series and the others. */

/** Your rounds on a line, on the dark card with the day: the score of each series and its rival. */
export function PlayoffPath({ franchise, run }: { franchise: Franchise; run: PlayoffRun }) {
  const s0 = run.series!;
  const at = s0.round - 1;
  const labels = [t('Comodines'), tx('Divisional', 'Division'), t('Final de Liga'), t('Serie Mundial')];
  const steps = labels.map((label, i) => {
    const s = run.path[i];
    const past = i < at;
    const lost = i === at && run.stage === 'out';
    if (past && !s) return { label, lost, now: false, reached: true, score: '✓', rival: t('Descansa') };
    const known = !!s?.a && !!s.b;
    const mine = s && known && (i === at ? run.score : s.winner === s.a ? [s.x, s.y] : [s.y, s.x]);
    return {
      label, lost, now: i === at && !lost, reached: i <= at,
      score: mine ? mine.join('-') : run.stage === 'out' ? '–' : '?',
      rival: known ? nameOf(franchise, i === at ? run.rival : s!.winner === s!.a ? s!.b : s!.a) : i === at ? t('Por decidir') : '',
    };
  });
  return (
    <div className="pr-path">
      <i className="pr-track" aria-hidden /><i className="pr-track fill" style={{ width: `${at * 25}%` }} aria-hidden />
      <ol>
        {steps.map((s) => (
          <li key={s.label} aria-current={s.now ? 'step' : undefined} className={`${s.reached ? 'reached' : ''} ${s.now ? 'now' : ''} ${s.lost ? 'lost' : ''}`}>
            <b>{s.score}</b><span>{s.label}</span><small>{s.rival || '\u00a0'}</small>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * A series of yours game by game: what is played, today's and the ones to come. The whole strip opens
 * the series (`onOpen`), or each game with a day opens its preview (`onPick`).
 */
export function SeriesStrip({ playoffs, series: s, dayLabel, onOpen, onPick, selected }: {
  playoffs: MyPlayoffs; series: Series; dayLabel: (g: Game) => string; onOpen?: () => void; onPick?: (key: string) => void; selected?: string;
}) {
  const games = playoffs.games.filter((g) => playoffs.spots[gameKey(g)].series.key === s.key);
  const played = games.filter((g) => playoffs.results[gameKey(g)]);
  const next = games.find((g) => g === playoffs.next);
  const total = s.x + s.y;
  // Only the score of the series was typed: how many games there were, not how each one went.
  const byHand = total > played.length;
  const homes = playoffs.homeIn(s);
  const cells = homes.slice(0, s.winner ? total : undefined).map((planned, i) => {
    const g = i < total ? (byHand ? undefined : played[i]) : i === total ? next : undefined;
    const r = g && playoffs.results[gameKey(g)];
    const home = g && r ? !g.away : planned;
    return {
      key: g && gameKey(g),
      tone: r ? (r[0] > r[1] ? 'w' : 'l') : g ? 'now' : i < total ? 'past' : i < s.need + Math.min(s.x, s.y) ? '' : 'maybe',
      text: r ? `${r[0]}-${r[1]}` : g ? dayLabel(g) : i < total ? '✓' : '–',
      where: (byHand && i < total) || home === undefined ? '' : home ? t('casa') : t('fuera'),
    };
  });
  const style = { gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` };
  const body = (c: (typeof cells)[number], i: number) => <><small>{t('P{n}', { n: i + 1 })}</small><b>{c.text}</b><small>{c.where || '\u00a0'}</small></>;
  const label = t('La serie, partido a partido');
  return (
    <div className="pr-strip">
      <div className="pr-striphead"><h4>{titleOf(s)}</h4><small>{t('Al mejor de {n}', { n: s.need * 2 - 1 })}</small></div>
      {onPick ? (
        <div className="pr-cells" style={style} role="group" aria-label={label}>
          {cells.map((c, i) => (c.key
            ? <button key={i} type="button" className={`pr-cell ${c.tone} ${c.key === selected ? 'sel' : ''}`} aria-pressed={c.key === selected} onClick={() => onPick(c.key!)}>{body(c, i)}</button>
            : <span key={i} className={`pr-cell ${c.tone}`}>{body(c, i)}</span>))}
        </div>
      ) : (
        <button type="button" className="pr-cells" style={style} aria-label={label} onClick={onOpen}>
          {cells.map((c, i) => <span key={i} className={`pr-cell ${c.tone}`}>{body(c, i)}</span>)}
        </button>
      )}
    </div>
  );
}

function SeriesRow({ franchise, s, onOpen }: { franchise: Franchise; s: Series; onOpen: (s: Series) => void }) {
  const side = (id: string, right?: boolean) => {
    const out = !!s.winner && s.winner !== id;
    return <span className={`pr-side ${right ? 'right' : ''} ${out ? 'out' : ''}`}><Crest franchise={franchise} id={id} size={26} dim={out} /><span>{nameOf(franchise, id)}</span></span>;
  };
  return (
    <li><button type="button" onClick={() => onOpen(s)} aria-label={`${titleOf(s)}: ${lineOf(franchise, s)}`}>{side(s.a!)}<b>{s.x}-{s.y}</b>{side(s.b!, true)}</button></li>
  );
}

/** The other series: where your next rival comes from, the rest of the round and, folded, the whole bracket. */
export function OtherSeries({ franchise, run, bracket, onOpen }: { franchise: Franchise; run: PlayoffRun; bracket: Bracket; onOpen: (s: Series) => void }) {
  const [whole, setWhole] = useState(false);
  const all = [...bracket.rounds.A.flat(), ...bracket.rounds.N.flat(), bracket.final];
  const feeders = run.feeders.filter((s) => s.a && s.b);
  // The round being played: yours, the one your rival comes from, or once you are out the first one with a series left.
  const round = run.stage === 'playing' ? run.series!.round
    : run.stage === 'waiting' ? Math.min(run.series!.round, ...feeders.map((s) => s.round))
      : all.filter((s) => !s.winner && s.a && s.b).sort((a, b) => a.round - b.round)[0]?.round;
  const rest = (k: 'A' | 'N') => (round && round < 4 ? bracket.rounds[k][round - 1].filter((s) => s.a && s.b && s.key !== run.series?.key && !feeders.some((x) => x.key === s.key)) : []);
  const groups = [
    { label: run.stage === 'waiting' ? t('De aquí sale tu próximo rival: apunta quién pasa') : t('De aquí sale tu próximo rival'), list: feeders },
    { label: t('En la Americana'), list: rest('A') },
    { label: t('En la Nacional'), list: rest('N') },
    { label: t('Serie Mundial'), list: round === 4 && run.series?.round !== 4 ? [bracket.final] : [] },
  ].filter((g) => g.list.length);
  return (
    <section className="card pr-others" aria-label={t('Otras series')}>
      {groups.map((g) => (
        <div key={g.label}>
          <h4>{g.label}</h4>
          <ul>{g.list.map((s) => <SeriesRow key={s.key} franchise={franchise} s={s} onOpen={onOpen} />)}</ul>
        </div>
      ))}
      <button type="button" className="pr-whole" onClick={() => setWhole(!whole)} aria-expanded={whole}><h4>{t('Cuadro completo')}</h4><ChevronDown size={20} className={whole ? 'flip' : ''} aria-hidden /></button>
      {whole && <BracketPanel bare franchise={franchise} bracket={bracket} onOpen={onOpen} />}
    </section>
  );
}

/** Your playoffs when there is no game of yours to preview: waiting, out, champion or no bracket yet. */
export function RunCard({ franchise, me, playoffs, strip, onChange, onBracket }: {
  franchise: Franchise; me: string; playoffs: MyPlayoffs; /** Your last series, game by game */ strip?: ReactNode; onChange: (f: Franchise) => void; onBracket: () => void;
}) {
  const { run, bracket } = playoffs;
  const { stage, series, score: [w, l] } = run;
  const names = { me: nameOf(franchise, me), them: nameOf(franchise, run.rival), w, l };
  const head = stage === 'unknown' ? t('Tu rival sale de tu clasificación')
    : stage === 'missed' ? t('Los {me} se quedan fuera de los playoffs', names)
      : stage === 'waiting' ? (series!.round > 2 || run.path[0] ? t('Los {me} pasan de ronda y esperan rival', names) : t('Los {me} descansan en la primera ronda y esperan rival', names))
        : stage === 'champion' ? t('¡Los {me}, campeones de la Serie Mundial!', names)
          : t('Los {me} caen {l}-{w} ante los {them}', names);
  const ended = stage === 'missed' || stage === 'out' || stage === 'champion';
  return (
    <section className="gdcard pr-run" aria-label={t('Playoffs')}>
      <div className="pr-runhead"><span>{series ? titleOf(series) : t('Playoffs')}</span><button type="button" onClick={onBracket}>{t('Cuadro')}<ChevronRight size={16} aria-hidden /></button></div>
      <h3>{stage === 'champion' && '🏆 '}{head.replace(/(\d)-(\d)/, '$1\u2011$2')}</h3>
      {strip}
      <div className="pr-runbody">
        {stage === 'unknown' && <><p>{t('Completa tu clasificación con el balance final (vale una foto) y aquí sale tu serie de la primera ronda.')}</p><button type="button" className="gd-go" onClick={onBracket}>{t('Completar la clasificación')}</button></>}
        {stage === 'waiting' && <p>{t('Cuando apuntes quién pasa, aquí sale tu próximo partido.')}</p>}
        {ended && !bracket.final.winner && <button type="button" className="gd-go" onClick={onBracket}>{t('Completar el cuadro hasta el campeón')}</button>}
        {ended && <CloseSeasonButton franchise={franchise} onChange={onChange} />}
      </div>
    </section>
  );
}
