import { ChevronDown, Star } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { t } from '../i18n';
import type { GameReport } from '../gameReport';
import { outcomeOf, won, type DoneSeries, type GameSeries, type Result } from '../gameSeries';
import type { GameStory, SeriesGame, TeamStory } from '../gameStory';
import { nickname, teamByAbbr } from '../league';
import { gameKey, shortDate, weekday } from '../schedule';
import type { SeriesNews } from '../seriesStory';
import type { SpecialGame } from '../special';
import type { NewsPart } from '../board';
import type { StoryNews } from '../storylines';
import type { Franchise } from '../types';
import TeamBadge from './TeamBadge';
import { MoodBar } from './Board';

/** The last results of a team, oldest first. */
function Last({ list, real, label }: { list: Result[]; real?: boolean; label?: string }) {
  if (!list.length) return null;
  return (
    <div className="nw-last">
      <span>{label ?? (real ? t('Últimos {n} en la vida real', { n: list.length }) : t('Últimos {n}', { n: list.length }))}</span>
      {list.map((r, i) => {
        const [cls, letter, name] = won(r) ? ['w', t('G'), t('Victoria')] : ['l', t('P'), t('Derrota')];
        return <i key={i} className={cls} title={`${name} ${r[0]}-${r[1]}`}><span aria-hidden>{letter}</span><span className="sr-only">{name}</span></i>;
      })}
    </div>
  );
}

const OUTCOME = { won: ['w', 'Serie ganada'], lost: ['l', 'Serie perdida'], split: ['o', 'Serie empatada'] } as const;
/** The score of the last series of a team, oldest first. */
function LastSeries({ franchise, list, real }: { franchise: Franchise; list: DoneSeries[]; real?: boolean }) {
  return (
    <div className="nw-last">
      <span>{real ? t('Últimas series reales') : t('Últimas series')}</span>
      {list.map((s) => {
        const [cls, name] = OUTCOME[outcomeOf(s)];
        const team = teamByAbbr(franchise, s.series.rival);
        const text = `${t(name)} ${s.w}-${s.l} · ${s.series.away ? '@' : ''}${team ? nickname(team) : s.series.rival}`;
        return <i key={gameKey(s.series.games[0])} className={cls} title={text}><span aria-hidden>{s.w}-{s.l}</span><span className="sr-only">{text}</span></i>;
      })}
    </div>
  );
}

