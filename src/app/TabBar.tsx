import type { ComponentType, JSX } from 'preact';
import { hrefFor, type RouteId } from './router';
import { IconCar, IconDashboard, IconFuel, IconReceipt, IconSettings, IconStats } from './icons';
import { useLayout } from './layout';
import { TAB_LABELS, visibleTabs, type TabId } from '../domain/layout';

const ICONS: Record<TabId, ComponentType<JSX.SVGAttributes<SVGSVGElement>>> = {
  dashboard: IconDashboard,
  fuel: IconFuel,
  stats: IconStats,
  receipts: IconReceipt,
  vehicle: IconCar,
  settings: IconSettings,
};

/** The bottom tab bar on phones; CSS turns it into a side rail on iPad landscape and desktop. Tabs follow Settings > Use the app for. */
export function TabBar({ current }: { current: RouteId }) {
  const tabs = visibleTabs(useLayout());
  return (
    <nav class="tabbar" aria-label="Main">
      {tabs.map((id) => {
        const Icon = ICONS[id];
        return (
          <a key={id} class="tab" href={hrefFor(id)} aria-current={current === id ? 'page' : undefined}>
            <Icon />
            <span>{TAB_LABELS[id]}</span>
          </a>
        );
      })}
    </nav>
  );
}
