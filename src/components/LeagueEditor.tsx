import { ImagePlus, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Franchise } from '../types';
import { defaultTeams, switchTeam, teamsOf, type LeagueTeam } from '../league';
import { blobToLogos, removeLogo, saveLogos, useLogos } from '../logos';
import { t } from '../i18n';
import { Ic } from './Icon';
import TeamBadge from './TeamBadge';
import TeamSelect from './TeamSelect';

/** Your team, and the name and crest of each one. Player assignments follow a rename. */
export default function LeagueEditor({ franchise, onChange }: { franchise: Franchise; onChange: (f: Franchise) => void }) {
  const teams = teamsOf(franchise);
  const [picked, setPicked] = useState<string | null>(null);

  const rename = (tm: LeagueTeam, name: string) => {
    const clean = name.trim();
    if (!clean || clean === tm.name || teams.some((x) => x.id !== tm.id && x.name === clean)) return;
    onChange({
      ...franchise,
      teams: teams.map((x) => (x.id === tm.id ? { ...x, name: clean } : x)),
      team: franchise.myTeamId === tm.id ? clean : franchise.team,
      players: franchise.players.map((p) => (p.team === tm.name ? { ...p, team: clean } : p)),
    });
  };

  const reset = () => {
    const defs = new Map(defaultTeams().map((x) => [x.id, x.name]));
    const colors = new Map(defaultTeams().map((x) => [x.id, x]));
    const renamed = new Map(teams.map((x) => [x.name, defs.get(x.id) ?? x.name]));
    onChange({
      ...franchise,
      teams: teams.map((x) => ({ ...x, name: defs.get(x.id) ?? x.name, color: colors.get(x.id)?.color ?? x.color, color2: colors.get(x.id)?.color2 ?? x.color2 })),
      team: franchise.myTeamId ? defs.get(franchise.myTeamId) ?? franchise.team : franchise.team,
      players: franchise.players.map((p) => (p.team && renamed.has(p.team) ? { ...p, team: renamed.get(p.team) } : p)),
    });
  };

  const shown = [...teams].sort((a, b) => a.name.localeCompare(b.name));
  const open = teams.find((x) => x.id === picked);
  const original = new Map(defaultTeams().map((x) => [x.id, x.name]));
  const renamed = teams.some((x) => original.has(x.id) && original.get(x.id) !== x.name);

  return (
    <>
      <label className="dt-mine">
        <span>{t('Tu equipo')}</span>
        <TeamSelect teams={teams} value={teams.find((x) => x.id === franchise.myTeamId)?.name ?? ''} onChange={(name) => { const tm = teams.find((x) => x.name === name); if (tm) onChange(switchTeam(franchise, tm)); }} />
      </label>
      <p className="muted">{t('Toca un equipo para cambiar su escudo o su nombre.')}</p>
      <ul className="dt-teams">
        {shown.map((tm) => (
          <li key={tm.id}>
            <button className={tm.id === picked ? 'on' : ''} aria-pressed={tm.id === picked} aria-label={tm.name} title={tm.name} onClick={() => setPicked(tm.id === picked ? null : tm.id)}>
              <TeamBadge team={tm} size="sm" />
              <small>{tm.abbr}</small>
            </button>
          </li>
        ))}
      </ul>
      {open && <TeamEditor key={open.id} team={open} onRename={(name) => rename(open, name)} />}
      {renamed && <button onClick={reset}>{t('Restaurar nombres originales')}</button>}
    </>
  );
}

/** Name and crest of one team. The crest is stored only on this device. */
function TeamEditor({ team, onRename }: { team: LeagueTeam; onRename: (name: string) => void }) {
  const custom = !!useLogos()[team.abbr];
  const [name, setName] = useState(team.name);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  // On a phone it opens below the grid, out of sight.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, []);
  // A name that is empty or taken is not saved: the field goes back to the one in use.
  useEffect(() => setName(team.name), [team.name]);

  const onFile = async (file?: File) => {
    if (!file) return;
    setError('');
    try {
      const { small, big } = await blobToLogos(file);
      if (!(await saveLogos({ [team.abbr]: small }, { [team.abbr]: big }))) setError(t('Este navegador no pudo guardar las imágenes.'));
    } catch {
      setError(t('No he podido abrir esa imagen.'));
    }
  };

  return (
    <div className="dt-edit" ref={box}>
      <label>
        <span>{t('Nombre de {abbr}', { abbr: team.abbr })}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { setName(team.name); onRename(name); }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      </label>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="row">
        <button onClick={() => input.current?.click()}><Ic as={ImagePlus} />{custom ? t('Cambiar la imagen del escudo') : t('Usar mi propia imagen de escudo')}</button>
        {custom && <button onClick={() => void removeLogo(team.abbr)}><Ic as={RotateCcw} />{t('Volver a los colores del equipo')}</button>}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
