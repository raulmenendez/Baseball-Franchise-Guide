import { ArrowDown, ArrowUp } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { MIN_GAMES } from '../headline';
import { t } from '../i18n';
import { myTeam, nickname } from '../league';
import { leagueStory, type PowerRow, type Race, type Story } from '../leagueStory';
import { myPlayoffs } from '../myPlayoffs';
import { playoffPage } from '../seriesStory';
import { shortDate, type Schedule } from '../schedule';
import { useTableTeam } from '../tableTeam';
import type { Franchise } from '../types';
import DivisionTracks from './DivisionTracks';
import { RosterBars, RosterBox, RosterHead, RosterHero, RosterMore, RosterPlayer, crestOf } from './RosterArt';
import type { TableTeam } from './TableArt';

/** Races shown before unfolding the rest. */
const RACES = 2;
/** Teams named one by one in a note. */
const NAMED = 6;

/** The front page of your league: its main story, some more, the strongest teams and the closest races. */
export default function LeagueStories({ franchise, schedule, rows, ovrs, onPower }: {
  franchise: Franchise; schedule: Schedule; /** Your standings today */ rows?: Record<string, [number, number]>; ovrs: Record<string, number>; onPower: () => void;
}) {
  const page = useMemo(() => leagueStory(franchise, schedule, rows, ovrs), [franchise, schedule, rows, ovrs]);
  const team = useTableTeam(franchise);
  const { lead, more, power, races, since, missing } = page;
  const date = franchise.saveStandings?.date;
  const me = myTeam(franchise)?.abbr;
  const series = useMemo(() => {
    const team = myTeam(franchise);
    const playoffs = team ? myPlayoffs(franchise, rows, schedule[team.abbr] ?? []) : null;
    return playoffs && team ? playoffPage(franchise, playoffs, team, rows, schedule) : undefined;
  }, [franchise, schedule, rows]);
  const names = missing.slice(0, NAMED).map(nickname).join(', ') + (missing.length > NAMED ? '…' : '');
  const notes = rows ? [
    missing.length > 0 && t('Faltan equipos por leer: {teams}. Con la clasificación entera salen todas las historias y las carreras.', { teams: names }),
    page.young && t('Las historias de toda la liga empiezan cuando cada equipo lleva {n} partidos.', { n: MIN_GAMES }),
    date && t('Con la clasificación de tu partida del {date}.', { date: shortDate(date) }),
    since ? t('Las flechas comparan con la del {date}.', { date: shortDate(since) }) : t('Las flechas y la progresión de los equipos salen de comparar las clasificaciones que leas: con otra dentro de unos días empezarás a verlas.'),
  ].filter(Boolean) : [];
  const others = (title: string, list: Story[]) => <MoreStories franchise={franchise} title={title} list={list} />;
  const tracks = page.tracks.length > 0 && <DivisionTracks franchise={franchise} tracks={page.tracks} me={me} />;
  // In the playoffs the news are the series: the standings are already closed.
  if (series) return (
    <div className="rt-stack stories">
      {series.lead && <Lead team={team(series.lead.abbr)} story={series.lead} label={t('Los playoffs')} />}
      {series.next && <><RosterHead title={t('Lo que viene')} /><RosterBox><ul><StoryRow franchise={franchise} story={series.next} teams={series.next.teams} /></ul></RosterBox></>}
      {others(series.lead?.abbr === me ? t('Las otras series') : t('Más historias'), series.more)}
      {tracks}
      <p className="st-note">{[
        series.waiting.length > 0 && t('Sin partidos apuntados: {list}.', { list: series.waiting.map((x) => x.map((abbr) => team(abbr).name).join('-')).join(', ') }),
        t('Las historias de las series salen del cuadro de playoffs: ponlo al día a mano o con una foto.'),
      ].filter(Boolean).join(' ')}</p>
    </div>
  );
  return (
    <div className="rt-stack stories">
      {!rows && (
        <RosterBox>
          <div className="rt-body">
            <h2 className="rt-title">{t('Tu liga aún no tiene historias')}</h2>
            <p className="rt-text">{t('Lee una foto de la clasificación de tu partida y aquí verás qué equipos sorprenden, cuáles se hunden y quién pelea por los playoffs.')}</p>
          </div>
        </RosterBox>
      )}
      {lead && <Lead team={team(lead.abbr)} story={lead} label={t('La historia de la semana')} />}
      {others(t('Más historias'), more)}
      <Strongest team={team} rows={power} onPower={onPower} />
      <Races team={team} races={races} />
      {tracks}
      {notes.length > 0 && <p className="st-note">{notes.join(' ')}</p>}
    </div>
  );
}

