import { useState } from 'react';
import type { Franchise } from '../types';
import { rivalTeams, teamByAbbr } from '../league';
import { putGames, type Matchup } from '../mySchedule';
import { addDays, type Game } from '../schedule';
import TeamSelect from './TeamSelect';
import { t } from '../i18n';

/** At home or away, and against whom. */
export default function MatchupPick({ franchise, rival, away, onChange }: { franchise: Franchise; /** Abbreviation, '' for none yet */ rival: string; away: boolean; onChange: (x: Matchup) => void }) {
  return (
    <span className="mpick">
      <button type="button" onClick={() => onChange({ rival, away: !away })} aria-label={away ? t('Fuera: cambiar a casa') : t('En casa: cambiar a fuera')} title={away ? t('Fuera') : t('En casa')}>{away ? '@' : 'vs'}</button>
      <TeamSelect teams={rivalTeams(franchise)} value={teamByAbbr(franchise, rival)?.name ?? ''} placeholder={t('Rival…')}
        onChange={(name) => onChange({ rival: rivalTeams(franchise).find((x) => x.name === name)?.abbr ?? '', away })} />
    </span>
  );
}

/** Adds, changes or removes the games of a day by hand, from the second season on. A whole series goes in at once. */
export function DayGame({ franchise, date, games, onChange }: { franchise: Franchise; date: string; games: Game[]; onChange: (f: Franchise) => void }) {
  const [open, setOpen] = useState(false);
  const game = games[0];
  const [pick, setPick] = useState<Matchup>({ rival: game?.rival ?? '', away: game?.away ?? false });
  const [days, setDays] = useState(1);
  const [twice, setTwice] = useState(games.length > 1);
  const save = (x: Matchup | null) => {
    onChange(putGames(franchise, Object.fromEntries(Array.from({ length: x ? days : 1 }, (_, i) => [addDays(date, i), x && { ...x, twice: twice && i === 0 }]))));
    setOpen(false);
    setDays(1);
  };
  if (!open) return <button className="dp-add" onClick={() => setOpen(true)}>{game ? t('Cambiar o quitar el partido') : `+ ${t('Añadir partido este día')}`}</button>;
  return (
    <div className="dp-form">
      <MatchupPick franchise={franchise} {...pick} onChange={setPick} />
      {!game && (
        <select className="dp-days" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label={t('Días seguidos contra ese rival')}>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n === 1 ? t('Solo este día') : t('{n} días seguidos', { n })}</option>)}
        </select>
      )}
      <label className="dp-twice"><input type="checkbox" checked={twice} onChange={(e) => setTwice(e.target.checked)} />{t('Doble jornada')}</label>
      <button className="primary" disabled={!pick.rival} onClick={() => save(pick)}>{t('Guardar')}</button>
      {game && <button onClick={() => save(null)}>{t('Quitar')}</button>}
      <button onClick={() => setOpen(false)}>{t('Cancelar')}</button>
    </div>
  );
}
