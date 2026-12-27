import type { CSSProperties } from 'react';
import { inkOn, isHex } from './SeasonMonth';
import '../nextSeries.css';

export interface SeriesDay {
  /** Date of the day, as the key */
  date: string;
  /** Narrow weekday: "L" */
  initial: string;
  /** Read aloud and shown on hover: "lun 30 mar" */
  label: string;
  /** Games that day: two in a doubleheader */
  games: number;
}

export interface NextSeriesProps {
  abbr: string;
  /** Short name of the rival */
  name: string;
  color?: string;
  color2?: string;
  /** Logo the player imported; without it, the abbreviation */
  logo?: string;
  away: boolean;
  /** Second line: where it is played and how many games */
  note: string;
  days: SeriesDay[];
}

/** One of your next series: the rival in its colours and, below, a box for each day you play it. */
export default function NextSeries({ abbr, name, color, color2, logo, away, note, days }: NextSeriesProps) {
  const c = isHex(color) ? color : '#334155';
  return (
    <div className="sx" style={{ '--c1': c, '--c2': isHex(color2) ? color2 : '#64748b', '--on': inkOn(c) } as CSSProperties}>
      <span className="sx-art">{logo ? <img src={logo} alt="" draggable={false} /> : <i aria-hidden>{abbr}</i>}</span>
      <span className="sx-who"><b>{away && '@ '}{name}</b><small>{note}</small></span>
      <span className="sx-days">
        {days.map((d) => (
          <span key={d.date} title={d.label}>
            <i aria-hidden>{d.initial}</i><b aria-hidden>{Number(d.date.slice(8))}</b>{d.games > 1 && <em aria-hidden>×{d.games}</em>}
            <span className="sr-only">{d.label}{d.games > 1 && ` ×${d.games}`}</span>
          </span>
        ))}
      </span>
    </div>
  );
}
