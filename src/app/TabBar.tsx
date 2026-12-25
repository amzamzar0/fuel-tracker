import type { ComponentType, JSX } from 'preact';
import { hrefFor, type RouteId, type TabId } from './router';
import { IconCar, IconDashboard, IconFuel, IconSettings, IconStats } from './icons';

const ITEMS: { id: TabId; label: string; Icon: ComponentType<JSX.SVGAttributes<SVGSVGElement>> }[] = [
  { id: 'dashboard', label: 'Dashboard', Icon: IconDashboard },
  { id: 'fuel', label: 'Fuel', Icon: IconFuel },
  { id: 'stats', label: 'Statistics', Icon: IconStats },
  { id: 'vehicle', label: 'Vehicle', Icon: IconCar },
  { id: 'settings', label: 'Settings', Icon: IconSettings },
];

/** The bottom tab bar on phones; CSS turns it into a side rail on iPad landscape and desktop. */
export function TabBar({ current }: { current: RouteId }) {
  return (
    <nav class="tabbar" aria-label="Main">
      {ITEMS.map(({ id, label, Icon }) => (
        <a key={id} class="tab" href={hrefFor(id)} aria-current={current === id ? 'page' : undefined}>
          <Icon />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}
