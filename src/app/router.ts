/*
  A tiny hash-based router.

  The current tab lives in the URL after the # sign, e.g. index.html#/fuel.
  Hash URLs work on any static host (GitHub Pages included) with no server setup,
  and they survive the app being closed and reopened from the home screen.
*/
import { useEffect, useState } from 'preact/hooks';

export const TABS = ['dashboard', 'fuel', 'stats', 'vehicle', 'settings'] as const;
export type TabId = (typeof TABS)[number];

export const DEFAULT_TAB: TabId = 'dashboard';

/** Screens reached from a link rather than the tab bar. */
export const EXTRA_ROUTES = ['receipts'] as const;
export type RouteId = TabId | (typeof EXTRA_ROUTES)[number];
const ALL_ROUTES: readonly string[] = [...TABS, ...EXTRA_ROUTES];

/** Turns a hash such as "#/fuel" into a tab id. Unknown or empty hashes go to the Dashboard. */
export function parseHash(hash: string): RouteId {
  const name = hash.replace(/^#\/?/, '').split(/[/?]/)[0].toLowerCase();
  return ALL_ROUTES.includes(name) ? (name as RouteId) : DEFAULT_TAB;
}

export function hrefFor(tab: RouteId): string {
  return `#/${tab}`;
}

/** Preact hook: returns the current tab and re-renders when it changes. */
export function useRoute(): RouteId {
  const [tab, setTab] = useState<RouteId>(() => parseHash(location.hash));

  useEffect(() => {
    const onChange = () => {
      setTab(parseHash(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return tab;
}
