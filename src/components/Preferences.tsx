import { Ic } from './Icon';
import { Moon, Sun } from 'lucide-react';
import { usePrefs, t } from '../i18n';
import { APP_VERSION } from '../pwaUpdate';

/** Language and theme switches, shared by the home screen and the settings page. */
export default function Preferences({ compact = false }: { compact?: boolean }) {
  const { lang, setLang, theme, setTheme } = usePrefs();
  const lang_ = (
    <div className="segmented small" role="group" aria-label={t('Idioma')}>
      <button className={lang === 'es' ? 'on' : ''} onClick={() => setLang('es')} aria-pressed={lang === 'es'}>Español</button>
      <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')} aria-pressed={lang === 'en'}>English</button>
    </div>
  );
  const theme_ = (
    <div className="segmented small" role="group" aria-label={t('Tema')}>
      <button className={theme === 'light' ? 'on' : ''} onClick={() => setTheme('light')} aria-pressed={theme === 'light'}><Ic as={Sun} />{t('Claro')}</button>
      <button className={theme === 'dark' ? 'on' : ''} onClick={() => setTheme('dark')} aria-pressed={theme === 'dark'}><Ic as={Moon} />{t('Oscuro')}</button>
    </div>
  );
  if (compact) {
    return (
      <div className="quickprefs">
        <button onClick={() => setLang(lang === 'es' ? 'en' : 'es')} aria-label={t('Cambiar idioma')}>{lang === 'es' ? 'EN' : 'ES'}</button>
        <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? t('Modo claro') : t('Modo oscuro')}>{theme === 'dark' ? <Sun size={18} strokeWidth={2} aria-hidden /> : <Moon size={18} strokeWidth={2} aria-hidden />}</button>
      </div>
    );
  }
  return (
    <section className="card">
      <h2 style={{ marginTop: 0 }}>{t('Preferencias')}</h2>
      <div className="prefrow"><span>{t('Idioma')}</span>{lang_}</div>
      <div className="prefrow"><span>{t('Tema')}</span>{theme_}</div>
      <p className="muted" style={{ margin: '0.4rem 0 0', fontSize: '0.8rem' }}>{t('Versión')} {APP_VERSION}</p>
    </section>
  );
}
