/*
  Loads and saves the app layout (domain/layout.ts) on this device.
  Kept in localStorage, like the theme, so the right tabs show the instant the app opens.
  It isn't part of backups: each phone keeps its own choice.
*/
import { useEffect, useState } from 'preact/hooks';
import { cleanLayout, DEFAULT_LAYOUT, type Layout } from '../domain/layout';

const KEY = 'ft-layout';
const EVENT = 'layoutchange';

export function loadLayout(): Layout {
  try {
    const saved = localStorage.getItem(KEY);
    return saved ? cleanLayout(JSON.parse(saved)) : DEFAULT_LAYOUT;
  } catch {
    return DEFAULT_LAYOUT;
  }
}

export function saveLayout(layout: Layout): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(layout));
  } catch {
    /* private mode: the choice just won't be remembered */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Live layout: updates everywhere as soon as it's changed in Settings. */
export function useLayout(): Layout {
  const [layout, setLayout] = useState(loadLayout);
  useEffect(() => {
    const update = () => setLayout(loadLayout());
    window.addEventListener(EVENT, update);
    return () => window.removeEventListener(EVENT, update);
  }, []);
  return layout;
}
