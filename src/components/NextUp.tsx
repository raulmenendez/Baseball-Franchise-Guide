import { useEffect, useState } from 'react';
import type { Franchise } from '../types';
import { myTeam, nickname, teamByAbbr } from '../league';
import { OPENING_DAY, loadSchedule, shortDate, weekday, type Schedule } from '../schedule';
import { t } from '../i18n';

/** Phones and tablets: the next game of your save, docked above the bottom bar outside the agenda. */
export default function NextUp({ franchise, onOpen }: { franchise: Franchise; onOpen: () => void }) {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  useEffect(() => { loadSchedule().then(setSchedule); }, []);
  const me = myTeam(franchise);
  if (!schedule || !me) return null;
  const day = franchise.currentDate ?? OPENING_DAY;
  const next = (schedule[me.abbr] ?? []).find((g) => g.date >= day);
  if (!next) return null;
  const rival = teamByAbbr(franchise, next.rival);
  return (
    <button className="nextup" onClick={onOpen}>
      <span className="nu-when">{next.date === day ? t('HOY') : `${weekday(next.date)} ${shortDate(next.date)}`}</span>
      <span className="nu-chip" style={{ background: rival?.color, boxShadow: `inset 0 -3px 0 ${rival?.color2}` }}>{next.rival}</span>
      <span className="nu-text">{next.away ? '@' : 'vs'} <b>{rival ? nickname(rival) : next.rival}</b> · {next.away ? t('Fuera') : t('En casa')}</span>
      <span className="nu-go">{t('Agenda')} ›</span>
    </button>
  );
}
