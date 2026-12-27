import { useState } from 'react';
import { COLUMNS, clashes, gamesFor, runsIn, wrongColumns, type BoxSheet } from '../boxScore';
import { t } from '../i18n';
import { nickname, teamByAbbr, teamsOf } from '../league';
import { gameKey, shortDate, weekday, type Game } from '../schedule';
import type { Franchise } from '../types';

/** The tables of one game read from «Box Score»: which game it is and what does not add up. */
export default function BoxReview({ franchise, games, sheets, me, picked, onPick, onSheet }: {
  franchise: Franchise; games: Game[]; sheets: BoxSheet[]; me?: string; /** Key of the game */ picked: string; onPick: (key: string) => void; onSheet: (old: BoxSheet, now: BoxSheet) => void;
}) {
  const { list } = gamesFor(sheets, games, franchise, me);
  const mine = sheets.some((s) => s.team === me) || sheets.some((s) => !s.team);
  const result = franchise.results?.[picked];
  const [a, b] = runsIn(sheets, me);
  const differs = result && a !== undefined && b !== undefined && (result[0] !== a || result[1] !== b);
  const teamName = (abbr: string) => { const x = teamByAbbr(franchise, abbr); return x ? nickname(x) : abbr; };
  return (
    <div className="sy-box">
      <label className="sy-day">{t('Partido')}
        <select value={picked} onChange={(e) => onPick(e.target.value)}>
          <option value="">{t('Elige el partido')}</option>
          {list.map((g) => <option key={gameKey(g)} value={gameKey(g)}>{`${weekday(g.date)} ${shortDate(g.date)} ${g.away ? '@' : 'vs'} ${g.rival}${g.n > 1 ? ' (2)' : ''}`}</option>)}
        </select>
      </label>
      {!mine && list.length === 0 && <p className="sy-hint">{t('Este box score no es de un partido de tu equipo.')}</p>}
      {differs && <p className="sy-hint">{t('Tienes apuntado {x}, pero en la foto sale {y}. Mira si es ese partido.', { x: result.join('-'), y: `${a}-${b}` })}</p>}
      {clashes(sheets).map(({ bat, pitch, what }) => (
        <p key={bat.id} className="sy-hint">{t('Los bateadores de los {a} y los lanzadores de los {b} no coinciden en {what}. Compáralo con la foto.', { a: teamName(bat.team), b: teamName(pitch.team), what: what.join(', ') })}</p>
      ))}
      {sheets.map((s) => <Sheet key={s.id} franchise={franchise} sheet={s} onChange={(now) => onSheet(s, now)} />)}
    </div>
  );
}

function Sheet({ franchise, sheet: s, onChange }: { franchise: Franchise; sheet: BoxSheet; onChange: (s: BoxSheet) => void }) {
  const wrong = wrongColumns(s);
  const [open, setOpen] = useState(false);
  const team = teamByAbbr(franchise, s.team);
  const shown = open || wrong.length > 0 || !s.team;
  const heads = COLUMNS[s.kind];
  const n = s.rows.length;
  const set = (i: number, p: Partial<BoxSheet['rows'][number]>) => onChange({ ...s, rows: s.rows.map((r, k) => (k === i ? { ...r, ...p } : r)) });
  // In a column that does not add up: the numbers in doubt or, without any, all of them.
  const marked = (i: number, c: number) => wrong.includes(c) && (!s.rows[i].values[c] || s.rows[i].doubt[c] || !s.rows.some((r) => r.doubt[c] || !r.values[c]));
  return (
    <div className="sy-sheet">
      <div className="sy-boxhead">
        {team ? <b>{nickname(team)}</b> : (
          <select value="" onChange={(e) => onChange({ ...s, team: e.target.value })} aria-label={t('Equipo')}>
            <option value="">{t('¿Qué equipo es?')}</option>
            {[...teamsOf(franchise)].sort((x, y) => nickname(x).localeCompare(nickname(y))).map((x) => <option key={x.abbr} value={x.abbr}>{nickname(x)}</option>)}
          </select>
        )}
        <span>{s.kind === 'bat' ? (n === 1 ? t('1 bateador') : t('{n} bateadores', { n })) : n === 1 ? t('1 lanzador') : t('{n} lanzadores', { n })}</span>
        {!wrong.length && !!s.team && <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? t('Ocultar') : t('Ver los números')}</button>}
      </div>
      {wrong.length > 0 && <p className="sy-boxwarn">{t('No suma bien: {cols}. Corrige lo que esté en naranja; hasta entonces esta tabla no se guarda.', { cols: wrong.map((c) => heads[c]).join(', ') })}</p>}
      {shown && (
        <table className="bx bx-edit">
          <thead><tr><th scope="col">{t('Jugador')}</th>{heads.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>
            {s.rows.map((r, i) => (
              <tr key={i}>
                <th scope="row"><input type="text" value={r.name} onChange={(e) => set(i, { name: e.target.value })} aria-label={t('Jugador')} /></th>
                {r.values.map((v, c) => (
                  <td key={c} className={marked(i, c) ? 'check' : ''}>
                    <input type="text" inputMode={s.kind === 'pitch' && c === 0 ? 'decimal' : 'numeric'} value={v} aria-label={`${heads[c]}, ${r.name}`}
                      onChange={(e) => set(i, { values: r.values.map((x, k) => (k === c ? e.target.value.trim().replace(',', '.') : x)) })} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot><tr><th scope="row">{t('Total')}</th>{s.totals.map((v, c) => (
            <td key={c} className={wrong.includes(c) ? 'check' : ''}><input type="text" inputMode="decimal" value={v} aria-label={`${heads[c]}, ${t('Total')}`} onChange={(e) => onChange({ ...s, totals: s.totals.map((x, k) => (k === c ? e.target.value.trim().replace(',', '.') : x)) })} /></td>
          ))}</tr></tfoot>
        </table>
      )}
    </div>
  );
}
