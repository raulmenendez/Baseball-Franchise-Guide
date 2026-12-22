import { useState } from 'react';
import { levelLabel, type Franchise, type Player } from '../types';
import { parseRosterCsv, CSV_TEMPLATE, type CsvResult } from '../csv';
import { downloadJson } from '../storage';
import { mergeByName } from '../players';
import LeagueEditor from './LeagueEditor';
import { t } from '../i18n';

interface Props { franchise: Franchise; onChange: (f: Franchise) => void; onDelete: () => void }

export default function ImportExport({ franchise, onChange, onDelete }: Props) {
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<CsvResult | null>(null);
  const [mode, setMode] = useState<'add' | 'replace'>('add');
  const [msg, setMsg] = useState('');

  const readFile = (file: File, cb: (s: string) => void) => file.text().then(cb);

  const apply = () => {
    if (!preview) return;
    const players: Player[] = mode === 'replace' ? preview.players : mergeByName(franchise.players, preview.players);
    onChange({ ...franchise, players });
    setMsg(t('Importados {n} jugadores.', { n: preview.players.length }));
    setPreview(null);
    setText('');
  };

  const restore = (raw: string) => {
    try {
      const data = JSON.parse(raw) as Franchise;
      if (!Array.isArray(data.players)) throw new Error();
      if (!window.confirm(t('Esto reemplaza los datos actuales por la copia de "{name}" ({n} jugadores). ¿Seguir?', { name: data.name, n: data.players.length }))) return;
      onChange({ ...data, id: franchise.id });
      setMsg(t('Copia restaurada.'));
    } catch {
      setMsg(t('Ese archivo no es una copia válida de la app.'));
    }
  };

  return (
    <>
      <section className="card">
        <h2>{t('Importar plantilla (CSV)')}</h2>
        <p className="muted">
          {t('Pega una tabla copiada de una hoja de cálculo o sube un CSV. Columnas mínimas: Nombre y Pos. Opcionales: Secundarias, Edad, OVR, Pot, Batea, Lanza, Nivel, Salario, Años, Contrato y ratings (Con R, Pow L, Vis, Velo…). También puedes hacerlo con una foto de la pantalla en la pestaña Foto.')}
        </p>
        <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={CSV_TEMPLATE} />
        <div className="row">
          <label className="filebtn">{t('Subir CSV')}<input type="file" accept=".csv,.txt,.tsv" hidden onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0], setText)} /></label>
          <button onClick={() => setText(CSV_TEMPLATE)}>{t('Ver ejemplo')}</button>
          <button className="primary" disabled={!text.trim()} onClick={() => setPreview(parseRosterCsv(text))}>{t('Revisar')}</button>
        </div>
        {preview && (
          <div className="preview">
            {preview.errors.map((e) => <p key={e} className="error">{e}</p>)}
            {preview.unknownColumns.length > 0 && <p className="muted">{t('Columnas ignoradas')}: {preview.unknownColumns.join(', ')}</p>}
            {preview.players.length > 0 && (
              <>
                <p>{t('{n} jugadores listos:', { n: preview.players.length })}</p>
                <ul className="compact">
                  {preview.players.slice(0, 40).map((p) => <li key={p.id}>{p.overall} · {p.name} · {p.primaryPosition} · {p.age}{t('a')} · {levelLabel(p.level)}</li>)}
                </ul>
                <div className="row">
                  <label><input type="radio" checked={mode === 'add'} onChange={() => setMode('add')} /> {t('Añadir / actualizar por nombre')}</label>
                  <label><input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} /> {t('Reemplazar toda la plantilla')}</label>
                </div>
                <button className="primary" onClick={apply}>{t('Importar')}</button>
              </>
            )}
          </div>
        )}
      </section>

      <section className="card">
        <h2>{t('Copia de seguridad')}</h2>
        <p className="muted">{t('Los datos se guardan solo en este dispositivo. Exporta una copia para pasarla a otro (del PC al móvil, por ejemplo).')}</p>
        <div className="row">
          <button onClick={() => downloadJson(`${franchise.team}-${franchise.season}.json`.replace(/\s+/g, '_'), franchise)}>{t('Exportar copia')}</button>
          <label className="filebtn">{t('Restaurar copia')}<input type="file" accept=".json" hidden onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0], restore)} /></label>
        </div>
      </section>

      <LeagueEditor franchise={franchise} onChange={onChange} />

      <section className="card">
        <h2>{t('Ajustes de la franquicia')}</h2>
        <div className="grid">
          <label>{t('Temporada')}<input type="number" value={franchise.season} onChange={(e) => onChange({ ...franchise, season: Number(e.target.value) })} /></label>
          <label>{t('Presupuesto')} (M$)<input type="number" step="0.1" value={franchise.budget ?? ''} onChange={(e) => onChange({ ...franchise, budget: e.target.value ? Number(e.target.value) : undefined })} /></label>
        </div>
        <button className="danger" onClick={onDelete}>{t('Borrar franquicia')}</button>
      </section>
      {msg && <p className="toast" onClick={() => setMsg('')}>{msg}</p>}
    </>
  );
}
