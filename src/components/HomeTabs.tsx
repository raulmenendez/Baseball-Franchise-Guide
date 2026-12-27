import { badgeLabel, type NavBadge } from '../badges';
import { LEAGUE, useLeagueLogo } from '../leagueLogo';
import { t } from '../i18n';
import type { HomeMode } from './Agenda';
import Badge from './Badge';
import { Pills } from './FilterBar';

/**
 * The options of your save and, in a box of its own after them, the real league behind its logo. On a wide screen,
 * where your league and the real one are sections of the bar, only the first ones.
 */
export default function HomeTabs({ mode, wide, onMode, onReal, badge }: {
  mode: HomeMode; wide: boolean; onMode: (m: HomeMode) => void;
  /** Opens the real league; from the second season on there is none */ onReal?: () => void;
  /** Real results not seen yet */ badge?: NavBadge;
}) {
  const logo = useLeagueLogo();
  const options: [HomeMode, string][] = [['date', wide ? t('Tu día') : t('Día')], ['team', t('Tu equipo')], ['league', t('Liga')], ['history', t('Historia')]];
  const label = badge ? `${t('Liga real')}, ${badgeLabel(badge)}` : t('Liga real');
  return (
    <div className="ag-tabs">
      <Pills className="big" label={t('Agenda de la temporada')} value={mode} onChange={onMode} options={options.filter(([x]) => x !== 'league' || !wide)} />
      {!wide && onReal && (
        <button className="ag-real" onClick={onReal} aria-label={label} title={label}>
          {logo ? <img src={logo} alt="" draggable={false} /> : <b>{LEAGUE.name}</b>}<Badge badge={badge} />
        </button>
      )}
    </div>
  );
}
