import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { COLUMNS, inningsOf } from '../boxScore';
import { t } from '../i18n';
import { nickname, type LeagueTeam } from '../league';
import type { BoxBatter, BoxPitcher, GameBox } from '../types';

const EXTRAS = [['hr', 'HR'], ['d3', '3B'], ['d2', '2B'], ['sb', 'SB']] as const;
const batterRow = (b: BoxBatter) => ({ name: b.name, tag: b.pos, more: EXTRAS.flatMap(([k, label]) => (b[k] ? [`${label}${b[k]! > 1 ? ` ×${b[k]}` : ''}`] : [])).join(', '), values: [b.ab, b.r, b.h, b.rbi, b.bb, b.so] });
const pitcherRow = (p: BoxPitcher) => ({ name: p.name, tag: p.dec, more: '', values: [p.outs, p.h, p.r, p.er, p.bb, p.so] });

function Table({ kind, rows }: { kind: 'bat' | 'pitch'; rows: ReturnType<typeof batterRow>[] }) {
  const show = (n: number, c: number) => (kind === 'pitch' && c === 0 ? inningsOf(n) : n);
  return (
    <table className="bx">
      <thead><tr><th scope="col">{kind === 'bat' ? t('Bateadores') : t('Lanzadores')}</th>{COLUMNS[kind].map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <th scope="row">{r.name}{r.tag && <small> {r.tag}</small>}{r.more && <em>{r.more}</em>}</th>
            {r.values.map((n, c) => <td key={c} className={n ? '' : 'zero'}>{show(n, c)}</td>)}
          </tr>
        ))}
      </tbody>
      <tfoot><tr><th scope="row">{t('Total')}</th>{COLUMNS[kind].map((k, c) => <td key={k}>{show(rows.reduce((n, r) => n + r.values[c], 0), c)}</td>)}</tr></tfoot>
    </table>
  );
}

/** Batters and pitchers of a game of yours, as read from its «Box Score». */
export default function BoxScore({ box, me, rival, rivalName, onDelete }: { box: GameBox; me: LeagueTeam; rival?: LeagueTeam; rivalName: string; onDelete: () => void }) {
  const [side, setSide] = useState<'mine' | 'theirs'>(box.mine ? 'mine' : 'theirs');
  const team = box[side];
  return (
    <section className="card">
      <div className="sectionhead">
        <h3 className="sectiontitle">{t('Box score')}</h3>
        <button type="button" className="bx-del" onClick={onDelete} aria-label={t('Borrar el box score')} title={t('Borrar el box score')}><Trash2 size={18} aria-hidden /></button>
      </div>
      <div className="segmented small bx-seg" role="tablist">
        <button className={side === 'mine' ? 'on' : ''} onClick={() => setSide('mine')} role="tab" aria-selected={side === 'mine'}>{nickname(me)}</button>
        <button className={side === 'theirs' ? 'on' : ''} onClick={() => setSide('theirs')} role="tab" aria-selected={side === 'theirs'}>{rival ? nickname(rival) : rivalName}</button>
      </div>
      {team?.bat && <Table kind="bat" rows={team.bat.map(batterRow)} />}
      {team?.pitch && <Table kind="pitch" rows={team.pitch.map(pitcherRow)} />}
      {!(team?.bat && team.pitch) && <p className="small-print muted">{!team ? t('Falta la foto de este equipo: en el juego, cámbialo con LB o RB.') : team.bat ? t('Faltan los lanzadores: en el juego, baja en la misma pantalla y haz otra foto.') : t('Faltan los bateadores: en el juego, sube en la misma pantalla y haz otra foto.')}</p>}
    </section>
  );
}
