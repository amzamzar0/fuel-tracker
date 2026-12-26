/*
  What the app is used for, which decides the tabs at the bottom.
  It's a setting for each phone, so two people sharing data via backups can each have their own.
  Hidden screens still work if something links to them, and no data is
  ever hidden or deleted by changing it.
*/
export const ALL_TABS = ['dashboard', 'fuel', 'stats', 'receipts', 'vehicle', 'settings'] as const;
export type TabId = (typeof ALL_TABS)[number];

export type PresetId = 'fuel' | 'business' | 'everything';

export const PRESETS: Record<PresetId, { label: string; description: string; tabs: TabId[] }> = {
  fuel: {
    label: 'Fuel and MPG',
    description: 'Fill-ups, MPG, running costs and reminders.',
    tabs: ['dashboard', 'fuel', 'stats', 'vehicle', 'settings'],
  },
  business: {
    label: 'Business expenses',
    description: 'Receipts, business mileage and tax-year totals, without fuel and MPG tracking.',
    tabs: ['receipts', 'vehicle', 'settings'],
  },
  everything: {
    label: 'Everything',
    description: 'Fuel, MPG and business receipts.',
    tabs: ['dashboard', 'fuel', 'stats', 'receipts', 'vehicle', 'settings'],
  },
};

export const TAB_LABELS: Record<TabId, string> = {
  dashboard: 'Dashboard',
  fuel: 'Fuel',
  stats: 'Statistics',
  receipts: 'Receipts',
  vehicle: 'Vehicle',
  settings: 'Settings',
};

export interface Layout {
  preset: PresetId | 'custom';
  /** Used when preset is 'custom'. */
  customTabs: TabId[];
  /** Screen the app opens on. Must be one of the visible tabs; otherwise the first tab is used. */
  start?: TabId;
}

export const DEFAULT_LAYOUT: Layout = { preset: 'fuel', customTabs: PRESETS.fuel.tabs };

const isTab = (t: unknown): t is TabId => typeof t === 'string' && (ALL_TABS as readonly string[]).includes(t);

/** The tabs to show, in the standard order. Settings is always there, so you can never lock yourself out. */
export function visibleTabs(layout: Layout): TabId[] {
  const chosen = layout.preset === 'custom' ? layout.customTabs : PRESETS[layout.preset].tabs;
  const set = new Set<TabId>([...chosen.filter(isTab), 'settings']);
  return ALL_TABS.filter((t) => set.has(t));
}

export function startTab(layout: Layout): TabId {
  const tabs = visibleTabs(layout);
  return layout.start && tabs.includes(layout.start) ? layout.start : tabs[0];
}

/** Reads a saved layout, repairing anything missing or unknown. */
export function cleanLayout(raw: unknown): Layout {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const preset = o.preset === 'custom' || (typeof o.preset === 'string' && o.preset in PRESETS) ? (o.preset as Layout['preset']) : 'fuel';
  const customTabs = Array.isArray(o.customTabs) ? o.customTabs.filter(isTab) : PRESETS.fuel.tabs;
  return { preset, customTabs: customTabs.length ? customTabs : ['settings'], start: isTab(o.start) ? o.start : undefined };
}

/** Name to show in Settings, e.g. "Business expenses" or "Custom (4 tabs)". */
export function layoutLabel(layout: Layout): string {
  return layout.preset === 'custom' ? `Custom (${visibleTabs(layout).length} tabs)` : PRESETS[layout.preset].label;
}
