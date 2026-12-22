import { t } from '../i18n';
export default function Disclaimer() {
  return (
    <p className="disclaimer">
      {t('App no oficial creada por aficionados. Sin relación con MLB, la MLBPA, sus equipos ni los creadores de ningún videojuego. Los nombres y colores de los equipos se usan solo como referencia, sin logos ni marcas gráficas.')}
    </p>
  );
}
