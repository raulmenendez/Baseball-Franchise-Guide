import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SETUP_SOURCES } from '../data/gameSetup';
import { t } from '../i18n';
import Overlay, { CloseButton } from './Overlay';

const OPEN_EVENT = 'bfg-open-sources';

/** Opens «Fuentes y licencias» from anywhere (mounted once in App). */
export const openSources = () => window.dispatchEvent(new Event(OPEN_EVENT));

interface Source { name: string; url: string; use: string; license?: { name: string; url: string }; note?: string }

/** Where each piece of data comes from. Keep it in step with the scripts that build src/data and public/data. */
const SOURCES: Source[] = [
  {
    name: 'MLB Stats API',
    url: 'https://statsapi.mlb.com/',
    use: 'Calendario, resultados, box scores, alineaciones, plantillas reales, traspasos y fichajes, draft, playoffs, premios y las estadísticas de las gemas.',
    license: { name: 'Condiciones de uso', url: 'http://gdx.mlb.com/components/copyright.txt' },
    note: 'Datos de MLB Advanced Media, L.P., que no tiene relación con esta app.',
  },
  {
    name: 'MLB The Show',
    url: 'https://mlb26.theshow.com/',
    use: 'Medias y atributos de los jugadores, de la plantilla Live oficial del juego y sus actualizaciones.',
    note: 'Datos de Sony Interactive Entertainment, que no tiene relación con esta app.',
  },
  {
    name: 'Wikipedia',
    url: 'https://en.wikipedia.org/wiki/2026_Major_League_Baseball_season',
    use: 'Retiradas de la temporada.',
    license: { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
    note: 'Adaptado de artículos escritos por quienes colaboran en Wikipedia; los datos adaptados se comparten con la misma licencia.',
  },
  {
    name: 'MLB Trade Rumors · ESPN',
    url: 'https://www.mlbtraderumors.com/',
    use: 'Titulares de Rumores: cada uno enlaza al artículo original. MLB Trade Rumors, también para alguna retirada.',
  },
  {
    name: 'Operation Sports · U4N',
    url: SETUP_SOURCES[1].url,
    use: 'Consultadas para los ajustes y sliders recomendados. Los enlaces están en «Configurar el juego».',
  },
];

export const unofficialNotice = () => t('App no oficial creada por aficionados. Sin relación con MLB, la MLBPA, sus equipos ni los creadores de ningún videojuego.');

export default function SourcesSheet() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);
  if (!open) return null;
  const close = () => setOpen(false);
  return (
    <Overlay className="sheet sources" label={t('Fuentes y licencias')} onClose={close}>
      <div className="mn-head"><h2>{t('Fuentes y licencias')}</h2><CloseButton onClick={close} /></div>
      <ul>
        {SOURCES.map((s) => (
          <li key={s.name}>
            <div>
              <a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}<ExternalLink size={14} aria-hidden /></a>
              {s.license && <a className="lic" href={s.license.url} target="_blank" rel="noopener noreferrer">{t(s.license.name)}</a>}
            </div>
            <p>{t(s.use)}</p>
            {s.note && <small>{t(s.note)}</small>}
          </li>
        ))}
      </ul>
      <p>{t('La app no incluye logos de equipos. Los que importes se quedan en este dispositivo.')}</p>
      <p>{unofficialNotice()} {t('Los nombres y colores de los equipos se usan solo como referencia.')}</p>
    </Overlay>
  );
}

/** Foot of the start screen and of the settings: not an official app, and where the data comes from. */
export function AppNotice({ onOpen }: { onOpen?: () => void }) {
  return (
    <div className="appnotice">
      <button onClick={() => { onOpen?.(); openSources(); }}>{t('Fuentes y licencias')}</button>
      <p>{unofficialNotice()}</p>
    </div>
  );
}
