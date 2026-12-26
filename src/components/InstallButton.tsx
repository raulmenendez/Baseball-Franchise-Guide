import { Download, Share } from 'lucide-react';
import { useState } from 'react';
import { t } from '../i18n';
import { install, useInstallWay } from '../install';
import { Ic } from './Icon';
import Overlay, { CloseButton } from './Overlay';

/** «Instalar app», only where it can be installed; on iPhone and iPad it explains how. */
export default function InstallButton() {
  const way = useInstallWay();
  const [guide, setGuide] = useState(false);
  if (!way) return null;
  return (
    <>
      <button type="button" className="installbtn" onClick={() => (way === 'ios' ? setGuide(true) : void install())}><Ic as={Download} />{t('Instalar app')}</button>
      {guide && (
        <Overlay className="sheet install-sheet" label={t('Instalar en iPhone o iPad')} onClose={() => setGuide(false)}>
          <div className="mn-top"><h2>{t('Instalar en iPhone o iPad')}</h2><CloseButton onClick={() => setGuide(false)} /></div>
          <p className="muted">{t('Úsala a pantalla completa y sin conexión mientras juegas.')}</p>
          <ol>
            <li>{t('Toca el botón de compartir de Safari')} <Share size={16} aria-hidden /></li>
            <li>{t('Baja y toca «Añadir a pantalla de inicio»')}</li>
          </ol>
          <button type="button" className="primary" onClick={() => setGuide(false)}>{t('Entendido')}</button>
        </Overlay>
      )}
    </>
  );
}
