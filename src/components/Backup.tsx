import { Download, Upload } from 'lucide-react';
import { useCloudSync } from '../cloud/sync';
import { t } from '../i18n';
import { notify } from '../notices';
import { downloadJson } from '../storage';
import type { Franchise } from '../types';
import { Ic } from './Icon';

/** Where the save is kept, and what the copy is for. */
export function BackupNote() {
  const synced = useCloudSync().user !== null;
  return <p className="muted">{synced ? t('Tus partidas se guardan en este dispositivo y en tu cuenta. Exporta una copia si quieres guardarla aparte.') : t('Los datos se guardan solo en este dispositivo. Exporta una copia para pasarla a otro (del PC al móvil, por ejemplo).')}</p>;
}

/** Copy of the save to a file and back. */
export function BackupButtons({ franchise, onChange, onDone }: { franchise: Franchise; onChange: (f: Franchise) => void; onDone?: () => void }) {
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
    onDone?.();
  };
  return (
    <div className="mn-two">
      <button onClick={() => { downloadJson(`${franchise.team}-${franchise.season}.json`.replace(/\s+/g, '_'), franchise); notify(t('Copia exportada.')); }}><Ic as={Download} />{t('Exportar')}</button>
      <label className="filebtn"><Ic as={Upload} />{t('Importar')}<input type="file" accept=".json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void restore(f); }} /></label>
    </div>
  );
}
