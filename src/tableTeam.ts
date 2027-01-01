import type { TableTeam } from './components/TableArt';
import { t } from './i18n';
import { myTeam, nickname, teamByAbbr, teamsOf } from './league';
import { useLogos } from './logos';
import type { Franchise, Player } from './types';

/** How the standings and the results paint a team of your save. */
export function useTableTeam(franchise: Franchise) {
  const logos = useLogos();
  return (abbr: string): TableTeam => {
    const tm = teamByAbbr(franchise, abbr);
    return { id: abbr, abbr, name: tm ? nickname(tm) : abbr, logo: logos[abbr], color: tm?.color, color2: tm?.color2 };
  };
}

/** In grey, for whoever has no team: free agents, or a headline about nobody in particular. */
export const nobody = (abbr = '', name = ''): TableTeam => ({ id: '', abbr, name, color: '#3f4654', color2: '#8a93a5' });

/** The team a player of your save is in, or grey for the free agents. */
export function useClubOf(franchise: Franchise) {
  const team = useTableTeam(franchise);
  return (p: Player): TableTeam => {
    const abbr = p.team ? teamsOf(franchise).find((x) => x.name === p.team)?.abbr : myTeam(franchise)?.abbr;
    return abbr ? team(abbr) : nobody(t('LIBRE'));
  };
}
