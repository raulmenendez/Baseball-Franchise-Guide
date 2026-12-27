import { Camera, Check, ChevronDown, ClipboardList, Database, FolderOpen, Menu as MenuIcon, Plus, Settings, SlidersHorizontal, Trash2, Trophy } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Franchise } from '../types';
import { byDivision, myTeam, nickname, switchTeam, teamsOf } from '../league';
import { APP_VERSION } from '../pwaUpdate';
import { wlo } from '../newsWords';
import { t } from '../i18n';
import { Ic } from './Icon';
import { isFirstSeason } from '../season';
import { badgeLabel, type NavBadges } from '../badges';
import { BackupButtons, BackupNote } from './Backup';
import Badge from './Badge';
import Overlay, { CloseButton, useEscape } from './Overlay';
import { CloudSyncPanel } from './CloudSync';
import Preferences from './Preferences';
import SaveInfo from './SaveInfo';
import { AppNotice } from './Sources';
import InstallButton from './InstallButton';
import TeamBadge from './TeamBadge';
import { useLeagueLogo } from '../leagueLogo';
import '../leagueSwitch.css';
import { TeamCrest, useHeroInView } from './TeamHero';
import type { TeamLine } from '../teamLine';

export type Tab = 'agenda' | 'trades' | 'signings' | 'retirements' | 'roster' | 'freeAgents' | 'draft' | 'photo' | 'data' | 'setup' | 'gameday' | /** The real league */ 'standings' | /** Yours, on a wide screen */ 'league' | 'log';

export interface Section {
  id: Tab;
  /** Full name, and the one for the bottom bar and narrow PCs */
  label: () => string;
  short: () => string;
}

interface Props {
  franchise: Franchise;
  onChange: (f: Franchise) => void;
  /** Every save on this device, for the season pill */
  saves: Franchise[];
  onOpenSave: (id: string) => void;
  /** Start screen, to begin another save */
  onBack: () => void;
  onDelete: () => void;
  wide: boolean;
  tab: Tab;
  go: (x: Tab) => void;
  sections: Section[];
  badges: NavBadges;
  /** PC: how close your league is to the real one, beside the season pill, and what is missing, over the agenda */
  strip: ReactNode;
  stripSide: ReactNode;
  /** PC: the band of your team, on the first screen */
  hero: ReactNode;
  line: TeamLine;
  savesOpen: boolean;
  onSavesOpen: (open: boolean) => void;
}

const nameOf = (f: Franchise) => { const tm = myTeam(f); return tm ? nickname(tm) : f.team; };

/**
 * Phone: menu, your team (it opens your saves) and the cup (standings). Tablet: the same plus the settings
 * icon. PC: your team, sections and settings, and a strip under it with how close your league is to the real one.
 * While the big header of the first screen is in view, which already says the team, the bar only has the season
 * (phones) or the name of the app (PC).
 */
