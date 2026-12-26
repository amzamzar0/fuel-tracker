import { describe, expect, it } from 'vitest';
import { parseHash, hrefFor, TABS } from '../src/app/router';
import { isThemePref, resolveTheme } from '../src/app/theme';

describe('router', () => {
  it('maps each tab hash to its tab', () => {
    for (const tab of TABS) expect(parseHash(hrefFor(tab))).toBe(tab);
  });

  it('falls back to the dashboard for empty or unknown hashes', () => {
    expect(parseHash('')).toBe('dashboard');
    expect(parseHash('#')).toBe('dashboard');
    expect(parseHash('#/nope')).toBe('dashboard');
  });

  it('ignores case, missing slash and extra path parts', () => {
    expect(parseHash('#FUEL')).toBe('fuel');
    expect(parseHash('#/fuel/123')).toBe('fuel');
    expect(parseHash('#/stats?range=year')).toBe('stats');
  });
});

describe('theme', () => {
  it('follows the phone when set to system', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('respects an explicit choice whatever the phone says', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('rejects unknown saved values', () => {
    expect(isThemePref('dark')).toBe(true);
    expect(isThemePref('purple')).toBe(false);
    expect(isThemePref(null)).toBe(false);
  });
});

import { cleanLayout, layoutLabel, PRESETS, startTab, visibleTabs } from '../src/domain/layout';

describe('what the app is used for', () => {
  it('shows each preset in the standard order', () => {
    expect(visibleTabs({ preset: 'fuel', customTabs: [] })).toEqual(['dashboard', 'fuel', 'stats', 'vehicle', 'settings']);
    expect(visibleTabs({ preset: 'business', customTabs: [] })).toEqual(['receipts', 'vehicle', 'settings']);
    expect(visibleTabs({ preset: 'everything', customTabs: [] })).toHaveLength(6);
  });

  it('keeps custom tabs in order and never loses Settings', () => {
    expect(visibleTabs({ preset: 'custom', customTabs: ['vehicle', 'receipts', 'fuel'] })).toEqual(['fuel', 'receipts', 'vehicle', 'settings']);
    expect(visibleTabs({ preset: 'custom', customTabs: [] })).toEqual(['settings']);
    expect(layoutLabel({ preset: 'custom', customTabs: ['fuel'] })).toBe('Custom (2 tabs)');
    expect(layoutLabel({ preset: 'business', customTabs: [] })).toBe(PRESETS.business.label);
  });

  it('opens on the chosen screen, or the first tab if that one is hidden', () => {
    expect(startTab({ preset: 'business', customTabs: [] })).toBe('receipts');
    expect(startTab({ preset: 'fuel', customTabs: [], start: 'stats' })).toBe('stats');
    expect(startTab({ preset: 'business', customTabs: [], start: 'stats' })).toBe('receipts');
  });

  it('repairs a damaged or old saved setting', () => {
    expect(cleanLayout(null)).toEqual({ preset: 'fuel', customTabs: PRESETS.fuel.tabs, start: undefined });
    expect(cleanLayout({ preset: 'weird', customTabs: ['fuel', 'nope'], start: 'moon' })).toEqual({ preset: 'fuel', customTabs: ['fuel'], start: undefined });
    expect(cleanLayout({ preset: 'custom', customTabs: [] }).customTabs).toEqual(['settings']);
  });

  it('sends an empty address to the start screen', () => {
    expect(parseHash('', 'receipts')).toBe('receipts');
    expect(parseHash('#/nope', 'receipts')).toBe('receipts');
    expect(parseHash('#/fuel', 'receipts')).toBe('fuel');
  });
});
