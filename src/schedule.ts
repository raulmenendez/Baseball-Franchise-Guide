import { getLang, t } from './i18n';

/** Real 2026 schedule (first season of the franchise plays it exactly) and helpers around it. */

export interface Game {
  date: string; // YYYY-MM-DD
  rival: string; // abbreviation
  away: boolean;
  runs: number | null; // real result, your team
  rivalRuns: number | null;
  n: number; // game number (doubleheaders)
}

export type Schedule = Record<string, Game[]>;

let cache: Promise<Schedule> | null = null;

/** Loaded on demand so the 140 KB file isn't part of the first download. Only the first season has one: later ones are made up by the game (src/mySchedule.ts). */
export function loadSchedule(): Promise<Schedule> {
  cache ??= import('./data/schedule-2026.json').then((m) => {
    const raw = (m.default ?? m) as unknown as { teams: Record<string, [string, string, number, number | null, number | null, number][]> };
    const out: Schedule = {};
    for (const [team, list] of Object.entries(raw.teams))
      out[team] = list.map(([date, rival, away, runs, rivalRuns, n]) => ({ date, rival, away: away === 1, runs, rivalRuns, n }));
    return out;
  });
  return cache;
}

export const gameKey = (g: Game) => `${g.date}-${g.rival}-${g.n}`;

export const SEASON = 2026;
export const GAMES = 162;
export const OPENING_DAY = '2026-03-25';
export const SEASON_END = '2026-09-27';

/** Key dates of the 2026 season (sources: MLB schedule release and announcements). */
export const KEY_DATES = [
  { date: '2026-03-25', label: 'Inicio', long: 'Arranca la temporada', tip: 'Revisa tu plantilla y los huecos de tu equipo antes del primer partido.' },
  { date: '2026-07-11', label: 'Draft', long: 'Draft (11–12 jul)', tip: 'Repasa tus prospectos y las posiciones que necesitarás en 2–3 años.' },
  { date: '2026-07-14', label: 'All-Star', long: 'Partido de las Estrellas', tip: 'Buen momento para valorar si compras o vendes antes del cierre de traspasos.' },
  { date: '2026-08-03', label: 'Traspasos', long: 'Cierre de traspasos', tip: 'Último día para traspasos: evalúa las ofertas en Traspasos.' },
  { date: '2026-09-27', label: 'Fin', long: 'Fin de la temporada regular', tip: 'Prepara los contratos que acaban y la agencia libre.' },
  { date: '2026-09-29', label: 'Playoffs', long: 'Empiezan los playoffs', tip: '' },
] as const;
export type KeyDate = Omit<(typeof KEY_DATES)[number], 'date'> & { date: string };

/** Key dates of a season of the save. After the first one they are approximate: the same weekday closest to the 2026 date. */
export function keyDates(season: number): readonly KeyDate[] {
  if (season === SEASON) return KEY_DATES;
  return KEY_DATES.map((k) => {
    const same = `${season}${k.date.slice(4)}`;
    const off = (new Date(same + 'T12:00:00').getDay() - new Date(k.date + 'T12:00:00').getDay() + 7) % 7;
    return { ...k, date: addDays(same, off > 3 ? 7 - off : -off) };
  });
}

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const MONTHS = { es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };
const MONTHS_LONG = {
  es: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const WEEKDAYS = { es: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] };
export const monthName = (m: number) => MONTHS_LONG[getLang()][m - 1];
/** "12 jul" / "Jul 12" */
export const shortDate = (iso: string) => {
  const d = Number(iso.slice(8, 10)), m = MONTHS[getLang()][Number(iso.slice(5, 7)) - 1];
  return getLang() === 'en' ? `${m} ${d}` : `${d} ${m}`;
};
export const monthShort = (iso: string) => MONTHS[getLang()][Number(iso.slice(5, 7)) - 1];
export const weekday = (iso: string) => WEEKDAYS[getLang()][new Date(iso + 'T12:00:00').getDay()];
/** Narrow weekday, for a week in one line: "L", "M"… */
export const weekdayInitial = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString(getLang() === 'en' ? 'en-US' : 'es-ES', { weekday: 'narrow' });
export const longDate = (iso: string) =>
  new Date(iso + 'T12:00:00').toLocaleDateString(getLang() === 'en' ? 'en-US' : 'es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
/** Text of a key date in the current language. */
export const keyText = (k: KeyDate) => ({ label: t(k.label), long: t(k.long), tip: k.tip ? t(k.tip) : '' });

/** Wins and losses from a list of games, using real results or your save's results. */
export function record(games: Game[], pick: (g: Game) => [number, number] | null) {
  let w = 0, l = 0;
  for (const g of games) {
    const r = pick(g);
    if (!r) continue;
    if (r[0] > r[1]) w++; else if (r[0] < r[1]) l++;
  }
  return { w, l };
}

export const realResult = (g: Game): [number, number] | null => (g.runs == null || g.rivalRuns == null ? null : [g.runs, g.rivalRuns]);

/** Real standings of a group of teams up to (not including) a date. */
export function standings(s: Schedule, abbrs: string[], before: string) {
  return abbrs
    .map((a) => {
      const games = (s[a] ?? []).filter((g) => g.date < before);
      const { w, l } = record(games, realResult);
      return { abbr: a, w, l, pct: w + l ? w / (w + l) : 0 };
    })
    .sort((x, y) => y.pct - x.pct || y.w - x.w)
    .map((r, i, arr) => ({ ...r, gb: i === 0 ? 0 : ((arr[0].w - r.w) + (r.l - arr[0].l)) / 2 }));
}