export default function Header({ franchise, onChange, saves, onOpenSave, onBack, onDelete, wide, tab, go, sections, badges, strip, stripSide, hero, line, savesOpen, onSavesOpen }: Props) {
  const [drawer, setDrawer] = useState(false);
  const [settings, setSettings] = useState(false);
  const [sheet, setSheet] = useState<'team' | null>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (wide) setDrawer(false); }, [wide]);
  useEscape(settings, () => setSettings(false));
  useEffect(() => {
    if (!settings) return;
    const onDown = (e: PointerEvent) => { if (!settingsRef.current?.contains(e.target as Node)) setSettings(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [settings]);

  // From the second season on there is no real league to follow.
  const later = !isFirstSeason(franchise);
  const leagueLogo = useLeagueLogo();
  const cupLabel = badges.standings ? `${t('Liga real')}, ${badgeLabel(badges.standings)}` : t('Liga real');
  const close = () => { setDrawer(false); setSettings(false); };
  const item = (id: Tab, icon: typeof Trophy, label: string, logo?: string | null) => (
    <button key={id} className={`mn-item ${tab === id ? 'on' : ''}`} aria-current={tab === id ? 'page' : undefined} onClick={() => { close(); go(id); }}>
      {logo ? <img className="lgs-item" src={logo} alt="" /> : <Ic as={icon} />}{label}
    </button>
  );
  const pages = (
    <>
      {item('log', ClipboardList, t('Registro de movimientos'))}
      {item('photo', Camera, t('Leer fotos'))}
      {item('setup', SlidersHorizontal, t('Configurar el juego'))}
      {item('data', Database, t('Datos y liga'))}
    </>
  );
  const prefs = (
    <>
      <button className="mn-team" onClick={() => { close(); setSheet('team'); }}>
        <span>{t('Tu equipo')}</span>
        <TeamBadge team={myTeam(franchise)} size="sm" />
        <b>{nameOf(franchise)}</b>
      </button>
      <Preferences />
      <InstallButton />
      <CloudSyncPanel />
      <Backup franchise={franchise} onChange={onChange} onDelete={onDelete} onDone={close} />
    </>
  );

  const over = useHeroInView();
  const me = myTeam(franchise);
  const season = String(franchise.season);
  const savesLabel = { onClick: () => onSavesOpen(true), 'aria-haspopup': 'dialog' as const, 'aria-label': t('Cambiar de partida ({team} · {season})', { team: nameOf(franchise), season }) };
  const team = over
    ? <div className="tb-center"><button className="tb-season" {...savesLabel}>{season}<ChevronDown size={16} aria-hidden /></button></div>
    : (
      <button className="tb-team" {...savesLabel}>
        {me && <TeamCrest team={me} />}
        <span><b>{nameOf(franchise)}</b><small>{season}{line.record && ` · ${wlo(line.record)}`}<ChevronDown size={14} aria-hidden /></small></span>
      </button>
    );

  return (
    <>
      <header className={`topbar ${over ? 'over-hero' : ''}`}>
        <span className="slab" aria-hidden />
        <div className="topbar-in">
          {!wide && (
            <button className="tb-round" onClick={() => setDrawer(true)} aria-haspopup="dialog" aria-expanded={drawer} aria-label={t('Abrir menú')}><MenuIcon size={22} aria-hidden /></button>
          )}
          {wide && over ? (
            <button className="tb-brand" onClick={() => go('trades')}>
              <small>Franchise Guide</small>
              <b>Baseball</b>
            </button>
          ) : team}
          {wide && (
            <nav className="topnav" aria-label={t('Secciones')}>
              {sections.map((x) => {
                const on = tab === x.id;
                return (
                  <button key={x.id} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} onClick={() => go(x.id)}>
                    {x.id === 'standings' && leagueLogo && <img className="lgs-item" src={leagueLogo} alt="" />}<span className="nl-short">{x.short()}</span><span className="nl-full">{x.label()}</span><Badge badge={badges[x.id]} />
                  </button>
                );
              })}
            </nav>
          )}
          <div className="tb-settings" ref={settingsRef}>
            <button className={`tb-round ${tab === 'log' || tab === 'photo' || tab === 'setup' || tab === 'data' ? 'on' : ''}`} onClick={() => setSettings(!settings)} aria-expanded={settings} aria-label={t('Ajustes')} title={t('Ajustes')}><Settings size={22} aria-hidden /></button>
            {settings && (
              <div className="tb-drop">
                <nav aria-label={t('Ajustes')}>
                  {pages}
                  {wide && <button className="mn-item" onClick={() => { close(); onSavesOpen(true); }}><Ic as={FolderOpen} />{t('Tus partidas')}</button>}
                </nav>
                <div className="mn-prefs">{prefs}</div>
              </div>
            )}
          </div>
          {!wide && !later && (
            <button className={`tb-round ${leagueLogo ? 'has-lgs-cup' : ''} ${tab === 'standings' ? 'on' : ''}`} onClick={() => go('standings')} aria-current={tab === 'standings' ? 'page' : undefined} aria-label={cupLabel} title={cupLabel}>{leagueLogo ? <img className="lgs-cup" src={leagueLogo} alt="" /> : <Trophy size={20} aria-hidden />}<Badge badge={badges.standings} /></button>
          )}
        </div>
      </header>
      {hero}
      {wide && (
        <div className="strip">
          <div className="strip-in">
            <div className="strip-main">{strip}</div>
            <div className="strip-side">{stripSide}</div>
          </div>
        </div>
      )}

      {drawer && (
        <Overlay className="drawer" label={t('Menú')} onClose={() => setDrawer(false)}>
          <div className="mn-head"><h2>{t('Menú')}</h2><CloseButton onClick={() => setDrawer(false)} /></div>
          <nav aria-label={t('Menú')}>{!later && item('standings', Trophy, t('Liga real'), leagueLogo)}{pages}</nav>
          {/* Phones only: from 640px these are behind the settings icon of the header */}
          <div className="mn-prefs phoneonly">{prefs}</div>
        </Overlay>
      )}
      {savesOpen && (
        <Overlay className="sheet" label={t('Tus partidas')} onClose={() => onSavesOpen(false)}>
          <div className="mn-head"><h2>{t('Tus partidas')}</h2><CloseButton onClick={() => onSavesOpen(false)} /></div>
          <div className="saves">
            {saves.map((f) => (
              <button key={f.id} className="save" aria-current={f.id === franchise.id} style={{ borderLeftColor: myTeam(f)?.color }} onClick={() => { onSavesOpen(false); if (f.id !== franchise.id) onOpenSave(f.id); }}>
                <TeamBadge team={myTeam(f)} />
                <SaveInfo save={f} />
                {f.id === franchise.id && <span className="go"><Check size={20} aria-hidden /></span>}
              </button>
            ))}
          </div>
          <button className="mn-new" onClick={onBack}><Ic as={Plus} />{t('Empezar otra partida')}</button>
        </Overlay>
      )}
      {sheet === 'team' && (
        <Overlay className="sheet" label={t('¿Con qué equipo juegas?')} onClose={() => setSheet(null)}>
          <div className="mn-head"><h2>{t('¿Con qué equipo juegas?')}</h2><CloseButton onClick={() => setSheet(null)} /></div>
          <p className="muted">{t('Cambia el equipo que llevas en esta partida: la app toma sus colores, su calendario y su plantilla. Los jugadores de tu equipo actual se quedan en él.')}</p>
          {byDivision(teamsOf(franchise)).map((l) => (
            <div key={l.league}>
              <h3 className="leaguetitle">{t(l.league)}</h3>
              {l.divisions.map((d) => (
                <div key={d.division}>
                  <h4 className="divtitle">{t(d.division)}</h4>
                  <div className="teamgrid">
                    {d.teams.map((tm) => (
                      <button key={tm.id} className={`teampick ${tm.id === franchise.myTeamId ? 'on' : ''}`} aria-pressed={tm.id === franchise.myTeamId} onClick={() => { setSheet(null); onChange(switchTeam(franchise, tm)); }}>
                        <TeamBadge team={tm} />
                        <span><small>{tm.city}</small><strong>{nickname(tm)}</strong></span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </Overlay>
      )}
    </>
  );
}

/** Copy of the save to a file and back, and deleting it. */
function Backup({ franchise, onChange, onDelete, onDone }: { franchise: Franchise; onChange: (f: Franchise) => void; onDelete: () => void; onDone: () => void }) {
  return (
    <div className="mn-backup">
      <BackupNote />
      <BackupButtons franchise={franchise} onChange={onChange} onDone={onDone} />
      <button className="danger" onClick={onDelete}><Ic as={Trash2} />{t('Borrar franquicia')}</button>
      <p className="muted">{t('Versión')} {APP_VERSION}</p>
      <AppNotice onOpen={onDone} />
    </div>
  );
}
