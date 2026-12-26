import { useSyncExternalStore } from 'react';

/** Installing the app on the home screen, as in the basketball app. */
interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallPrompt | null = null;
let installed = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** The browser offers it once, just after loading: it is kept for the button, which may show up later (settings). */
export function initInstall() {
  installed = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e as InstallPrompt; tell(); });
  window.addEventListener('appinstalled', () => { installed = true; offer = null; tell(); });
}

/** iPhone and iPad have no install button of their own: it is done from Safari's share menu. */
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

type InstallWay = 'prompt' | 'ios' | null;
const way = (): InstallWay => (installed ? null : offer ? 'prompt' : isIOS() ? 'ios' : null);

/** How the app can be installed here; null when it cannot or it already is. */
export const useInstallWay = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, way);

export async function install() {
  const asked = offer;
  if (!asked) return;
  // The browser lets each offer be used only once.
  offer = null;
  await asked.prompt();
  if ((await asked.userChoice).outcome === 'accepted') installed = true;
  tell();
}
