/** Language and theme preferences. Spanish text is the source; EN holds the English version of each string. */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { EN } from './en';

export type Lang = 'es' | 'en';
export type Theme = 'light' | 'dark';

const LANG_KEY = 'bfg-lang';
const THEME_KEY = 'bfg-theme';

function readLang(): Lang {
  try {
    const s = localStorage.getItem(LANG_KEY);
    if (s === 'es' || s === 'en') return s;
  } catch { /* ignore */ }
  return (navigator.language || '').toLowerCase().startsWith('en') ? 'en' : 'es';
}

function readTheme(): Theme {
  try {
    const s = localStorage.getItem(THEME_KEY);
    if (s === 'light' || s === 'dark') return s;
  } catch { /* ignore */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

// Module-level copy so plain functions (dates, labels, analysis reasons) can translate too.
let current: Lang = readLang();
export const getLang = () => current;

type Vars = Record<string, string | number>;

/** Translate a Spanish UI string. {vars} are interpolated in either language. */
export function t(es: string, vars?: Vars): string {
  const text = current === 'en' ? EN[es] ?? es : es;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

/** Pick between two inline versions, for long or data-heavy text. */
export const tx = (es: string, en: string) => (current === 'en' ? en : es);

interface Prefs { lang: Lang; setLang: (l: Lang) => void; theme: Theme; setTheme: (t: Theme) => void }
const Ctx = createContext<Prefs | null>(null);

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0e141c' : '#0b1f3a');
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(current);
  const [theme, setThemeState] = useState<Theme>(readTheme);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => applyTheme(theme), [theme]);
  const setLang = useCallback((l: Lang) => {
    current = l;
    try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ }
    setLangState(l);
  }, []);
  const setTheme = useCallback((th: Theme) => {
    try { localStorage.setItem(THEME_KEY, th); } catch { /* ignore */ }
    setThemeState(th);
  }, []);
  // App reads usePrefs(), so a change re-renders the whole tree (no component is memoised).
  return <Ctx.Provider value={{ lang, setLang, theme, setTheme }}>{children}</Ctx.Provider>;
}

export function usePrefs() {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePrefs outside PrefsProvider');
  return c;
}
