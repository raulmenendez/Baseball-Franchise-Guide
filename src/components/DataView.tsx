import { Database, FolderOpen, ImagePlus, Images, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '../i18n';
import { useSchedule } from '../mySchedule';
import { myTeam } from '../league';
import type { Franchise } from '../types';
import { BackupButtons, BackupNote } from './Backup';
import { Ic } from './Icon';
import ImportExport from './ImportExport';
import LeagueEditor from './LeagueEditor';
import LogoImporter from './LogoImporter';
import PageHead from './PageHead';
import RealRosters from './RealRosters';
import SyncPhotos from './SyncPhotos';

function Card({ icon, title, aside, children }: { icon: LucideIcon; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="card dt-card">
      <div className="dt-head"><h2><Ic as={icon} />{title}</h2>{aside && <small>{aside}</small>}</div>
      {children}
    </section>
  );
}

/**
 * «Datos y liga», as in the basketball app: everything you bring into the app (logos, photos of your
 * save, backups) and your league's teams first; then what only baseball has.
 */
export default function DataView({ franchise, onChange, onOpenSetup }: { franchise: Franchise; onChange: (f: Franchise) => void; onOpenSetup: () => void }) {
  const schedule = useSchedule(franchise);
  return (
    <div className="dataview">
      <PageHead title={t('Datos y liga')} text={t('Importa logos, fotos y copias, y ajusta los equipos de tu liga.')} />

      <Card icon={ImagePlus} title={t('Logos de los equipos')} aside={t('Se guardan en este dispositivo')}>
        <LogoImporter myAbbr={myTeam(franchise)?.abbr} />
      </Card>

      {schedule && (
        <Card icon={Images} title={t('Fotos de tu partida')}>
          <SyncPhotos franchise={franchise} schedule={schedule} onChange={onChange} />
        </Card>
      )}

      <Card icon={FolderOpen} title={t('Copia de tu partida')} aside={`${franchise.team} · ${franchise.season}`}>
        <BackupNote />
        <p className="muted">{t('Al importar una copia se sustituye esta partida.')}</p>
        <BackupButtons franchise={franchise} onChange={onChange} />
      </Card>

      <Card icon={Database} title={t('Equipos de tu liga')} aside={franchise.season}>
        <LeagueEditor franchise={franchise} onChange={onChange} />
      </Card>

      <RealRosters franchise={franchise} onChange={onChange} />
      <ImportExport franchise={franchise} onChange={onChange} />

      <button className="dt-link" onClick={onOpenSetup}><Ic as={SlidersHorizontal} />{t('¿Buscas los ajustes del juego y los sliders? Están en Configurar el juego.')}</button>
    </div>
  );
}
