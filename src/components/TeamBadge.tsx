import type { LeagueTeam } from '../league';

/** Square badge with the team's abbreviation in its colours (no logos). */
export default function TeamBadge({ team, size = 'md' }: { team?: LeagueTeam; size?: 'sm' | 'md' | 'lg' }) {
  if (!team) return <span className={`badge ${size}`}>?</span>;
  return (
    <span className={`badge ${size}`} style={{ background: team.color, boxShadow: `inset 0 -4px 0 ${team.color2}` }}>
      {team.abbr}
    </span>
  );
}