/** The games of the series: the result of each one or who pitches. Touching one opens it. */
function SeriesGames({ list, onPick }: { list: SeriesGame[]; onPick: (key: string) => void }) {
  return (
    <ol className="nw-games">
      {list.map(({ game: g, result: r, pitchers, now }) => (
        <li key={gameKey(g)} className={now ? 'now' : ''}>
          <button type="button" aria-current={now || undefined} onClick={() => onPick(gameKey(g))}>
            <small>{weekday(g.date)} {shortDate(g.date)}</small>
            {r ? <b className={won(r) ? 'w' : 'l'}>{won(r) ? t('G') : t('P')} {r[0]}-{r[1]}</b> : <b aria-hidden>–</b>}
            <span>{r ? '' : pitchers ?? t('Por jugar')}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Your next series: days, rival, how many games and where. */
function NextSeries({ franchise, list }: { franchise: Franchise; list: GameSeries[] }) {
  return (
    <ul className="nw-series" aria-label={t('Próximas series')}>
      {list.map((s) => {
        const team = teamByAbbr(franchise, s.rival);
        const [a, b] = [s.games[0].date, s.games[s.games.length - 1].date];
        return (
          <li key={gameKey(s.games[0])}>
            <small>{a === b ? shortDate(a) : a.slice(0, 7) === b.slice(0, 7) ? t('{a}–{b}', { a: shortDate(a).replace(/ (\D+)$/, ''), b: shortDate(b).replace(/^\D+ /, '') }) : `${shortDate(a)}–${shortDate(b)}`}</small>
            <TeamBadge team={team} size="sm" /><b>{team ? nickname(team) : s.rival}</b>
            <small>{s.games.length === 1 ? t('1 partido') : t('{n} partidos', { n: s.games.length })} · {s.away ? t('fuera') : t('casa')}</small>
          </li>
        );
      })}
    </ul>
  );
}

function Side({ franchise, story }: { franchise: Franchise; story: TeamStory }) {
  const { games, series, real } = story.form;
  return (
    <div className="nw-team">
      <div className="nw-head"><TeamBadge team={story.team} size="sm" /><h4>{story.title}</h4></div>
      {series.length >= 2 ? <LastSeries franchise={franchise} list={series.slice(-5)} real={real} /> : <Last list={games.slice(-5).map((x) => x.result)} real={real} />}
      {story.text && <p>{story.text}</p>}
    </div>
  );
}

/** What makes the game more than another one, ahead of the rest of the news. */
function SpecialPart({ special }: { special?: SpecialGame }) {
  if (!special) return null;
  return (
    <div className="nw-special">
      <small><Star size={14} aria-hidden />{t('Partido especial')}</small>
      <h4>{special.title}</h4>
      {special.text && <p>{special.text}</p>}
    </div>
  );
}

/** What the game means for the stories of your season and for the board. */
export interface SeasonNews { story?: StoryNews; board?: NewsPart }
function SeasonParts({ news }: { news?: SeasonNews }) {
  return (
    <>
      {news?.story && <div className="nw-part"><small>{news.story.label}</small><h4>{news.story.title}</h4><p>{news.story.text}</p></div>}
      {news?.board && <div className="nw-part"><small>{news.board.label}</small><h4>{news.board.title}</h4>{news.board.mood && <MoodBar mood={news.board.mood} />}<p>{news.board.text}</p></div>}
    </>
  );
}

const readFolded = (key: string) => { try { return localStorage.getItem(key) === '1'; } catch { return false; } };

/** A piece of news about a game. It stays folded on this device, under `foldKey`, if you fold it. */
function NewsCard({ title, foldKey, lead, children }: { title: string; foldKey: string; lead: string; children: ReactNode }) {
  const [folded, setFolded] = useState(() => readFolded(foldKey));
  const toggle = () => {
    setFolded(!folded);
    try { localStorage.setItem(foldKey, folded ? '0' : '1'); } catch { /* storage full: it folds for now */ }
  };
  return (
    <section className={`card nw-card ${folded ? 'folded' : ''}`} aria-label={title}>
      <button type="button" className="nw-fold" onClick={toggle} aria-expanded={!folded}>
        <span className="sectiontitle">{title}</span>
        <small>{folded ? t('Desplegar') : t('Plegar')}</small><ChevronDown size={18} aria-hidden />
      </button>
      {!folded && <><p className="nw-lead">{lead}</p>{children}</>}
    </section>
  );
}

/** The preview of a game as news: its series and how each team comes into it, yours first. */
export default function GameStoryCard({ franchise, story, special, news, onPick }: { franchise: Franchise; story: GameStory; special?: SpecialGame; news?: SeasonNews; /** Opens another game of the series */ onPick: (key: string) => void }) {
  const { series } = story;
  return (
    <NewsCard title={t('La previa')} foldKey="bfg-story-folded" lead={story.lead}>
      <SpecialPart special={special} />
      <SeasonParts news={news} />
      <div className="nw-teams">
        {series && <div className="nw-team nw-wide"><div className="nw-head"><h4>{series.title}</h4></div><SeriesGames list={series.games} onPick={onPick} />{series.text && <p>{series.text}</p>}</div>}
        <Side franchise={franchise} story={story.me} /><Side franchise={franchise} story={story.rival} />
      </div>
      {story.missing && <p className="small-print muted">{t('Con una foto de la clasificación de tu partida, la previa cuenta también cómo va el rival en ella.')}</p>}
    </NewsCard>
  );
}

/** The report of a game you played: its series, the runs, what it leaves and the series that come next. */
export function GameReportCard({ franchise, report, special, news, onPick }: { franchise: Franchise; report: GameReport; special?: SpecialGame; news?: SeasonNews; onPick: (key: string) => void }) {
  const narrow = report.parts.filter((p) => !p.games && !p.next);
  return (
    <NewsCard title={t('La crónica')} foldKey="bfg-report-folded" lead={report.lead}>
      <SpecialPart special={special} />
      <SeasonParts news={news} />
      <div className="nw-teams">
        {report.parts.map((p) => (
          <div key={p.title} className={`nw-team ${p.games || p.next || narrow.length === 1 ? 'nw-wide' : ''}`}>
            <div className="nw-head"><h4>{p.title}</h4></div>
            {p.games && <SeriesGames list={p.games} onPick={onPick} />}
            {p.series && <LastSeries franchise={franchise} list={p.series} />}
            {p.last && <Last list={p.last} />}
            {p.next && <NextSeries franchise={franchise} list={p.next} />}
            {p.text && <p>{p.text}</p>}
          </div>
        ))}
      </div>
    </NewsCard>
  );
}

/** The news of a playoff game: how the series stands and who may come next. */
export function SeriesNewsCard({ franchise, news, report }: { franchise: Franchise; news: SeriesNews; /** The game is played */ report: boolean }) {
  return (
    <NewsCard title={report ? t('La crónica') : t('La previa')} foldKey={report ? 'bfg-report-folded' : 'bfg-story-folded'} lead={news.lead}>
      <div className="nw-teams">
        {news.parts.map((p, i, all) => (
          <div key={p.title} className={`nw-team ${i === all.length - 1 && i % 2 === 0 ? 'nw-wide' : ''}`}>
            <div className="nw-head">{p.teams?.slice(0, 2).map((abbr) => <TeamBadge key={abbr} team={teamByAbbr(franchise, abbr)} size="sm" />)}<h4>{p.title}</h4></div>
            {p.series && <Last list={p.series} label={t('Los partidos')} />}
            {p.text && <p>{p.text}</p>}
          </div>
        ))}
      </div>
    </NewsCard>
  );
}
