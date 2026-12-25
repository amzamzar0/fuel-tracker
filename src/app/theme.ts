/*
  Light / dark / system theme.

  The choice is saved in localStorage (a tiny key-value store in the browser) so it can be
  applied instantly by the script in index.html before the app draws, avoiding a white flash.
  Your vehicle and fuel data will live in IndexedDB from Stage 3; this is only a display preference.
*/
export type ThemePref = 'system' | 'light' | 'dark';

const KEY = 'ft-theme';
const LIGHT_BAR = '#f2f2f7';
const DARK_BAR = '#000000';

export function isThemePref(value: unknown): value is ThemePref {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function loadThemePref(): ThemePref {
  try {
    const saved = localStorage.getItem(KEY);
    return isThemePref(saved) ? saved : 'system';
  } catch {
    return 'system';
  }
}

/** Works out whether the screen should actually be dark right now. */
export function resolveTheme(pref: ThemePref, systemPrefersDark: boolean): 'light' | 'dark' {
  if (pref === 'system') return systemPrefersDark ? 'dark' : 'light';
  return pref;
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

/** Applies the theme to the page and to the iPhone status bar colour. */
export function applyTheme(pref: ThemePref): void {
  document.documentElement.dataset.theme = pref;
  const actual = resolveTheme(pref, systemPrefersDark());
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', actual === 'dark' ? DARK_BAR : LIGHT_BAR);
  // Charts listen for this so they can redraw in the new colours.
  window.dispatchEvent(new Event('themechange'));
}

export function saveThemePref(pref: ThemePref): void {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* Private browsing can block storage; the theme still applies for this session. */
  }
  applyTheme(pref);
}

/** Keeps the status bar colour right when the phone switches between light and dark on its own. */
export function watchSystemTheme(): void {
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(loadThemePref()));
}
