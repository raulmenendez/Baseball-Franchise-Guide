import { useMemo } from 'react';
import { MIN_GAMES } from '../headline';
import { getLang, t } from '../i18n';
import { myTeam } from '../league';
import { useRealPlayoffs } from '../playoffs';
import { nobodysPlayoffs, realRows, realStory } from '../realStory';
import { OPENING_DAY, SEASON_END, addDays, shortDate, type Schedule } from '../schedule';
import { playoffPage } from '../seriesStory';
import { useTableTeam } from '../tableTeam';
import type { Franchise } from '../types';
import DivisionTracks from './DivisionTracks';
import { Lead, MoreStories, Races, StoryRow, Strongest } from './LeagueStories';
import { RosterBox, RosterHead } from './RosterArt';

/** The front page of the real league, up to the day your save is on. */
export default function RealStories({ franchise, schedule, lastDay, mine, onPower }: {
  franchise: Franchise; schedule: Schedule; /** Last day with results before yours */ lastDay: string | null; /** Standings of your save */ mine?: Record<string, [number, number]>; onPower: () => void;
}) {
  const team = useTableTeam(franchise);
  // Once the season is over, the news stay those of its last week.
  const day = lastDay && addDays(lastDay, 1);
  const lang = getLang();
  const page = useMemo(() => (day ? realStory(franchise, schedule, day, mine) : null), [franchise, schedule, day, mine, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const real = useRealPlayoffs(franchise.season, franchise.currentDate ?? OPENING_DAY);
  const series = useMemo(() => (real && day ? playoffPage(franchise, nobodysPlayoffs(real.bracket), NOBODY, realRows(schedule, day), schedule) : undefined), [franchise, real, schedule, day, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!page) return <p className="st-note">{t('La liga real aún no tiene historias: empiezan con los primeros resultados.')}</p>;
  const { lead, mine: own, more, power, races, tracks, since, young } = page;
  const over = (lastDay ?? '') >= SEASON_END;
  const notes = [
    young && t('Las historias de toda la liga empiezan cuando cada equipo lleva {n} partidos.', { n: MIN_GAMES }),
    since && t('Las flechas comparan con la del {date}.', { date: shortDate(since) }),
  ].filter(Boolean);
  return (
    <div className="rt-stack stories">
      {series?.lead && <Lead team={team(series.lead.abbr)} story={series.lead} label={t('Los playoffs')} />}
      {series && <MoreStories franchise={franchise} title={t('Las otras series')} list={series.more} />}
      {lead && <Lead team={team(lead.abbr)} story={lead} label={over ? t('Cómo acabó la temporada regular') : t('La historia de la semana')} />}
      {own && <><RosterHead title={t('Tu equipo en la vida real')} /><RosterBox><ul><StoryRow franchise={franchise} story={own} /></ul></RosterBox></>}
      <MoreStories franchise={franchise} title={t('Más historias')} list={more} />
      <Strongest team={team} rows={power} onPower={onPower} />
      <Races team={team} races={races} />
      {tracks.length > 0 && <DivisionTracks franchise={franchise} tracks={tracks} me={myTeam(franchise)?.abbr} hint={t('Puesto en la división a lo largo de la temporada. Toca un equipo para seguirlo.')} />}
      {notes.length > 0 && <p className="st-note">{notes.join(' ')}</p>}
    </div>
  );
}

/** The series of the real league are told from outside: your team is one more. */
const NOBODY = { id: '', name: '', abbr: '', league: '', division: '' };
