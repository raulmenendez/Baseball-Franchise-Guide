import { Camera, Check, ChevronDown, ClipboardList, Database, Download, FolderOpen, Menu as MenuIcon, Plus, Settings, SlidersHorizontal, Trash2, Trophy, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Franchise } from '../types';
import { byDivision, myTeam, nickname, switchTeam, teamsOf } from '../league';
import { downloadJson } from '../storage';
import { APP_VERSION } from '../pwaUpdate';
import { t } from '../i18n';
import { Ic } from './Icon';
import { badgeLabel, type NavBadges } from '../badges';
import { notify } from '../notices';
import Badge from './Badge';
import { CloudSyncPanel } from './CloudSync';
import { useCloudSync } from '../cloud/sync';
import Preferences from './Preferences';
import SaveInfo from './SaveInfo';
import TeamBadge from './TeamBadge';

export type Tab = 'agenda' | 'trades' | 'signings' | 'summary' | 'roster' | 'stars' | 'freeAgents' | 'draft' | 'photo' | 'data' | 'setup' | 'gameday' | 'standings' | 'log';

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
}

const nameOf = (f: Franchise) => { const tm = myTeam(f); return tm ? nickname(tm) : f.team; };

/**
 * Header like the basketball app's. Phone: menu, season pill and the cup (standings).
 * Tablet: the same plus the brand and the settings icon. PC: brand, sections and settings.
 */
