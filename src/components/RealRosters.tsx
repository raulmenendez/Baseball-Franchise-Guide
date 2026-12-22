import { TriangleAlert } from 'lucide-react';
import { Ic } from './Icon';
import { useEffect, useState } from 'react';
import type { Franchise } from '../types';
import { loadRosters, rosterCount, rosterPlayers, type RosterFile } from '../rosters';
import { t } from '../i18n';

/** Load the real rosters of the 30 teams (latest Live roster of the game) into this franchise. */
export default function RealRosters({ franchise, onChange }: { franchise: Franchise; onChange: (f: Franchise) => void }) {
  const [file, setFile] = useState<RosterFile | null | undefined>(undefined);
  const [msg, setMsg] = useState('');
  useEffect(() => { loadRosters().then(setFile); }, []);
  if (file === undefined) return null;
  if (!file) return null;

  const load = () => {
    if (franchise.players.length && !window.confirm(t('Esto reemplaza todas las plantillas de esta partida ({n} jugadores) por las del roster Live del juego. Los contratos no vienen incluidos. ¿Seguir?', { n: franchise.players.length }))) return;
    const players = rosterPlayers(franchise, file);
    onChange({ ...franchise, players });
    setMsg(t('Cargados {n} jugadores de los 30 equipos.', { n: players.length }));
  };

  return (
    <section className="card">
      <h2>{t('Plantillas reales de The Show 26')}</h2>
      {!file.ratings && <p className="muted"><Ic as={TriangleAlert} />{t('Esta versión aún no trae las medias: se rellenan al leer fotos de las plantillas.')}</p>}
      <p className="muted">
        {t('Los 30 equipos y los agentes libres del roster Live del juego, con sus medias y ratings ({n} jugadores, actualizado el {date}). Úsalo si creaste la franquicia con el roster Live. Los contratos no vienen: añádelos con una foto de la pantalla de contratos.', { n: rosterCount(file), date: file.built })}
      </p>
      <button className="primary" onClick={load}>{t('Cargar plantillas reales')}</button>
      {msg && <p className="muted">✓ {msg}</p>}
    </section>
  );
}
