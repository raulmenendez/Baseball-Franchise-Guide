import { ImagePlus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { clearLogos, importLogosFromZip, saveLogos, useLogoIsSmall, useLogos, type LogoImportResult } from '../logos';
import { LEAGUE } from '../leagueLogo';
import LeagueLogoImporter from './LeagueLogoImporter';
import { t } from '../i18n';
import { Ic } from './Icon';

/** Optional: each player can add the team logos they have on their device, from a zip. */
export default function LogoImporter({ myAbbr }: { /** Your team, whose logo goes in the header */ myAbbr?: string }) {
  const logos = useLogos();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LogoImportResult | null>(null);
  const [removing, setRemoving] = useState(false);
  const small = useLogoIsSmall(myAbbr);
  const count = Object.keys(logos).length;

  const onFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setResult(null);
    setRemoving(false);
    try {
      const { logos: found, big, result: r } = await importLogosFromZip(file);
      if (r.imported > 0 && !(await saveLogos(found, big))) setResult({ ...r, imported: 0, error: t('Este navegador no pudo guardar las imágenes.') });
      else setResult(r);
    } catch (e) {
      setResult({ imported: 0, skipped: [], error: String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className="muted">
        {t('La app no incluye logos. Si tienes los tuyos, sube un .zip con una imagen por equipo y se verán en lugar de las siglas. Se guardan solo en este dispositivo y nunca se suben a ningún servidor.')}
      </p>
      <input ref={input} type="file" accept=".zip,application/zip" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="row">
        <button className="primary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? t('Importando…') : <><Ic as={ImagePlus} />{t('Importar logos (.zip)')}</>}
        </button>
        {count > 0 && (
          <>
            <span className="muted">{t('{n} de 30 equipos con logo', { n: count })}</span>
            {!removing && <button className="danger" disabled={busy} onClick={() => setRemoving(true)}><Ic as={Trash2} />{t('Eliminar todos los logos')}</button>}
          </>
        )}
      </div>
      {small && !removing && <p className="muted">{t('Importa tu ZIP otra vez para ver el logo de la cabecera más nítido.')}</p>}
      {removing && count > 0 && (
        <div className="dt-ask" role="alert">
          <span>{t('¿Eliminar los logos de este dispositivo? Desaparecen de todas tus partidas.')}</span>
          <button className="danger" onClick={() => { void clearLogos(); setResult(null); setRemoving(false); }}>{t('Sí, eliminar')}</button>
          <button onClick={() => setRemoving(false)}>{t('Cancelar')}</button>
        </div>
      )}
      {result && (
        <p className={result.error ? 'error' : 'muted'}>
          {result.error
            ? t('Error al importar: {msg}', { msg: result.error })
            : <>✓ {(result.imported > 0 || !result.league) && t('{n} logos importados.', { n: result.imported })}{result.league && `${result.imported > 0 ? ' ' : ''}${t('Logo de la {league} guardado.', { league: LEAGUE.name })}`}{result.skipped.length > 0 && ' ' + t('{n} archivos ignorados (no se reconoce el equipo): {list}', { n: result.skipped.length, list: result.skipped.slice(0, 5).join(', ') + (result.skipped.length > 5 ? '…' : '') })}</>}
        </p>
      )}
      {count < 30 && (
        <>
          <p className="muted small-print">{t('Nombra cada imagen con el equipo, por ejemplo:')}</p>
          <ul className="muted small-print logo-names">
            <li>new-york-yankees.png</li>
            <li>yankees.png</li>
            <li>NYY.png</li>
          </ul>
        </>
      )}
      <LeagueLogoImporter />
    </>
  );
}