/** A row for each story, under their title. */
export function MoreStories({ franchise, title, list }: { franchise: Franchise; title: string; list: Story[] }) {
  if (!list.length) return null;
  return <><RosterHead title={title} /><RosterBox><ul>{list.map((s) => <StoryRow key={s.abbr} franchise={franchise} story={s} />)}</ul></RosterBox></>;
}

/** The first teams of the power ranking, with the way to all of them. */
export function Strongest({ team, rows, onPower }: { team: (abbr: string) => TableTeam; rows: PowerRow[]; onPower: () => void }) {
  if (!rows.length) return null;
  return (
    <>
      <RosterHead title={t('Los más fuertes')} />
      <RosterBox>
        <ol>{rows.map((r) => <RosterPlayer key={r.abbr} team={team(r.abbr)} num={crestOf(team(r.abbr))} name={team(r.abbr).name} sub={r.why} value={<span className="ls-place"><Move move={r.move} />{r.place}</span>} />)}</ol>
        <RosterMore label={t('Ver el power ranking entero')} onClick={onPower} />
      </RosterBox>
    </>
  );
}

/** The closest races, and the rest behind a button. */
export function Races({ team, races }: { team: (abbr: string) => TableTeam; races: Race[] }) {
  const [open, setOpen] = useState(false);
  if (!races.length) return null;
  return (
    <>
      <RosterHead title={t('Las carreras')} />
      {(open ? races : races.slice(0, RACES)).map((r) => <RaceRows key={r.id} team={team} race={r} />)}
      {races.length > RACES && <button type="button" className="rt-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('Ver solo las más igualadas') : t('Ver las otras carreras')}</button>}
    </>
  );
}

/** The story that matters most, in the colours of its team. */
export function Lead({ team, story, label }: { team: TableTeam; story: Story; label: string }) {
  return (
    <RosterHero team={team} kicker={label} name={story.title}>
      <p className="rt-text">{story.text}</p>
      {story.versus && <RosterBars team={team} items={story.versus.map((n, i) => ({ label: i ? t('Vida real') : t('Tu partida'), n, text: t('{n} victorias', { n }) }))} />}
    </RosterHero>
  );
}

export function StoryRow({ franchise, story, teams = [story.abbr] }: { franchise: Franchise; story: Story; teams?: string[] }) {
  const team = useTableTeam(franchise);
  return <RosterPlayer say team={team(teams[0])} num={teams.map((abbr) => <Fragment key={abbr}>{crestOf(team(abbr))}</Fragment>)} name={story.title} sub={story.text} />;
}

function Move({ move }: { move: PowerRow['move'] }) {
  if (move === undefined) return null;
  const n = Math.abs(move);
  const label = move ? t(move > 0 ? 'Sube {n} en el power ranking' : 'Baja {n} en el power ranking', { n }) : t('Mismo puesto en el power ranking');
  const Icon = move > 0 ? ArrowUp : ArrowDown;
  return <span className={`ls-move ${move > 0 ? 'rt-ok' : move < 0 ? 'rt-down' : ''}`} title={label}>{move !== 0 && <Icon size={14} strokeWidth={3} aria-hidden />}<span aria-hidden>{n || '='}</span><span className="sr-only">{label}</span></span>;
}

/** Games behind, as in the standings: «–» for the first, «+1.0» when ahead. */
const gbText = (gb: number) => (gb ? `${gb < 0 ? '+' : ''}${Math.abs(gb).toFixed(1)}` : '–');

function RaceRows({ team, race }: { team: (abbr: string) => TableTeam; race: Race }) {
  const max = Math.max(1, ...race.rows.map((r) => r.w));
  const firstOut = race.rows.findIndex((r) => r.out);
  return (
    <RosterBox>
      <div className="rt-top ls-race"><h3>{race.title}</h3>{race.text}</div>
      <ul>
        {race.rows.map((r, i) => (
          <Fragment key={r.abbr}>
            {i === firstOut && <li className="rt-cut">{t('Fuera de los playoffs')}</li>}
            <RosterPlayer team={team(r.abbr)} num={crestOf(team(r.abbr))} name={team(r.abbr).name} bar={r.w / max} dim={r.out} value={`${r.w}-${r.l}`}><small className="ls-gb">{gbText(r.gb)}</small></RosterPlayer>
          </Fragment>
        ))}
      </ul>
    </RosterBox>
  );
}
