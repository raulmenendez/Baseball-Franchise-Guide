import { useEffect, useMemo, type ComponentProps } from 'react';
import type { Franchise } from '../types';
import { myTeam, nickname, teamsOf } from '../league';
import { WIDE_QUERY, useMediaQuery } from '../hooks/useMediaQuery';
import { LEAGUE, useLeagueLogo } from '../leagueLogo';
import { useLogos } from '../logos';
import { useSchedule } from '../mySchedule';
import { linesOf } from '../playoffs';
import { byPct, leaguesOf, realLines, resultDays } from '../realLeague';
import { saveRows } from '../saveStandings';
import { OPENING_DAY, shortDate } from '../schedule';
import { t, themeColor, usePrefs } from '../i18n';
import LeagueHero, { type LeagueFact } from './LeagueHero';
import { TeamCrest, useHeroWatch } from './TeamHero';

/** Cover of your league or of the real one up to your day, with who leads each league and your team; nothing without a logo to put on it. */
export default function LeagueHead({ franchise, world }: { franchise: Franchise; world: 'mine' | 'real' }) {
  const logo = useLeagueLogo();
  const logos = useLogos();
  const schedule = useSchedule(franchise);
  const me = myTeam(franchise);
  const day = franchise.currentDate ?? OPENING_DAY;
  const real = world === 'real';
  const lines = useMemo(() => {
    if (real) return schedule ? realLines(schedule, day) : [];
    return linesOf(schedule && me ? saveRows(franchise, schedule[me.abbr] ?? []) : franchise.saveStandings?.rows);
  }, [real, franchise, schedule, me, day]);
  const phone = useMediaQuery('(max-width: 639px)');
  const crest = real ? undefined : me;
  if (!crest && !logo) return null;

  const teams = teamsOf(franchise);
  const facts = leaguesOf(franchise).flatMap((league) => {
    const table = lines.filter((x) => teams.find((y) => y.abbr === x.abbr)?.league === league).sort(byPct);
    if (!table.some((x) => x.w + x.l > 0)) return [];
    return table.flatMap((x, i): (LeagueFact & { mine: boolean })[] => {
      const team = teams.find((y) => y.abbr === x.abbr)!;
      const mine = x.abbr === me?.abbr;
      if (i > 0 && !mine) return [];
      return [{ id: x.abbr, label: t((phone ? SHORT_PLACE : PLACE)[league] ?? '{n}.º', { n: i + 1 }), value: `${x.w}-${x.l}`, logo: logos[x.abbr], abbr: x.abbr, color: team.color ?? '#555', color2: team.color2, name: nickname(team), mine: mine && i > 0 }];
    });
  }).sort((a, b) => Number(a.mine) - Number(b.mine)); // Yours goes last, unless it leads
  const played = real && schedule ? resultDays(schedule).filter((d) => d < day).pop() : undefined;
  const season = franchise.season;
  return (
    <Cover art={crest ? <TeamCrest team={crest} /> : <img className="lgh-logo" src={logo!} alt={LEAGUE.name} draggable={false} />} real={real} facts={facts} title={real ? t('Liga real') : t('Tu liga')}
      eyebrow={`${real ? t('Temporada') : t('Tu partida')} ${real ? '' : '· '}${season}`}
      text={!real ? shortDate(day) : played ? t('Hasta el {date}', { date: shortDate(played) }) : schedule ? t('Sin empezar') : ''} />
  );
}

/** The cover, on phones in line with the bar over it: the one of the real league also paints the status bar. */
function Cover(props: Omit<ComponentProps<typeof LeagueHero>, 'titleRef'>) {
  const narrow = !useMediaQuery(WIDE_QUERY);
  const title = useHeroWatch(narrow);
  const { theme } = usePrefs();
  const { real } = props;
  useEffect(() => {
    if (!real || !narrow) return;
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', LEAGUE.color);
    return () => meta?.setAttribute('content', themeColor(theme));
  }, [real, narrow, theme]);
  return <LeagueHero {...props} titleRef={title} />;
}

const PLACE: Record<string, string> = { 'Liga Americana': '{n}.º Americana', 'Liga Nacional': '{n}.º Nacional' };
/** Beside the logos on a phone, where the whole name does not fit */
const SHORT_PLACE: Record<string, string> = { 'Liga Americana': '{n}.º Amer.', 'Liga Nacional': '{n}.º Nac.' };
