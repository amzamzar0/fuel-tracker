/*
  A tiny hash-based router.

  The current tab lives in the URL after the # sign, e.g. index.html#/fuel.
  Hash URLs work on any static host (GitHub Pages included) with no server setup,
  and they survive the app being closed and reopened from the home screen.
*/
import { useEffect, useState } from 'preact/hooks';

import { ALL_TABS, type TabId } from '../domain/layout';
import { loadLayout } from './layout';
import { startTab } from '../domain/layout';

export const TABS = ALL_TABS;
export type { TabId };
/** Every screen. All of them can be tabs; which ones show depends on the layout chosen in Settings. */
export type RouteId = TabId;
const ALL_ROUTES: readonly string[] = ALL_TABS;

/** Turns a hash such as "#/fuel" into a screen id. Unknown or empty hashes go to the start screen. */
export function parseHash(hash: string, fallback: TabId = 'dashboard'): RouteId {
  const name = hash.replace(/^#\/?/, '').split(/[/?]/)[0].toLowerCase();
  return ALL_ROUTES.includes(name) ? (name as RouteId) : fallback;
}

/** The screen to open when the address has no (or an unknown) screen in it. */
const start = () => startTab(loadLayout());

export function hrefFor(tab: RouteId): string {
  return `#/${tab}`;
}

/** Preact hook: returns the current tab and re-renders when it changes. */
export function useRoute(): RouteId {
  const [tab, setTab] = useState<RouteId>(() => parseHash(location.hash, start()));

  useEffect(() => {
    const onChange = () => {
      setTab(parseHash(location.hash, start()));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return tab;
}