export default function Header({ franchise, onChange, saves, onOpenSave, onBack, onDelete, wide, tab, go, sections, badges }: Props) {
  const [drawer, setDrawer] = useState(false);
  const [settings, setSettings] = useState(false);
  const [sheet, setSheet] = useState<'saves' | 'team' | null>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (wide) setDrawer(false); }, [wide]);
  useEscape(settings, () => setSettings(false));
  useEffect(() => {
    if (!settings) return;
    const onDown = (e: PointerEvent) => { if (!settingsRef.current?.contains(e.target as Node)) setSettings(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [settings]);

  const cupLabel = badges.standings ? `${t('Clasificación')}, ${badgeLabel(badges.standings)}` : t('Clasificación');
  const close = () => { setDrawer(false); setSettings(false); };
  const item = (id: Tab, icon: typeof Trophy, label: string) => (
    <button key={id} className={`mn-item ${tab === id ? 'on' : ''}`} aria-current={tab === id ? 'page' : undefined} onClick={() => { close(); go(id); }}>
      <Ic as={icon} />{label}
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
      <CloudSyncPanel />
      <Backup franchise={franchise} onChange={onChange} onDelete={onDelete} onDone={close} />
    </>
  );

  return (
    <>
      <header className="topbar">
        <div className="topbar-in">
          {!wide && (
            <button className="tb-round" onClick={() => setDrawer(true)} aria-haspopup="dialog" aria-expanded={drawer} aria-label={t('Abrir menú')}><MenuIcon size={22} aria-hidden /></button>
          )}
          <button className="tb-brand" onClick={() => go(wide ? 'trades' : 'agenda')}>
            <small>Franchise Guide</small>
            <b>{wide ? <>{nameOf(franchise)} <span>{franchise.season}</span></> : 'Baseball'}</b>
          </button>
          {!wide && (
            <div className="tb-center">
              <button className="tb-pill" onClick={() => setSheet('saves')} aria-haspopup="dialog" aria-label={t('Cambiar de partida ({team} · {season})', { team: nameOf(franchise), season: franchise.season })}>
                <span>{nameOf(franchise)}</span><b>{franchise.season}</b><ChevronDown size={16} aria-hidden />
              </button>
            </div>
          )}
          {wide && (
            <nav className="topnav" aria-label={t('Secciones')}>
              {sections.map((x) => {
                const on = tab === x.id || (x.id === 'roster' && tab === 'stars');
                return (
                  <button key={x.id} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} onClick={() => go(x.id)}>
                    <span className="nl-short">{x.short()}</span><span className="nl-full">{x.label()}</span><Badge badge={badges[x.id]} />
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
                  {wide && <button className="mn-item" onClick={() => { close(); setSheet('saves'); }}><Ic as={FolderOpen} />{t('Tus partidas')}</button>}
                </nav>
                <div className="mn-prefs">{prefs}</div>
              </div>
            )}
          </div>
          {!wide && (
            <button className={`tb-round ${tab === 'standings' ? 'on' : ''}`} onClick={() => go('standings')} aria-current={tab === 'standings' ? 'page' : undefined} aria-label={cupLabel} title={cupLabel}><Trophy size={20} aria-hidden /><Badge badge={badges.standings} /></button>
          )}
        </div>
        <div className="tb-stripes" aria-hidden />
      </header>

      {drawer && (
        <Overlay className="drawer" label={t('Menú')} onClose={() => setDrawer(false)}>
          <div className="mn-head"><h2>{t('Menú')}</h2><CloseButton onClick={() => setDrawer(false)} /></div>
          <nav aria-label={t('Menú')}>{item('standings', Trophy, t('Clasificación'))}{pages}</nav>
          {/* Phones only: from 640px these are behind the settings icon of the header */}
          <div className="mn-prefs phoneonly">{prefs}</div>
        </Overlay>
      )}
      {sheet === 'saves' && (
        <Overlay className="sheet" label={t('Tus partidas')} onClose={() => setSheet(null)}>
          <div className="mn-head"><h2>{t('Tus partidas')}</h2><CloseButton onClick={() => setSheet(null)} /></div>
          <div className="saves">
            {saves.map((f) => (
              <button key={f.id} className="save" aria-current={f.id === franchise.id} style={{ borderLeftColor: myTeam(f)?.color }} onClick={() => { setSheet(null); if (f.id !== franchise.id) onOpenSave(f.id); }}>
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

function useEscape(on: boolean, close: () => void) {
  const last = useRef(close);
  last.current = close;
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') last.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [on]);
}

const CloseButton = ({ onClick }: { onClick: () => void }) => <button className="mn-close" onClick={onClick} aria-label={t('Cerrar')}><X size={20} aria-hidden /></button>;

/** Panel over the page: the menu from the left, or a sheet. Closes with Escape or a tap outside. */
function Overlay({ className, label, onClose, children }: { className: string; label: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEscape(true, onClose);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    return () => { document.body.style.overflow = overflow; back?.focus?.(); };
  }, []);
  return (
    <div className={`modal hw ${className === 'drawer' ? 'left' : ''}`} onClick={onClose}>
      <div ref={panel} className={className} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

/** Copy of the save to a file and back, and deleting it. */
function Backup({ franchise, onChange, onDelete, onDone }: { franchise: Franchise; onChange: (f: Franchise) => void; onDelete: () => void; onDone: () => void }) {
  const synced = useCloudSync().user !== null;
  const restore = async (file: File) => {
    let data: Franchise;
    try {
      data = JSON.parse(await file.text()) as Franchise;
      if (!Array.isArray(data.players)) throw new Error();
    } catch {
      notify(t('Ese archivo no es una copia válida de la app.'));
      return;
    }
    if (!window.confirm(t('Esto reemplaza los datos actuales por la copia de "{name}" ({n} jugadores). ¿Seguir?', { name: data.name, n: data.players.length }))) return;
    onChange({ ...data, id: franchise.id });
    notify(t('Copia restaurada.'));
    onDone();
  };
  return (
    <div className="mn-backup">
      <p className="muted">{synced ? t('Tus partidas se guardan en este dispositivo y en tu cuenta. Exporta una copia si quieres guardarla aparte.') : t('Los datos se guardan solo en este dispositivo. Exporta una copia para pasarla a otro (del PC al móvil, por ejemplo).')}</p>
      <div className="mn-two">
        <button onClick={() => { downloadJson(`${franchise.team}-${franchise.season}.json`.replace(/\s+/g, '_'), franchise); notify(t('Copia exportada.')); }}><Ic as={Download} />{t('Exportar')}</button>
        <label className="filebtn"><Ic as={Upload} />{t('Restaurar')}<input type="file" accept=".json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) restore(f); }} /></label>
      </div>
      <button className="danger" onClick={onDelete}><Ic as={Trash2} />{t('Borrar franquicia')}</button>
      <p className="muted">{t('Versión')} {APP_VERSION}</p>
    </div>
  );
}
