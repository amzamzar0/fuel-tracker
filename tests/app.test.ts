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
